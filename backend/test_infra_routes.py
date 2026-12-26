"""AI Infra control plane: auth, metric math, gateway policy and gateway telemetry.

Runs on an in-memory SQLite database; nothing touches the configured MySQL.
"""

import asyncio
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import gateway_telemetry
import infra_routes
import model_gateway
import models
from auth import CurrentUser, get_current_active_user
from credit_billing import CreditBillingError
from database import get_db

TABLES = [
    models.User.__table__, models.Agent.__table__, models.AIModel.__table__, models.AgentRun.__table__,
    models.RuntimeInstance.__table__, models.ModelGatewayTrace.__table__, models.InfraModelPolicy.__table__,
]


@pytest.fixture()
def env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    models.Base.metadata.create_all(engine, tables=TABLES)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    monkeypatch.setattr(gateway_telemetry, "SessionLocal", Session)
    monkeypatch.setattr(infra_routes.settings, "redis_host", "")
    monkeypatch.setattr(gateway_telemetry.settings, "redis_host", "")
    gateway_telemetry.invalidate_policy_cache()
    gateway_telemetry._local_windows.clear()

    user = {"value": CurrentUser(user_id=1, is_superuser=True)}
    app = FastAPI()
    app.include_router(infra_routes.router)

    def _db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_active_user] = lambda: user["value"]
    db = Session()
    db.add(models.AIModel(id=1, user_id=1, scope="system", name="claude-sonnet", provider="anthropic",
                          api_protocol="anthropic-messages", api_proxy_url="https://api.anthropic.com"))
    db.add(models.AIModel(id=2, user_id=1, scope="system", name="qwen-local", provider="vllm",
                          api_protocol="openai-completions", api_proxy_url="http://127.0.0.1:8000/v1"))
    db.commit()
    yield {"client": TestClient(app), "Session": Session, "db": db, "user": user}
    db.close()
    # The policy cache and RPM windows are module-level: leaving this test's
    # paused / rate-limited model in them would leak into other test modules.
    gateway_telemetry.invalidate_policy_cache()
    gateway_telemetry._local_windows.clear()


def _now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _trace(**kw):
    base = dict(model_id=1, model_name="claude-sonnet", stream=True, status="ok", http_status=200,
                latency_ms=1000, ttft_ms=200, input_tokens=100, output_tokens=80, origin="live",
                started_at=_now() - timedelta(minutes=5))
    base.update(kw)
    return models.ModelGatewayTrace(**base)


READABLE_BY_EVERYONE = {
    ("GET", "/api/infra/overview"), ("GET", "/api/infra/models"), ("GET", "/api/infra/traces"),
    ("GET", "/api/infra/runs/{run_id}"), ("GET", "/api/infra/health"), ("GET", "/api/infra/guardrails"),
}


def _as_member(env, user_id=2):
    env["user"]["value"] = CurrentUser(user_id=user_id, is_superuser=False)


def test_members_can_only_use_the_read_only_routes(env):
    """A route added later is admin-only until someone lists it above on purpose."""
    _as_member(env)
    seen = set()
    for route in infra_routes.router.routes:
        for method in route.methods - {"HEAD"}:
            seen.add((method, route.path))
            path = route.path.replace("{run_id}", "missing").replace("{model_id}", "1")
            body = {"enabled": False} if method == "PUT" else None
            status = env["client"].request(method, path, json=body).status_code
            expected = {200, 404} if (method, route.path) in READABLE_BY_EVERYONE else {403}
            assert status in expected, (method, route.path, status)
    assert READABLE_BY_EVERYONE <= seen
    assert env["db"].query(models.InfraModelPolicy).count() == 0


def test_anonymous_visitors_see_nothing(env):
    from fastapi import HTTPException

    def reject():
        raise HTTPException(status_code=401)

    env["client"].app.dependency_overrides[get_current_active_user] = reject
    for _, path in READABLE_BY_EVERYONE:
        assert env["client"].get(path.replace("{run_id}", "x")).status_code == 401


