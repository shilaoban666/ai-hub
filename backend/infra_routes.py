"""AI Infra control plane API (/api/infra/*).

Everything here is computed from real platform data:
- ``model_gateway_traces``: one row per request through the model gateway (latency, TTFT, tokens, outcome)
- ``agent_runs``: Agent run lifecycle (queue, duration, status)
- ``infra_model_policies``: per-model traffic policy enforced by the gateway (pause, RPM cap)
- live probes of the database, Redis and the sandbox runtime

Any signed-in user may read the four console pages; ``require_superuser`` guards every
change and every admin-only read. What a regular user gets back is reduced here, not in
the browser: only their own live calls, no other user's private models, and no
deployment details (hosts, images, which safety checks currently fail).
"""

from __future__ import annotations

import asyncio
import math
import shutil
import time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

import models
from auth import CurrentUser, get_current_active_user, verify_password
from database import get_db, settings
from gateway_telemetry import invalidate_policy_cache
from startup_checks import run_preflight_checks


def require_superuser(current_user: CurrentUser = Depends(get_current_active_user)) -> CurrentUser:
    if not current_user.is_superuser:
        raise HTTPException(status_code=403, detail="仅超级管理员可执行此操作")
    return current_user


router = APIRouter(prefix="/api/infra", tags=["ai-infra"], dependencies=[Depends(get_current_active_user)])

# window -> (span seconds, bucket seconds)
WINDOWS: Dict[str, tuple] = {
    "1h": (3600, 300),
    "6h": (6 * 3600, 1800),
    "24h": (24 * 3600, 3600),
    "7d": (7 * 86400, 6 * 3600),
}
TRACE_SCAN_LIMIT = 200_000
GATEWAY_PROTOCOL = "anthropic-messages"


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------


def _utcnow() -> datetime:
    """Naive UTC, matching how run and trace timestamps are written."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _naive(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt.astimezone(timezone.utc).replace(tzinfo=None) if dt.tzinfo else dt


def _iso(dt: Optional[datetime]) -> Optional[str]:
    dt = _naive(dt)
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z") if dt else None


def _window(name: str) -> tuple:
    if name not in WINDOWS:
        raise HTTPException(status_code=400, detail=f"window 仅支持 {', '.join(WINDOWS)}")
    return WINDOWS[name]


def _pct(values: List[float], p: float) -> Optional[int]:
    """Nearest-rank percentile; None when there is no sample."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, math.ceil(p * len(ordered)))
    return int(round(ordered[rank - 1]))


def _host(url: Optional[str]) -> Optional[str]:
    if not url:
        return None
    try:
        return urlparse(url).netloc or url
    except ValueError:
        return None


class _Trace:
    __slots__ = ("started_at", "model_id", "model_name", "status", "latency_ms", "ttft_ms",
                 "input_tokens", "output_tokens", "error_code", "origin", "stream")

    def __init__(self, row):
        (self.started_at, self.model_id, self.model_name, self.status, self.latency_ms, self.ttft_ms,
         self.input_tokens, self.output_tokens, self.error_code, self.origin, self.stream) = row
        self.started_at = _naive(self.started_at)


def _load_traces(db: Session, since: datetime, include_synthetic: bool, model_id: Optional[int] = None) -> List[_Trace]:
    T = models.ModelGatewayTrace
    query = db.query(
        T.started_at, T.model_id, T.model_name, T.status, T.latency_ms, T.ttft_ms,
        T.input_tokens, T.output_tokens, T.error_code, T.origin, T.stream,
    ).filter(T.started_at >= since)
    if not include_synthetic:
        query = query.filter(T.origin == "live")
    if model_id is not None:
        query = query.filter(T.model_id == model_id)
    return [_Trace(r) for r in query.order_by(T.started_at.desc()).limit(TRACE_SCAN_LIMIT).all()]


def _summarize(rows: Iterable[_Trace]) -> Dict[str, Any]:
    rows = list(rows)
    statuses = Counter(r.status for r in rows)
    ok = [r for r in rows if r.status == "ok"]
    judged = len(rows) - statuses.get("cancelled", 0)
    latencies = [r.latency_ms for r in ok]
    ttfts = [r.ttft_ms for r in ok if r.stream and r.ttft_ms is not None]
    decode_tokens = decode_seconds = 0.0
    for r in ok:
        if r.stream and r.ttft_ms is not None and r.latency_ms > r.ttft_ms and r.output_tokens:
            decode_tokens += r.output_tokens
            decode_seconds += (r.latency_ms - r.ttft_ms) / 1000.0
    input_tokens = sum(int(r.input_tokens or 0) for r in rows)
    output_tokens = sum(int(r.output_tokens or 0) for r in rows)
    return {
        "requests": len(rows),
        "ok": len(ok),
        "errors": statuses.get("error", 0),
        "rejected": statuses.get("rejected", 0),
        "cancelled": statuses.get("cancelled", 0),
        "success_rate": round(len(ok) / judged, 4) if judged else None,
        "latency_p50_ms": _pct(latencies, 0.50),
        "latency_p95_ms": _pct(latencies, 0.95),
        "latency_p99_ms": _pct(latencies, 0.99),
        "ttft_p50_ms": _pct(ttfts, 0.50),
        "ttft_p95_ms": _pct(ttfts, 0.95),
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens,
        "decode_tps": round(decode_tokens / decode_seconds, 1) if decode_seconds > 0 else None,
    }


