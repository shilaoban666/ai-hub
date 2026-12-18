"""Generate clearly-labelled synthetic gateway traffic for demos of the AI Infra console.

Rows are written with origin="synthetic" and synthetic run ids (prefix "syn"), so the console
can show or hide them and they never mix with billing or real runs.

    python seed_infra_traffic.py            # 7 days of traffic for existing models
    python seed_infra_traffic.py --days 2   # shorter history
    python seed_infra_traffic.py --clear    # remove all synthetic rows
"""

from __future__ import annotations

import argparse
import math
import random
import secrets
from datetime import datetime, timedelta, timezone

import models
from database import Base, SessionLocal, engine

# name, typical TTFT ms, decode tokens/s, base error rate
DEFAULT_PROFILES = [
    ("claude-sonnet", 650, 78, 0.012),
    ("claude-haiku", 320, 145, 0.008),
    ("qwen2.5-32b-instruct (vLLM)", 210, 62, 0.02),
]
ERRORS = [("UPSTREAM_TIMEOUT", "error", 504), ("OVERLOADED_ERROR", "error", 529),
          ("UPSTREAM_CONNECTION_FAILED", "error", 502), ("MODEL_RATE_LIMITED", "rejected", 429)]


def _profiles(db):
    # Only models served through the Anthropic-protocol gateway produce gateway traces.
    rows = db.query(models.AIModel).filter(
        models.AIModel.is_deleted == False, models.AIModel.is_enabled == True,  # noqa: E712
        models.AIModel.api_protocol == "anthropic-messages",
    ).all()
    if not rows:
        return [(None, name, ttft, tps, err) for name, ttft, tps, err in DEFAULT_PROFILES]
    out = []
    for i, m in enumerate(rows[:5]):
        name, ttft, tps, err = DEFAULT_PROFILES[i % len(DEFAULT_PROFILES)]
        local = any(k in (m.api_proxy_url or "") for k in ("127.0.0.1", "localhost")) or "vllm" in (m.provider or "").lower()
        out.append((m.id, m.name, 220 if local else ttft, 60 if local else tps, err))
    return out


def _diurnal(ts: datetime) -> float:
    hour = (ts.hour + 8) % 24  # Asia/Shanghai working hours
    return 0.15 + 0.85 * max(0.0, math.sin(math.pi * (hour - 7) / 15)) if 7 <= hour <= 22 else 0.08


def seed(days: int, peak_rpm: float, seed_value: int | None) -> int:
    rng = random.Random(seed_value)
    Base.metadata.create_all(bind=engine, tables=[models.ModelGatewayTrace.__table__])
    db = SessionLocal()
    try:
        profiles = _profiles(db)
        weights = [0.55, 0.3, 0.15, 0.1, 0.05][: len(profiles)]
        now = datetime.now(timezone.utc).replace(tzinfo=None, second=0, microsecond=0)
        start = now - timedelta(days=days)
        # A short incident two hours ago: latency spike and timeouts on the busiest model.
        incident = (now - timedelta(hours=2, minutes=20), now - timedelta(hours=1, minutes=50))
        batch, written, minute = [], 0, start
        while minute < now:
            expected_runs = peak_rpm * _diurnal(minute) / 4
            for _ in range(_poisson(rng, expected_runs)):
                model_id, name, ttft_base, tps, err = rng.choices(profiles, weights)[0]
                run_id = "syn" + secrets.token_hex(12)
                t = minute + timedelta(seconds=rng.uniform(0, 59))
                in_incident = incident[0] <= t <= incident[1] and model_id == profiles[0][0]
                for step in range(rng.randint(2, 7)):  # an agent run makes several model calls
                    ttft = int(rng.lognormvariate(math.log(ttft_base * (3.2 if in_incident else 1)), 0.35))
                    out_tokens = int(rng.lognormvariate(math.log(380), 0.8))
                    latency = ttft + int(out_tokens / max(5, rng.gauss(tps, tps * 0.12)) * 1000)
                    status, code, http = "ok", None, 200
                    if rng.random() < err * (8 if in_incident else 1):
                        code, status, http = rng.choice(ERRORS)
                        latency = 600_000 if code == "UPSTREAM_TIMEOUT" else rng.randint(30, 900)
                        ttft, out_tokens = None, 0
                    batch.append(models.ModelGatewayTrace(
                        run_id=run_id, model_id=model_id, model_name=name, stream=True, status=status,
                        http_status=http, error_code=code, latency_ms=latency, ttft_ms=ttft,
                        input_tokens=int(rng.lognormvariate(math.log(5200 + step * 1800), 0.45)),
                        output_tokens=out_tokens, cache_read_tokens=int(rng.uniform(0, 4000)) if step else 0,
                        origin="synthetic", started_at=t,
                    ))
                    t += timedelta(milliseconds=latency + rng.randint(200, 2500))  # tool time between calls
                    if status != "ok":
                        break
            if len(batch) >= 2000:
                db.bulk_save_objects(batch); db.commit(); written += len(batch); batch = []
            minute += timedelta(minutes=1)
        if batch:
            db.bulk_save_objects(batch); db.commit(); written += len(batch)
        return written
    finally:
        db.close()


def _poisson(rng: random.Random, lam: float) -> int:
    if lam <= 0:
        return 0
    limit, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rng.random()
        if p <= limit:
            return k
        k += 1


def clear() -> int:
    db = SessionLocal()
    try:
        count = db.query(models.ModelGatewayTrace).filter(models.ModelGatewayTrace.origin == "synthetic").delete()
        db.commit()
        return count
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--peak-rpm", type=float, default=6.0, help="Agent runs per minute at the daily peak")
    parser.add_argument("--seed", type=int, default=None)
    parser.add_argument("--clear", action="store_true", help="remove synthetic rows and exit")
    args = parser.parse_args()
    if args.clear:
        print(f"Removed {clear()} synthetic gateway traces.")
    else:
        removed = clear()
        print(f"Removed {removed} old synthetic rows; wrote {seed(args.days, args.peak_rpm, args.seed)} new ones (origin=synthetic).")