def test_members_see_their_own_calls_and_demo_traffic_only(env):
    db = env["db"]
    for run_id, user_id in (("mine", 2), ("theirs", 7)):
        db.add(models.AgentRun(id=run_id, agent_id=3, session_id=1, user_id=user_id, status="failed",
                               started_at=_now() - timedelta(minutes=9), error_message=f"secret of {user_id}"))
        db.add(_trace(run_id=run_id))
    db.add(_trace(run_id=None))
    db.add(_trace(run_id="orphan"))
    db.add(_trace(run_id="syn1", origin="synthetic"))
    db.commit()

    _as_member(env)
    client = env["client"]
    listing = client.get("/api/infra/traces").json()
    assert {i["run_id"] for i in listing["items"]} == {"mine", "syn1"} and listing["total"] == 2
    assert client.get("/api/infra/traces", params={"run_id": "theirs"}).json()["total"] == 0
    assert client.get("/api/infra/traces", params={"slow_only": True}).json()["total"] == 2
    assert client.get("/api/infra/runs/mine").json()["run"]["error_message"] == "secret of 2"
    assert client.get("/api/infra/runs/syn1").status_code == 200
    theirs, missing = client.get("/api/infra/runs/theirs"), client.get("/api/infra/runs/nope")
    assert theirs.status_code == missing.status_code == client.get("/api/infra/runs/orphan").status_code == 404
    assert theirs.json() == missing.json()
    # Platform totals are shared: they carry no names.
    assert client.get("/api/infra/overview").json()["summary"]["requests"] == 5

    env["user"]["value"] = CurrentUser(user_id=1, is_superuser=True)
    assert client.get("/api/infra/traces").json()["total"] == 5


def test_members_do_not_see_other_peoples_models_or_upstream_details(env):
    db = env["db"]
    db.add(models.AIModel(id=3, user_id=7, scope="user", name="alice-private", provider="x",
                          api_protocol="anthropic-messages", api_proxy_url="https://alice.example.com"))
    db.add(models.AIModel(id=4, user_id=2, scope="user", name="my-own", provider="x",
                          api_protocol="anthropic-messages", api_proxy_url="https://mine.example.com"))
    db.add(models.InfraModelPolicy(model_id=1, enabled=True, rpm_limit=30, note="供应商合同 A-17"))
    db.add_all([_trace(model_id=3, model_name="alice-private"), _trace()])
    db.commit()

    _as_member(env)
    client = env["client"]
    listing = client.get("/api/infra/models")
    assert {m["name"] for m in listing.json()["items"]} == {"claude-sonnet", "qwen-local", "my-own"}
    first = next(m for m in listing.json()["items"] if m["id"] == 1)
    assert first["policy"]["rpm_limit"] == 30
    for text in ("example.com", "api.anthropic.com", "127.0.0.1", "A-17"):
        assert text not in listing.text
    assert "alice-private" not in client.get("/api/infra/overview").text


def test_members_get_no_deployment_details(env, monkeypatch):
    monkeypatch.setattr(infra_routes.settings, "redis_host", "10.1.2.3")
    monkeypatch.setattr(infra_routes.settings, "jwt_secret_key", "change-this-to-a-strong-random-secret")
    monkeypatch.setattr(infra_routes.settings, "mcp_allowed_hosts", "erp.corp.internal")
    monkeypatch.setattr(infra_routes.settings, "cors_origins", "https://portal.corp.internal")
    client = env["client"]
    admin = client.get("/api/infra/guardrails").json()

    _as_member(env)
    health, guard = client.get("/api/infra/health"), client.get("/api/infra/guardrails")
    assert health.json()["preflight"] is None and guard.json()["score"] is None
    assert all(set(a) == {"level", "title", "detail"} and a["detail"] is None for a in health.json()["alerts"])
    for text in ("10.1.2.3", "corp.internal", "REDIS_HOST", "仍为", "默认值"):
        assert text not in health.text + guard.text
    items = [i for g in guard.json()["groups"] for i in g["items"]]
    assert all(set(i) == {"key", "name", "detail"} for i in items)
    # Every check has a public description, so none silently disappears.
    assert {i["key"] for i in items} == {i["key"] for g in admin["groups"] for i in g["items"]}


