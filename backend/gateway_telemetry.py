"""Model gateway telemetry and traffic policy.

Every request that reaches ``/api/model-gateway`` produces one ``ModelGatewayTrace`` row with
end-to-end latency, time to first token (streams), token usage and outcome. The AI Infra
console reads those rows; operators set ``InfraModelPolicy`` per model, which this module
enforces before a request is forwarded upstream.

Telemetry must never break a model call, so every write is best-effort.
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from dataclasses import dataclass, field
from typing import Dict, Optional

from credit_billing import CreditBillingError
from database import SessionLocal, settings
import models

logger = logging.getLogger("aihub.gateway.telemetry")

POLICY_CACHE_SECONDS = 5.0
_policy_lock = threading.Lock()
_policy_cache: Dict[int, dict] = {}
_policy_loaded_at = 0.0

# Fallback per-process counters when Redis is not configured: {(model_id, minute): count}
_local_windows: Dict[tuple, int] = {}
_local_lock = threading.Lock()


def invalidate_policy_cache() -> None:
    global _policy_loaded_at
    with _policy_lock:
        _policy_loaded_at = 0.0


def _load_policies() -> Dict[int, dict]:
    global _policy_cache, _policy_loaded_at
    now = time.monotonic()
    with _policy_lock:
        if now - _policy_loaded_at < POLICY_CACHE_SECONDS:
            return _policy_cache
    db = SessionLocal()
    try:
        rows = db.query(models.InfraModelPolicy).all()
        cache = {row.model_id: {"enabled": bool(row.enabled), "rpm_limit": int(row.rpm_limit or 0)} for row in rows}
    except Exception:  # pragma: no cover - table missing during upgrades
        logger.warning("Could not load infra model policies", exc_info=True)
        cache = {}
    finally:
        db.close()
    with _policy_lock:
        _policy_cache, _policy_loaded_at = cache, time.monotonic()
    return cache


def policy_for(model_id: Optional[int]) -> dict:
    if model_id is None:
        return {"enabled": True, "rpm_limit": 0}
    return _load_policies().get(int(model_id), {"enabled": True, "rpm_limit": 0})


async def _count_request(model_id: int) -> int:
    """Increment this minute's request counter for a model; Redis when available."""
    minute = int(time.time() // 60)
    if (settings.redis_host or "").strip():
        try:
            from agent_stream_redis import get_store

            client = get_store().client
            key = f"{settings.aihub_redis_prefix}infra:rpm:{model_id}:{minute}"
            count = await asyncio.wait_for(client.incr(key), timeout=0.5)
            if count == 1:
                await asyncio.wait_for(client.expire(key, 120), timeout=0.5)
            return int(count)
        except Exception:
            logger.debug("Redis rate counter unavailable, using in-process window", exc_info=True)
    with _local_lock:
        for stale in [k for k in _local_windows if k[1] < minute - 1]:
            _local_windows.pop(stale, None)
        key = (model_id, minute)
        _local_windows[key] = _local_windows.get(key, 0) + 1
        return _local_windows[key]


async def enforce_policy(context: dict) -> None:
    """Raise before forwarding upstream when the model is paused or over its RPM cap."""
    model_id = context.get("model_id")
    if model_id is None:
        return
    policy = await asyncio.to_thread(policy_for, model_id)
    if not policy["enabled"]:
        raise CreditBillingError("该模型已在 AI Infra 控制台暂停接收流量", "MODEL_PAUSED")
    limit = policy["rpm_limit"]
    if limit > 0 and await _count_request(int(model_id)) > limit:
        raise CreditBillingError(f"该模型已达到每分钟 {limit} 次请求上限，请稍后重试", "MODEL_RATE_LIMITED")


@dataclass
class GatewayProbe:
    """Mutable record of one gateway request, filled in as the request progresses."""

    stream: bool = False
    started_wall: float = field(default_factory=time.time)
    started: float = field(default_factory=time.perf_counter)
    run_id: Optional[str] = None
    model_id: Optional[int] = None
    model_name: Optional[str] = None
    provider_request_id: Optional[str] = None
    upstream_sent: bool = False
    http_status: Optional[int] = None
    error_code: Optional[str] = None
    ttft_ms: Optional[int] = None
    usage: dict = field(default_factory=dict)
    deferred: bool = False
    finished: bool = False

    def attach(self, context: dict) -> None:
        self.run_id = context.get("run_id")
        self.model_id = context.get("model_id")
        self.model_name = context.get("model_name")

    def mark_first_token(self) -> None:
        if self.ttft_ms is None:
            self.ttft_ms = int((time.perf_counter() - self.started) * 1000)

    def outcome(self, cancelled: bool = False) -> str:
        if cancelled:
            return "cancelled"
        if self.error_code or (self.http_status or 0) >= 400:
            return "error" if self.upstream_sent else "rejected"
        return "ok"

    async def finish(self, cancelled: bool = False) -> None:
        if self.finished:
            return
        self.finished = True
        row = {
            "run_id": self.run_id,
            "model_id": self.model_id,
            "model_name": (self.model_name or "")[:100] or None,
            "provider_request_id": (self.provider_request_id or "")[:200] or None,
            "stream": self.stream,
            "status": self.outcome(cancelled),
            "http_status": self.http_status,
            "error_code": (self.error_code or "")[:100] or None,
            "latency_ms": int((time.perf_counter() - self.started) * 1000),
            "ttft_ms": self.ttft_ms,
            "input_tokens": int(self.usage.get("input_tokens") or 0),
            "output_tokens": int(self.usage.get("output_tokens") or 0),
            "cache_read_tokens": int(self.usage.get("cache_read_input_tokens") or self.usage.get("cache_read_tokens") or 0),
        }
        try:
            await asyncio.to_thread(_write_trace, row, self.started_wall)
        except Exception:  # pragma: no cover - telemetry is best-effort
            logger.warning("Failed to record gateway trace", exc_info=True)


def _write_trace(row: dict, started_wall: float) -> None:
    from datetime import datetime, timezone

    db = SessionLocal()
    try:
        db.add(models.ModelGatewayTrace(started_at=datetime.fromtimestamp(started_wall, timezone.utc).replace(tzinfo=None), **row))
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