def _bucketize(rows: List[_Trace], start: datetime, span: int, step: int) -> List[Dict[str, Any]]:
    count = span // step
    groups: Dict[int, List[_Trace]] = defaultdict(list)
    for r in rows:
        index = int((r.started_at - start).total_seconds() // step)
        if 0 <= index < count:
            groups[index].append(r)
    series = []
    for i in range(count):
        bucket = groups.get(i, [])
        ok_lat = [r.latency_ms for r in bucket if r.status == "ok"]
        ttft = [r.ttft_ms for r in bucket if r.status == "ok" and r.ttft_ms is not None]
        series.append({
            "t": _iso(start + timedelta(seconds=i * step)),
            "requests": len(bucket),
            "errors": sum(1 for r in bucket if r.status in ("error", "rejected")),
            "latency_p50_ms": _pct(ok_lat, 0.50),
            "latency_p95_ms": _pct(ok_lat, 0.95),
            "ttft_p50_ms": _pct(ttft, 0.50),
            "tokens": sum(int(r.input_tokens or 0) + int(r.output_tokens or 0) for r in bucket),
        })
    return series


def _can_see_model(model: Optional[models.AIModel], user: CurrentUser) -> bool:
    """Models people added for themselves stay between their owner and the admins."""
    return user.is_superuser or model is None or model.scope != "user" or model.user_id == user.user_id


def _model_index(db: Session) -> Dict[int, models.AIModel]:
    return {m.id: m for m in db.query(models.AIModel).all()}


# ---------------------------------------------------------------------------
# overview
# ---------------------------------------------------------------------------


@router.get("/overview")
def infra_overview(
    window: str = Query("24h"),
    include_synthetic: bool = Query(True),
    current_user: CurrentUser = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    span, step = _window(window)
    now = _utcnow()
    start = now - timedelta(seconds=span)
    # Align buckets to whole steps (last bucket contains "now") so charts do not jitter between refreshes.
    now_ts = now.replace(tzinfo=timezone.utc).timestamp()
    aligned_start = datetime.fromtimestamp(math.ceil(now_ts / step) * step - span, timezone.utc).replace(tzinfo=None)
    rows = _load_traces(db, now - timedelta(seconds=span * 2), include_synthetic)
    current = [r for r in rows if r.started_at >= start]
    previous = [r for r in rows if r.started_at < start]

    model_lookup = _model_index(db)
    per_model: Dict[Any, List[_Trace]] = defaultdict(list)
    for r in current:
        per_model[r.model_id].append(r)
    model_rows = []
    total_requests = len(current) or 1
    for model_id, items in per_model.items():
        summary = _summarize(items)
        model = model_lookup.get(model_id) if model_id is not None else None
        if not _can_see_model(model, current_user):
            continue
        model_rows.append({
            "model_id": model_id,
            "name": (model.name if model else None) or items[0].model_name or "未识别模型",
            "provider": model.provider if model else None,
            "requests": summary["requests"],
            "share": round(summary["requests"] / total_requests, 4),
            "success_rate": summary["success_rate"],
            "latency_p95_ms": summary["latency_p95_ms"],
            "ttft_p95_ms": summary["ttft_p95_ms"],
            "total_tokens": summary["total_tokens"],
            "decode_tps": summary["decode_tps"],
        })
    model_rows.sort(key=lambda m: m["requests"], reverse=True)

    error_counter: Dict[str, Dict[str, Any]] = {}
    for r in current:
        if r.status not in ("error", "rejected"):
            continue
        code = r.error_code or "UNKNOWN"
        entry = error_counter.setdefault(code, {"code": code, "count": 0, "last_at": None, "status": r.status})
        entry["count"] += 1
        if entry["last_at"] is None or r.started_at > entry["last_at"]:
            entry["last_at"] = r.started_at
    errors = sorted(error_counter.values(), key=lambda e: e["count"], reverse=True)[:8]
    for e in errors:
        e["last_at"] = _iso(e["last_at"])

    R = models.AgentRun
    run_rows = db.query(R.status, R.source, R.duration_ms).filter(R.started_at >= start).all()
    durations = [int(d) for _, _, d in run_rows if d is not None]
    live_counts = dict(db.query(R.status, func.count(R.id)).filter(R.status.in_(["queued", "running"])).group_by(R.status).all())

    return {
        "window": window,
        "bucket_seconds": step,
        "generated_at": _iso(now),
        "has_synthetic": any(r.origin != "live" for r in current),
        "summary": _summarize(current),
        "previous": _summarize(previous),
        "series": _bucketize(current, aligned_start, span, step),
        "models": model_rows[:12],
        "errors": errors,
        "runs": {
            "total": len(run_rows),
            "by_status": dict(Counter(s for s, _, _ in run_rows)),
            "by_source": dict(Counter(src or "web" for _, src, _ in run_rows)),
            "duration_p50_ms": _pct(durations, 0.50),
            "duration_p95_ms": _pct(durations, 0.95),
            "running": int(live_counts.get("running", 0)),
            "queued": int(live_counts.get("queued", 0)),
        },
    }


# ---------------------------------------------------------------------------
# model gateway: models + policies
# ---------------------------------------------------------------------------


class ModelPolicyUpdate(BaseModel):
    enabled: bool = True
    rpm_limit: int = Field(0, ge=0, le=100_000)
    note: Optional[str] = Field(None, max_length=200)


def _policy_dict(policy: Optional[models.InfraModelPolicy]) -> Dict[str, Any]:
    if policy is None:
        return {"enabled": True, "rpm_limit": 0, "note": None, "updated_at": None, "customized": False}
    return {
        "enabled": bool(policy.enabled),
        "rpm_limit": int(policy.rpm_limit or 0),
        "note": policy.note,
        "updated_at": _iso(policy.updated_at),
        "customized": True,
    }


@router.get("/models")
def infra_models(
    window: str = Query("24h"),
    include_synthetic: bool = Query(True),
    current_user: CurrentUser = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    span, _ = _window(window)
    now = _utcnow()
    start = now - timedelta(seconds=span)
    spark_step = span // 24
    rows = _load_traces(db, start, include_synthetic)
    by_model: Dict[Any, List[_Trace]] = defaultdict(list)
    for r in rows:
        by_model[r.model_id].append(r)
    policies = {p.model_id: p for p in db.query(models.InfraModelPolicy).all()}
    items = []
    for m in db.query(models.AIModel).filter(models.AIModel.is_deleted == False).order_by(models.AIModel.id).all():  # noqa: E712
        if not _can_see_model(m, current_user):
            continue
        traces = by_model.get(m.id, [])
        spark = [0] * 24
        for r in traces:
            index = int((r.started_at - start).total_seconds() // spark_step)
            if 0 <= index < 24:
                spark[index] += 1
        summary = _summarize(traces)
        policy = _policy_dict(policies.get(m.id))
        endpoint_host = _host(m.api_proxy_url) or ("api.anthropic.com" if m.api_protocol == GATEWAY_PROTOCOL else None)
        if not current_user.is_superuser:
            policy["note"] = endpoint_host = None
        items.append({
            "id": m.id,
            "name": m.name,
            "provider": m.provider,
            "scope": m.scope,
            "protocol": m.api_protocol,
            "via_gateway": m.api_protocol == GATEWAY_PROTOCOL,
            "endpoint_host": endpoint_host,
            "is_enabled": bool(m.is_enabled),
            "health_status": m.health_status,
            "policy": policy,
            "stats": summary,
            "sparkline": spark,
        })
    items.sort(key=lambda i: (not i["via_gateway"], -i["stats"]["requests"], i["id"]))
    return {"window": window, "items": items}


@router.put("/models/{model_id}/policy")
def update_model_policy(
    model_id: int,
    body: ModelPolicyUpdate,
    current_user: CurrentUser = Depends(require_superuser),
    db: Session = Depends(get_db),
):
    model = db.query(models.AIModel).filter(models.AIModel.id == model_id, models.AIModel.is_deleted == False).first()  # noqa: E712
    if model is None:
        raise HTTPException(status_code=404, detail="模型不存在")
    policy = db.query(models.InfraModelPolicy).filter(models.InfraModelPolicy.model_id == model_id).first()
    if policy is None:
        policy = models.InfraModelPolicy(model_id=model_id)
        db.add(policy)
    policy.enabled = body.enabled
    policy.rpm_limit = body.rpm_limit
    policy.note = (body.note or "").strip() or None
    policy.updated_by = current_user.user_id
    policy.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(policy)
    invalidate_policy_cache()
    return _policy_dict(policy)


# ---------------------------------------------------------------------------
# traces
# ---------------------------------------------------------------------------


def _run_context(db: Session, run_ids: Iterable[str]) -> Dict[str, Dict[str, Any]]:
    run_ids = [r for r in set(run_ids) if r]
    if not run_ids:
        return {}
    runs = db.query(models.AgentRun.id, models.AgentRun.agent_id, models.AgentRun.user_id, models.AgentRun.source) \
        .filter(models.AgentRun.id.in_(run_ids)).all()
    agent_ids = {a for _, a, _, _ in runs}
    user_ids = {u for _, _, u, _ in runs}
    agents = dict(db.query(models.Agent.id, models.Agent.name).filter(models.Agent.id.in_(agent_ids)).all()) if agent_ids else {}
    users = {
        u.id: (u.first_name or u.username)
        for u in db.query(models.User).filter(models.User.id.in_(user_ids)).all()
    } if user_ids else {}
    return {
        rid: {"agent_id": aid, "agent_name": agents.get(aid), "user_id": uid, "user_name": users.get(uid), "source": src}
        for rid, aid, uid, src in runs
    }


def _trace_dict(t: models.ModelGatewayTrace, ctx: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": t.id,
        "started_at": _iso(t.started_at),
        "run_id": t.run_id,
        "model_id": t.model_id,
        "model_name": t.model_name,
        "status": t.status,
        "http_status": t.http_status,
        "error_code": t.error_code,
        "stream": bool(t.stream),
        "latency_ms": t.latency_ms,
        "ttft_ms": t.ttft_ms,
        "input_tokens": int(t.input_tokens or 0),
        "output_tokens": int(t.output_tokens or 0),
        "cache_read_tokens": int(t.cache_read_tokens or 0),
        "origin": t.origin,
        "provider_request_id": t.provider_request_id,
        **(ctx.get(t.run_id) or {}),
    }


@router.get("/traces")
def infra_traces(
    window: str = Query("24h"),
    status: Optional[str] = Query(None),
    model_id: Optional[int] = Query(None),
    origin: Optional[str] = Query(None),
    run_id: Optional[str] = Query(None, max_length=32),
    slow_only: bool = Query(False),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    current_user: CurrentUser = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    span, _ = _window(window)
    T = models.ModelGatewayTrace
    query = db.query(T).filter(T.started_at >= _utcnow() - timedelta(seconds=span))
    if not current_user.is_superuser:
        own_runs = select(models.AgentRun.id).where(models.AgentRun.user_id == current_user.user_id)
        query = query.filter(or_(T.origin == "synthetic", T.run_id.in_(own_runs)))
    if status:
        query = query.filter(T.status == status)
    if model_id is not None:
        query = query.filter(T.model_id == model_id)
    if origin:
        query = query.filter(T.origin == origin)
    if run_id:
        query = query.filter(T.run_id == run_id.strip())
    if slow_only:
        latencies = [r[0] for r in query.with_entities(T.latency_ms).filter(T.status == "ok").limit(TRACE_SCAN_LIMIT).all()]
        threshold = _pct(latencies, 0.95)
        if threshold is not None:
            query = query.filter(T.latency_ms >= threshold)
    total = query.count()
    rows = query.order_by(T.started_at.desc(), T.id.desc()).offset((page - 1) * page_size).limit(page_size).all()
    ctx = _run_context(db, (r.run_id for r in rows))
    return {"total": total, "page": page, "page_size": page_size, "items": [_trace_dict(r, ctx) for r in rows]}


@router.get("/runs/{run_id}")
def infra_run_detail(
    run_id: str,
    current_user: CurrentUser = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    run = db.query(models.AgentRun).filter(models.AgentRun.id == run_id).first()
    T = models.ModelGatewayTrace
    traces = db.query(T).filter(T.run_id == run_id).order_by(T.started_at, T.id).all()
    if run is not None:
        visible = current_user.is_superuser or run.user_id == current_user.user_id
    else:
        visible = bool(traces) and (current_user.is_superuser or all(t.origin == "synthetic" for t in traces))
    if not visible:
        # The same answer as for a missing run, so ids of other people's runs cannot be probed.
        raise HTTPException(status_code=404, detail="找不到这次运行")
    ctx = _run_context(db, [run_id])
    anchor = _naive(run.started_at) if run and run.started_at else (_naive(traces[0].started_at) if traces else None)
    calls = []
    for t in traces:
        item = _trace_dict(t, ctx)
        item["offset_ms"] = int((_naive(t.started_at) - anchor).total_seconds() * 1000) if anchor else 0
        calls.append(item)
    duration = int(run.duration_ms) if run and run.duration_ms is not None else None
    if duration is None and calls:
        duration = max(c["offset_ms"] + c["latency_ms"] for c in calls)
    return {
        "run": {
            "id": run_id,
            "status": run.status if run else None,
            "source": run.source if run else None,
            "runtime_protocol": run.runtime_protocol if run else None,
            "started_at": _iso(run.started_at) if run else (calls[0]["started_at"] if calls else None),
            "finished_at": _iso(run.finished_at) if run else None,
            "duration_ms": duration,
            "input_tokens": int(run.input_tokens or 0) if run else sum(c["input_tokens"] for c in calls),
            "output_tokens": int(run.output_tokens or 0) if run else sum(c["output_tokens"] for c in calls),
            "error_code": run.error_code if run else None,
            "error_message": (run.error_message or "")[:500] if run else None,
            **(ctx.get(run_id) or {}),
        },
        "calls": calls,
        "summary": _summarize([_Trace((t.started_at, t.model_id, t.model_name, t.status, t.latency_ms, t.ttft_ms,
                                       t.input_tokens, t.output_tokens, t.error_code, t.origin, t.stream)) for t in traces]),
    }


# ---------------------------------------------------------------------------
# health, alerts, guardrails
# ---------------------------------------------------------------------------


async def _probe_redis() -> Dict[str, Any]:
    if not (settings.redis_host or "").strip():
        return {"status": "down", "detail": "未配置 REDIS_HOST，Web 对话流式输出不可用", "latency_ms": None}
    started = time.perf_counter()
    try:
        from agent_stream_redis import get_store

        await asyncio.wait_for(get_store().client.ping(), timeout=2)
        return {"status": "ok", "detail": f"{settings.redis_host}:{settings.redis_port}",
                "latency_ms": round((time.perf_counter() - started) * 1000, 1)}
    except Exception as exc:
        return {"status": "down", "detail": f"无法连接：{type(exc).__name__}", "latency_ms": None}


def _sandbox_mode() -> str:
    return (settings.claude_code_sandbox_type or settings.agent_sandbox_type or "directory").strip()


# What regular users read instead of hosts, image names and configuration hints.
PUBLIC_COMPONENT_DETAIL = {
    "database": "保存用户、技能、对话和运行记录",
    "redis": "缓存对话的流式输出，断线后可以接着看",
    "sandbox": "Agent 的代码和命令在隔离环境里执行",
}


@router.get("/health")
async def infra_health(
    current_user: CurrentUser = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    components: List[Dict[str, Any]] = []
    alerts: List[Dict[str, Any]] = []
    now = _utcnow()

    started = time.perf_counter()
    try:
        db.execute(text("SELECT 1"))
        components.append({"key": "database", "name": "业务数据库", "status": "ok",
                           "latency_ms": round((time.perf_counter() - started) * 1000, 1),
                           "detail": db.bind.dialect.name if db.bind is not None else "sql"})
    except Exception as exc:
        components.append({"key": "database", "name": "业务数据库", "status": "down", "latency_ms": None,
                           "detail": f"查询失败：{type(exc).__name__}"})
        alerts.append({"level": "critical", "title": "业务数据库不可用", "detail": "所有页面与运行都会受影响"})

    redis = await _probe_redis()
    components.append({"key": "redis", "name": "流式缓存 Redis", **redis})
    if redis["status"] != "ok":
        alerts.append({"level": "critical", "title": "Redis 不可用", "detail": redis["detail"]})

    # Model gateway: judge the last 15 minutes of live traffic.
    recent = _load_traces(db, now - timedelta(minutes=15), include_synthetic=False)
    summary = _summarize(recent)
    if not recent:
        gateway_status, gateway_detail = "idle", "最近 15 分钟没有请求"
    elif (summary["success_rate"] or 0) < 0.9:
        gateway_status, gateway_detail = "down", f"最近 15 分钟成功率 {summary['success_rate']:.0%}"
    elif (summary["success_rate"] or 0) < 0.98:
        gateway_status, gateway_detail = "warn", f"最近 15 分钟成功率 {summary['success_rate']:.1%}"
    else:
        gateway_status, gateway_detail = "ok", f"最近 15 分钟 {summary['requests']} 次请求"
    components.append({"key": "gateway", "name": "模型网关", "status": gateway_status,
                       "latency_ms": summary["latency_p95_ms"], "detail": gateway_detail})
    if gateway_status in ("warn", "down"):
        alerts.append({"level": "critical" if gateway_status == "down" else "warning",
                       "title": "模型网关错误率升高", "detail": gateway_detail})

    mode = _sandbox_mode()
    if mode == "container":
        docker = shutil.which("docker")
        components.append({"key": "sandbox", "name": "Agent 沙箱", "status": "ok" if docker else "down", "latency_ms": None,
                           "detail": f"容器隔离 · 镜像 {settings.claude_code_container_image}" if docker else "容器模式但未找到 docker 命令"})
        if not docker:
            alerts.append({"level": "critical", "title": "沙箱运行时缺失", "detail": "容器隔离模式下找不到 docker，Agent 无法启动"})
    else:
        components.append({"key": "sandbox", "name": "Agent 沙箱", "status": "warn" if mode == "directory" else "ok",
                           "latency_ms": None,
                           "detail": "目录隔离（仅建议本地开发）" if mode == "directory" else f"{mode} 隔离"})

    R = models.AgentRun
    running = db.query(func.count(R.id)).filter(R.status == "running").scalar() or 0
    queued = db.query(func.count(R.id)).filter(R.status == "queued").scalar() or 0
    grace = now - timedelta(seconds=max(60, settings.agent_execution_lease_seconds * 2))
    stuck = db.query(R.id).filter(R.status == "running", R.lease_until.isnot(None), R.lease_until < grace).limit(20).all()
    components.append({"key": "runner", "name": "Agent 调度", "status": "warn" if stuck else "ok", "latency_ms": None,
                       "detail": f"运行中 {running} · 排队 {queued}"})
    if stuck:
        alerts.append({"level": "warning", "title": f"{len(stuck)} 个运行租约已过期",
                       "detail": "Worker 可能已退出，运行恢复任务会接管",
                       "run_ids": [r[0] for r in stuck]})
    if queued >= max(5, settings.agent_max_queued_runs // 2):
        alerts.append({"level": "warning", "title": "运行排队积压", "detail": f"当前排队 {queued} 个，上限 {settings.agent_max_queued_runs}"})

    instance_counts = dict(db.query(models.RuntimeInstance.status, func.count(models.RuntimeInstance.id))
                           .group_by(models.RuntimeInstance.status).all())
    failing = [m.name for m in db.query(models.AIModel).filter(
        models.AIModel.is_deleted == False, models.AIModel.is_enabled == True,  # noqa: E712
        models.AIModel.health_status.in_(["unhealthy", "error", "down"])).all()]
    if failing:
        alerts.append({"level": "warning", "title": "模型健康检查失败", "detail": "、".join(failing[:5])})
    paused = [p.model_id for p in db.query(models.InfraModelPolicy).filter(models.InfraModelPolicy.enabled == False).all()]  # noqa: E712
    if paused:
        alerts.append({"level": "info", "title": f"{len(paused)} 个模型已暂停接收流量", "detail": "在「模型网关」页可恢复"})

    if current_user.is_superuser:
        preflight = await run_preflight_checks(db)
    else:
        preflight = None
        components = [{**c, "detail": PUBLIC_COMPONENT_DETAIL.get(c["key"], c["detail"])} for c in components]
        alerts = [{"level": a["level"], "title": a["title"], "detail": None} for a in alerts]
    return {
        "generated_at": _iso(now),
        "components": components,
        "alerts": alerts,
        "runtime_instances": {k or "unknown": int(v) for k, v in instance_counts.items()},
        "preflight": preflight,
    }


@router.get("/preflight", dependencies=[Depends(require_superuser)])
async def infra_preflight(db: Session = Depends(get_db)):
    return await run_preflight_checks(db)


@router.get("/setup-status", dependencies=[Depends(require_superuser)])
async def infra_setup_status(db: Session = Depends(get_db)):
    """Step-by-step onboarding checklist status for superusers (T03)."""
    preflight = await run_preflight_checks(db, check_docker=True, check_dns=True)
    by_key = {item["key"]: item for item in preflight["items"]}

    platform_models = (
        db.query(models.AIModel)
        .filter(
            models.AIModel.is_deleted == False,  # noqa: E712
            models.AIModel.scope == "platform",
            models.AIModel.is_enabled == True,  # noqa: E712
        )
        .all()
    )
    has_model = len(platform_models) > 0
    model_dns_ok = by_key.get("upstream_models", {}).get("status") == "ok"
    assistant_ok = by_key.get("default_assistant", {}).get("status") == "ok"
    env_ok = (
        by_key.get("encryption_key", {}).get("status") == "ok"
        and by_key.get("redis", {}).get("status") == "ok"
        and by_key.get("sandbox_os_match", {}).get("status") != "error"
        and by_key.get("runtime_image", {}).get("status") != "error"
    )
    live_runs_ok = (
        db.query(models.AgentRun.id)
        .filter(models.AgentRun.status.in_(("succeeded", "completed")))
        .first()
        is not None
    )
    skills_count = db.query(func.count(models.Skill.id)).filter(models.Skill.is_deleted == False).scalar() or 0  # noqa: E712
    mcps_count = db.query(func.count(models.McpService.id)).filter(models.McpService.is_deleted == False).scalar() or 0  # noqa: E712

    kb_configured = False
    try:
        from knowledge_models import KnowledgeSettings

        kb_row = db.query(KnowledgeSettings).first()
        kb_configured = bool(kb_row and (kb_row.bailian_workspace_id or "").strip())
    except Exception:
        kb_configured = False

    steps = [
        {
            "key": "environment",
            "title": "确认基础环境就绪（密钥、Redis、沙箱）",
            "description": "检查凭证加密密钥、流式缓存 Redis 与执行沙箱是否匹配当前系统。",
            "required": True,
            "done": env_ok,
            "status": "done" if env_ok else "blocked",
            "action_path": "/admin/infra/health",
            "action_label": "查看启动自检",
            "detail": "基础运行环境全部通过" if env_ok else "存在阻断项，请按「健康与安全」页面的修复步骤处理",
        },
        {
            "key": "model",
            "title": "连接平台模型并测试连通性",
            "description": "添加至少一个已启用的平台模型，并使用「测试连接」验证地址与模型名。",
            "required": True,
            "done": has_model and model_dns_ok,
            "status": "done" if (has_model and model_dns_ok) else ("pending" if env_ok else "waiting"),
            "action_path": "/admin/models",
            "action_label": "去模型管理",
            "detail": f"已启用 {len(platform_models)} 个平台模型" if has_model else "尚未添加平台模型",
        },
        {
            "key": "assistant",
            "title": "发布运行设置与默认助手",
            "description": "在默认助手中选择已启用的模型并点击发布，工作台即可对全员开放。",
            "required": True,
            "done": assistant_ok,
            "status": "done" if assistant_ok else "pending",
            "action_path": "/admin/workbench-settings",
            "action_label": "去设置默认助手",
            "detail": by_key.get("default_assistant", {}).get("summary") or "",
        },
        {
            "key": "first_chat",
            "title": "发起第一条对话验证全链路",
            "description": "进入工作台发送一条问候或业务提问，确认流式回复正常返回。",
            "required": True,
            "done": live_runs_ok,
            "status": "done" if live_runs_ok else "pending",
            "action_path": "/workspace/chat",
            "action_label": "前往工作台对话",
            "detail": "已完成首条对话验证" if live_runs_ok else "尚未产生成功的对话记录",
        },
        {
            "key": "skills",
            "title": "（可选）导入业务技能与连接器",
            "description": "导入团队的 SKILL.md 技能包或接入连接器，让助手能直接处理业务任务。",
            "required": False,
            "done": skills_count > 0 or mcps_count > 0,
            "status": "done" if (skills_count > 0 or mcps_count > 0) else "optional",
            "action_path": "/admin/skills",
            "action_label": "管理技能",
            "detail": f"已有 {skills_count} 个技能 · {mcps_count} 个连接器",
        },
        {
            "key": "knowledge",
            "title": "（可选）接入企业知识库",
            "description": "配置文档检索空间，让回答自动引用团队沉淀的制度与 SOP。",
            "required": False,
            "done": kb_configured,
            "status": "done" if kb_configured else "optional",
            "action_path": "/admin/knowledge-settings",
            "action_label": "配置知识库",
            "detail": "知识库已接入" if kb_configured else "暂未接入（不影响对话和技能使用）",
        },
    ]

    required_steps = [s for s in steps if s["required"]]
    completed_required = sum(1 for s in required_steps if s["done"])
    return {
        "all_required_done": completed_required == len(required_steps),
        "completed_required": completed_required,
        "total_required": len(required_steps),
        "steps": steps,
        "preflight": preflight,
    }


def _guard(key: str, name: str, ok: bool, value: str, detail: str, warn_level: str = "warn") -> Dict[str, Any]:
    return {"key": key, "name": name, "status": "ok" if ok else warn_level, "value": value, "detail": detail}


# Regular users learn which protections exist. Results stay with admins: "the signing key
# is still the default" is an instruction to an attacker, so no value or status is sent.
# A check without an entry here is left out for them.
PUBLIC_GUARD_DETAIL = {
    "sandbox": "Agent 在独立的沙箱里运行，碰不到平台自身的文件和进程",
    "container_limits": "限制单个运行可占用的 CPU、内存和进程数，防止拖垮宿主机",
    "container_network": "控制沙箱能访问哪些网络",
    "private_networks": "控制连接器能否访问内网地址，防范 SSRF",
    "allowed_hosts": "可以只放行已知服务的域名",
    "egress_proxy": "支持统一出口，便于审计和封禁",
    "gateway_upstream_exceptions": "校验模型上游域名解析到的地址，例外网段需要显式放行",
    "stdio": "限制本地连接器可以启动的命令",
    "credential_key": "模型 Key 与连接器请求头以 AES-GCM 加密落库",
    "run_credential_ttl": "沙箱内只拿到短期的一次性 Run 凭证，拿不到真实模型 Key",
    "jwt_secret": "登录令牌经过签名，篡改后会被拒绝",
    "default_admin": "检查初始管理员密码是否已更换",
    "open_call_query": "控制开放接口能否把密钥放进 URL",
    "cors": "限制哪些网站的页面可以调用后端",
    "upload_limits": "限制单次对话上传的数量和大小",
}


@router.get("/guardrails")
def infra_guardrails(
    current_user: CurrentUser = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    mode = _sandbox_mode()
    admin = db.query(models.User).filter(models.User.username == settings.default_admin_username).first()
    default_admin_password = bool(admin and verify_password(settings.default_admin_password, admin.password_hash))
    allowed_hosts = [h.strip() for h in (settings.mcp_allowed_hosts or "").split(",") if h.strip()]
    stdio = [c.strip() for c in (settings.mcp_stdio_allowed_commands or "").split(",") if c.strip()]
    cors = [c.strip() for c in (settings.cors_origins or "").split(",") if c.strip()]
    gateway_exceptions = [c.strip() for c in (settings.model_gateway_allowed_upstream_networks or "").split(",") if c.strip()]
    groups = [
        {
            "key": "isolation",
            "name": "执行隔离",
            "items": [
                _guard("sandbox", "Agent 沙箱模式", mode in ("container", "native"), mode,
                       "容器隔离：每个 Agent 独立容器与工作区" if mode == "container"
                       else "原生账户隔离" if mode == "native" else "目录隔离只适合本地开发，生产建议改为 container"),
                _guard("container_limits", "容器资源上限", mode != "container" or bool(settings.claude_code_container_memory),
                       f"{settings.claude_code_container_cpus} CPU · {settings.claude_code_container_memory} 内存 · {settings.claude_code_container_pids_limit} 进程",
                       "限制单个运行可占用的资源，防止拖垮宿主机"),
                _guard("container_network", "容器网络", settings.claude_code_container_network != "host",
                       settings.claude_code_container_network, "host 网络会让沙箱直接访问宿主机端口"),
            ],
        },
        {
            "key": "egress",
            "name": "出口与 SSRF 防护",
            "items": [
                _guard("private_networks", "MCP 访问内网", not settings.mcp_allow_private_networks,
                       "已禁止" if not settings.mcp_allow_private_networks else "已允许",
                       "禁止 MCP 访问 10.x / 172.16.x / 192.168.x / 169.254.169.254 等地址"),
                _guard("allowed_hosts", "MCP 域名白名单", bool(allowed_hosts),
                       f"{len(allowed_hosts)} 个域名" if allowed_hosts else "未限制",
                       "、".join(allowed_hosts[:4]) if allowed_hosts else "设置 MCP_ALLOWED_HOSTS 只放行已知服务"),
                _guard("egress_proxy", "出口代理", bool(settings.mcp_egress_proxy_url),
                       "已配置" if settings.mcp_egress_proxy_url else "未配置", "统一出口便于审计和封禁", "info"),
                _guard("gateway_upstream_exceptions", "模型网关内网放行", not gateway_exceptions,
                       "、".join(gateway_exceptions) if gateway_exceptions else "无",
                       "平台模型域名只允许解析到公网 IP；放行的网段（如代理 fake-ip）会绕过这一检查", "info"),
                _guard("stdio", "Stdio 命令白名单", bool(stdio),
                       "、".join(stdio[:4]) if stdio else "未限制", "限制本地 MCP 可启动的命令"),
            ],
        },
        {
            "key": "secrets",
            "name": "凭证与身份",
            "items": [
                _guard("credential_key", "凭证加密密钥", bool(settings.agent_credential_encryption_key),
                       f"已配置 · {settings.agent_credential_key_version}" if settings.agent_credential_encryption_key else "未配置",
                       "模型 Key 与 MCP 请求头以 AES-GCM 加密落库", "critical"),
                _guard("run_credential_ttl", "Run 临时凭证有效期", settings.model_gateway_credential_ttl_seconds <= 3600,
                       f"{settings.model_gateway_credential_ttl_seconds // 60} 分钟",
                       "沙箱内只拿到一次性 Run 凭证，拿不到真实模型 Key"),
                _guard("jwt_secret", "JWT 签名密钥", settings.jwt_secret_key not in ("", "aihub-core-local-dev-secret-change-in-prod", "change-this-to-a-strong-random-secret"),
                       "已自定义" if settings.jwt_secret_key not in ("aihub-core-local-dev-secret-change-in-prod", "change-this-to-a-strong-random-secret") else "仍为默认值",
                       "默认密钥可被用来伪造登录令牌", "critical"),
                _guard("default_admin", "默认管理员密码", not default_admin_password,
                       "已修改" if not default_admin_password else "仍为初始密码", "首次部署后请立即修改", "critical"),
            ],
        },
        {
            "key": "surface",
            "name": "对外暴露面",
            "items": [
                _guard("open_call_query", "开放接口 URL 传参密钥", not settings.agent_open_call_allow_query,
                       "已禁止" if not settings.agent_open_call_allow_query else "已允许",
                       "密钥放在 URL 里会进入访问日志和浏览器历史"),
                _guard("cors", "跨域来源", bool(cors) and "*" not in cors,
                       f"{len(cors)} 个来源" if cors else "未配置", "、".join(cors[:3]) if cors else "生产环境应显式列出前端域名"),
                _guard("upload_limits", "上传限制", settings.agent_max_upload_file_bytes <= 50 * 1024 * 1024,
                       f"单文件 {settings.agent_max_upload_file_bytes // 1024 // 1024} MB · 最多 {settings.agent_max_upload_files} 个",
                       "限制单次对话上传的数量和大小"),
            ],
        },
    ]
    if not current_user.is_superuser:
        return {
            "groups": [{
                "key": g["key"],
                "name": g["name"],
                "items": [{"key": i["key"], "name": i["name"], "detail": PUBLIC_GUARD_DETAIL[i["key"]]}
                          for i in g["items"] if i["key"] in PUBLIC_GUARD_DETAIL],
            } for g in groups],
            "score": None,
        }
    flat = [i for g in groups for i in g["items"]]
    return {
        "groups": groups,
        "score": {
            "passed": sum(1 for i in flat if i["status"] == "ok"),
            "total": len(flat),
            "critical": sum(1 for i in flat if i["status"] == "critical"),
        },
    }