def test_overview_percentiles_and_previous_window(env):
    db = env["db"]
    for latency in range(100, 1100, 100):  # 10 ok calls: 100..1000 ms
        db.add(_trace(latency_ms=latency, ttft_ms=latency // 4))
    db.add(_trace(status="error", error_code="UPSTREAM_TIMEOUT", latency_ms=60000, ttft_ms=None, output_tokens=0))
    db.add(_trace(status="cancelled", latency_ms=50))
    db.add(_trace(started_at=_now() - timedelta(hours=30)))  # previous 24h window
    db.add(_trace(origin="synthetic", latency_ms=5))
    db.commit()

    body = env["client"].get("/api/infra/overview", params={"window": "24h", "include_synthetic": False}).json()
    s = body["summary"]
    assert s["requests"] == 12 and s["ok"] == 10 and s["errors"] == 1 and s["cancelled"] == 1
    assert s["success_rate"] == round(10 / 11, 4)  # cancelled calls are not judged
    assert s["latency_p50_ms"] == 500 and s["latency_p95_ms"] == 1000
    assert s["ttft_p95_ms"] == 250
    assert body["previous"]["requests"] == 1
    assert len(body["series"]) == 24 and sum(b["requests"] for b in body["series"]) == 12
    assert body["errors"][0]["code"] == "UPSTREAM_TIMEOUT"
    assert body["models"][0]["name"] == "claude-sonnet"
    assert body["has_synthetic"] is False

    with_syn = env["client"].get("/api/infra/overview", params={"window": "24h"}).json()
    assert with_syn["summary"]["requests"] == 13 and with_syn["has_synthetic"] is True


def test_decode_throughput_excludes_ttft(env):
    env["db"].add(_trace(latency_ms=2200, ttft_ms=200, output_tokens=100))  # 100 tokens over 2s
    env["db"].commit()
    s = env["client"].get("/api/infra/overview").json()["summary"]
    assert s["decode_tps"] == 50.0


def test_policy_is_persisted_and_enforced(env):
    client = env["client"]
    models_body = client.get("/api/infra/models").json()["items"]
    assert models_body[0]["via_gateway"] is True and models_body[0]["policy"]["customized"] is False

    resp = client.put("/api/infra/models/1/policy", json={"enabled": False, "rpm_limit": 0, "note": "maintenance"})
    assert resp.status_code == 200 and resp.json()["enabled"] is False
    with pytest.raises(CreditBillingError) as paused:
        asyncio.run(gateway_telemetry.enforce_policy({"model_id": 1}))
    assert paused.value.code == "MODEL_PAUSED"

    client.put("/api/infra/models/1/policy", json={"enabled": True, "rpm_limit": 2})
    asyncio.run(gateway_telemetry.enforce_policy({"model_id": 1}))
    asyncio.run(gateway_telemetry.enforce_policy({"model_id": 1}))
    with pytest.raises(CreditBillingError) as limited:
        asyncio.run(gateway_telemetry.enforce_policy({"model_id": 1}))
    assert limited.value.code == "MODEL_RATE_LIMITED"
    assert model_gateway._error_status(limited.value) == 429
    assert client.put("/api/infra/models/999/policy", json={"enabled": True}).status_code == 404


def test_traces_and_run_waterfall(env):
    db = env["db"]
    started = _now() - timedelta(minutes=10)
    db.add(models.User(id=7, username="alice", password_hash="x", first_name="Alice"))
    db.add(models.Agent(id=3, user_id=7, name="订单排查助手"))
    db.add(models.AgentRun(id="run1", agent_id=3, session_id=1, user_id=7, status="succeeded",
                           started_at=started, duration_ms=9000, input_tokens=300, output_tokens=200))
    db.add(_trace(run_id="run1", started_at=started + timedelta(seconds=1), latency_ms=3000))
    db.add(_trace(run_id="run1", started_at=started + timedelta(seconds=5), latency_ms=2500))
    db.add(_trace(run_id="other", status="error", error_code="OVERLOADED_ERROR"))
    db.commit()

    listing = env["client"].get("/api/infra/traces", params={"status": "ok"}).json()
    assert listing["total"] == 2 and listing["items"][0]["agent_name"] == "订单排查助手"
    assert listing["items"][0]["user_name"] == "Alice"

    detail = env["client"].get("/api/infra/runs/run1").json()
    assert [c["offset_ms"] for c in detail["calls"]] == [1000, 5000]
    assert detail["run"]["duration_ms"] == 9000 and detail["summary"]["requests"] == 2
    assert env["client"].get("/api/infra/runs/missing").status_code == 404


def test_health_and_guardrails_report_real_config(env, monkeypatch):
    monkeypatch.setattr(infra_routes.settings, "agent_credential_encryption_key", "")
    health = env["client"].get("/api/infra/health").json()
    keys = {c["key"]: c for c in health["components"]}
    assert keys["database"]["status"] == "ok"
    assert keys["redis"]["status"] == "down"
    assert keys["gateway"]["status"] == "idle"
    assert any(a["title"] == "Redis 不可用" for a in health["alerts"])

    guard = env["client"].get("/api/infra/guardrails").json()
    items = {i["key"]: i for g in guard["groups"] for i in g["items"]}
    assert items["credential_key"]["status"] == "critical"
    assert guard["score"]["total"] == len(items)


def test_seed_writes_only_synthetic_rows(env, monkeypatch):
    import seed_infra_traffic

    monkeypatch.setattr(seed_infra_traffic, "SessionLocal", env["Session"])
    monkeypatch.setattr(seed_infra_traffic, "engine", env["Session"].kw["bind"])
    written = seed_infra_traffic.seed(days=1, peak_rpm=4, seed_value=7)
    assert written > 0
    db = env["Session"]()
    origins = {o for (o,) in db.query(models.ModelGatewayTrace.origin).distinct()}
    assert origins == {"synthetic"}
    assert seed_infra_traffic.clear() == written
    db.close()


def test_gateway_stream_records_ttft_tokens_and_outcome(env, monkeypatch):
    context = {"model_id": 1, "model_name": "claude-sonnet", "run_id": "run9", "api_protocol": "anthropic-messages",
               "api_base_url": "https://api.anthropic.com", "api_key": "sk-test", "billing_mode": "reserved"}
    finished = []
    monkeypatch.setattr(model_gateway, "begin_gateway_request", lambda token, body: dict(context))
    monkeypatch.setattr(model_gateway, "finish_gateway_request", lambda ctx, usage, raw: finished.append(usage))
    monkeypatch.setattr(model_gateway, "abort_gateway_request", lambda *a, **k: None)
    monkeypatch.setattr(model_gateway, "_bounded_body", lambda body, ctx: json.dumps(body).encode())

    async def no_dns(url):
        return None

    monkeypatch.setattr(model_gateway, "_validate_resolved_addresses", no_dns)
    events = [
        {"type": "message_start", "message": {"id": "msg_1", "usage": {"input_tokens": 42, "output_tokens": 1}}},
        {"type": "content_block_delta", "delta": {"text": "hi"}},
        {"type": "message_delta", "usage": {"output_tokens": 17}},
        {"type": "message_stop"},
    ]
    sse = "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events).encode()

    def handler(request):
        return httpx.Response(200, headers={"content-type": "text/event-stream", "request-id": "req_1"}, content=sse)

    monkeypatch.setattr(model_gateway.httpx, "AsyncHTTPTransport", lambda **kw: httpx.MockTransport(handler))
    app = FastAPI()
    app.include_router(model_gateway.router)
    with TestClient(app) as client:
        resp = client.post("/api/model-gateway/v1/messages", headers={"x-api-key": "ahr_test"},
                           json={"model": "x", "stream": True, "messages": []})
        assert resp.status_code == 200 and b"message_stop" in resp.content

        gateway_telemetry.invalidate_policy_cache()
        db = env["Session"]()
        db.add(models.InfraModelPolicy(model_id=1, enabled=False))
        db.commit()
        db.close()
        paused = client.post("/api/model-gateway/v1/messages", headers={"x-api-key": "ahr_test"},
                             json={"model": "x", "stream": True, "messages": []})
        assert paused.status_code == 503

    db = env["Session"]()
    rows = db.query(models.ModelGatewayTrace).order_by(models.ModelGatewayTrace.id).all()
    ok, rejected = rows
    assert ok.status == "ok" and ok.stream and ok.run_id == "run9" and ok.model_id == 1
    assert ok.input_tokens == 42 and ok.output_tokens == 17 and ok.ttft_ms is not None
    assert ok.provider_request_id == "msg_1"
    assert rejected.status == "rejected" and rejected.error_code == "MODEL_PAUSED" and rejected.http_status == 503
    db.close()
