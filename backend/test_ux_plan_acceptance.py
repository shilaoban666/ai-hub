"""Automated acceptance tests for the 2026-12 Product UX Review Plan (T01-T24)."""

from __future__ import annotations

import asyncio
import json
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import auth
import enterprise_routes
import exception_handlers
import infra_routes
import models
import ux_telemetry
from database import Base, get_db, settings
from lightweight_chat import apply_anthropic_prompt_cache, is_lightweight_query
from model_test_service import PROVIDER_PRESETS, test_model_connection as probe_model_connection
from startup_checks import run_preflight_checks


@pytest.fixture()
def env():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    ux_telemetry.ensure_ux_telemetry_schema(engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    with Session() as db:
        admin = models.User(
            username=settings.default_admin_username or "admin",
            password_hash=auth.hash_password(settings.default_admin_password or "admin123"),
            first_name="管理员",
            email="admin@localhost",
            is_active=True,
            is_staff=True,
            is_superuser=True,
            roles=["admin"],
            permissions=["*"],
        )
        member = models.User(
            username="alice",
            password_hash=auth.hash_password("AlicePass123!"),
            first_name="爱丽丝",
            email="alice@localhost",
            is_active=True,
            is_staff=False,
            is_superuser=False,
            roles=["member"],
            permissions=[],
        )
        db.add_all([admin, member])
        db.commit()
        admin_id = admin.id
        member_id = member.id

    app = FastAPI()
    app.add_exception_handler(HTTPException, exception_handlers.http_exception_handler)
    app.include_router(auth.router)
    app.include_router(infra_routes.router)
    app.include_router(enterprise_routes.router)
    app.include_router(ux_telemetry.router)

    def override_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    client = TestClient(app)

    admin_token = auth.create_access_token(
        models.User(id=admin_id, username="admin", is_superuser=True)
    )
    member_token = auth.create_access_token(
        models.User(id=member_id, username="alice", is_superuser=False)
    )
    return client, Session, admin_token, member_token


def test_t02_preflight_checks_return_all_7_structured_items(env):
    client, _Session, admin_token, _ = env
    res = client.get("/api/infra/preflight", headers={"Authorization": f"Bearer {admin_token}"})
    assert res.status_code == 200
    body = res.json()
    keys = {item["key"] for item in body["items"]}
    assert keys == {
        "encryption_key",
        "jwt_secret",
        "redis",
        "sandbox_os_match",
        "runtime_image",
        "upstream_models",
        "default_assistant",
    }
    for item in body["items"]:
        assert item["status"] in ("ok", "warn", "error")
        assert isinstance(item["fix_steps"], list)


def test_t03_setup_status_checklist_guides_admin(env):
    client, _Session, admin_token, member_token = env
    denied = client.get("/api/infra/setup-status", headers={"Authorization": f"Bearer {member_token}"})
    assert denied.status_code == 403

    res = client.get("/api/infra/setup-status", headers={"Authorization": f"Bearer {admin_token}"})
    assert res.status_code == 200
    data = res.json()
    assert data["total_required"] == 4
    assert data["all_required_done"] is False
    step_keys = [s["key"] for s in data["steps"]]
    assert step_keys == ["environment", "model", "assistant", "first_chat", "skills", "knowledge"]
    for step in data["steps"]:
        assert step["action_path"].startswith("/")


def test_t04_provider_presets_and_connection_test_diagnostics(env):
    client, _Session, admin_token, _ = env
    presets = client.get("/api/model-presets", headers={"Authorization": f"Bearer {admin_token}"})
    assert presets.status_code == 200
    ids = {item["id"] for item in presets.json()["items"]}
    assert {"deepseek", "anthropic", "openai", "vllm"}.issubset(ids)

    # Test fake-ip SSRF block detection before saving
    with patch("model_test_service.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("198.18.2.163", 443))]):
        with patch.object(settings, "model_gateway_allowed_upstream_networks", ""):
            result = asyncio.run(
                probe_model_connection(
                    name="deepseek-chat",
                    api_proxy_url="https://api.deepseek.com/anthropic",
                    api_protocol="anthropic-messages",
                    api_key="sk-test",
                    enforce_gateway_ssrf=True,
                )
            )
    assert result["ok"] is False
    assert result["error_code"] == "UPSTREAM_ADDRESS_REJECTED"
    assert "198.18.2.163" in result["resolved_ips"]

    # Test model-name rejection diagnostic
    fake_resp = AsyncMock()
    fake_resp.status_code = 400
    fake_resp.json = lambda: {"error": {"message": "Model Not Exist: deepseek-bad"}}
    fake_resp.text = "Model Not Exist"
    fake_client = AsyncMock()
    fake_client.__aenter__.return_value.post = AsyncMock(return_value=fake_resp)

    with patch("model_test_service.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("1.1.1.1", 443))]), \
         patch("model_test_service.httpx.AsyncClient", return_value=fake_client):
        result = asyncio.run(
            probe_model_connection(
                name="deepseek-bad",
                api_proxy_url="https://api.deepseek.com/anthropic",
                api_protocol="anthropic-messages",
                api_key="sk-test",
                enforce_gateway_ssrf=True,
            )
        )
    assert result["ok"] is False
    assert result["error_code"] == "MODEL_NAME_REJECTED"
    assert result["model_accepted"] is False


def test_t06_login_hints_and_mandatory_password_change(env):
    client, _Session, admin_token, _ = env
    # Local request with unchanged default password shows hint
    hint_before = client.get("/api/auth/login-hints")
    assert hint_before.status_code == 200
    assert hint_before.json()["show_default_admin_hint"] is True

    # External X-Forwarded-For hides hint
    hint_remote = client.get("/api/auth/login-hints", headers={"X-Forwarded-For": "203.0.113.10"})
    assert hint_remote.status_code == 200
    assert hint_remote.json()["show_default_admin_hint"] is False

    # Login reports must_change_password=True initially
    login_res = client.post(
        "/api/auth/login",
        json={"username": settings.default_admin_username or "admin", "password": settings.default_admin_password or "admin123"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["must_change_password"] is True

    # Changing password clears must_change_password and hides default login hint forever
    chg = client.post(
        "/api/auth/change-password",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"old_password": settings.default_admin_password or "admin123", "new_password": "StrongNewPassword!2026"},
    )
    assert chg.status_code == 200
    assert chg.json()["user"]["must_change_password"] is False

    hint_after = client.get("/api/auth/login-hints")
    assert hint_after.status_code == 200
    assert hint_after.json()["show_default_admin_hint"] is False


def test_t10_and_t13_agent_draft_discard_and_form_prerequisites(env):
    client, _Session, admin_token, _ = env
    headers = {"Authorization": f"Bearer {admin_token}"}

    prereq = client.get("/api/admin/form-prerequisites", headers=headers)
    assert prereq.status_code == 200
    assert "credential_key_ready" in prereq.json()
    assert "sandbox_ready" in prereq.json()

    # Save a draft and discard it cleanly
    draft = client.put(
        "/api/admin/agent-settings/draft",
        headers=headers,
        json={"runtime_type": "claude_code", "max_turns": 30, "daily_claim_amount": 100},
    )
    assert draft.status_code == 200
    discarded = client.delete("/api/admin/agent-settings/draft", headers=headers)
    assert discarded.status_code == 200
    assert discarded.json()["discarded"] >= 1


def test_t12_structured_error_catalog_enrichment(env):
    client, _Session, admin_token, _ = env
    # Attempting to discard non-existent draft yields structured error payload
    res = client.delete(
        "/api/admin/agent-settings/draft",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert res.status_code == 404
    body = res.json()
    assert "error_code" in body
    assert "message" in body
    assert "hint" in body
    assert "action" in body


def test_t16_lightweight_chat_heuristic_and_prompt_cache():
    assert is_lightweight_query("你好") is True
    assert is_lightweight_query("Hello!") is True
    assert is_lightweight_query("你是谁？") is True
    assert is_lightweight_query("帮我排查订单 ORD-2026-1001 为什么卡在海关") is False
    assert is_lightweight_query("运行 pytest 检查后端代码") is False
    assert is_lightweight_query("你好", has_attachments=True) is False
    assert is_lightweight_query("你好", has_skill_mention=True) is False

    body = {
        "model": "claude-sonnet-4",
        "system": "A" * 2000,
        "tools": [{"name": "a"}, {"name": "b"}],
        "messages": [{"role": "user", "content": "hi"}],
    }
    cached = apply_anthropic_prompt_cache(body)
    assert isinstance(cached["system"], list)
    assert cached["system"][0]["cache_control"] == {"type": "ephemeral"}
    assert cached["tools"][-1]["cache_control"] == {"type": "ephemeral"}


def test_t23_ux_telemetry_recording_and_aggregation(env):
    client, _Session, admin_token, member_token = env
    ev1 = client.post(
        "/api/telemetry/ux",
        headers={"Authorization": f"Bearer {member_token}"},
        json={"event_type": "first_chat", "page": "/workspace/chat", "duration_ms": 1240},
    )
    assert ev1.status_code == 200
    ev2 = client.post(
        "/api/telemetry/ux",
        headers={"Authorization": f"Bearer {member_token}"},
        json={"event_type": "page_error", "page": "/admin/models", "error_code": "CREDENTIAL_KEY_MISSING"},
    )
    assert ev2.status_code == 200

    # Regular users cannot read aggregate UX metrics
    assert client.get("/api/infra/ux-metrics", headers={"Authorization": f"Bearer {member_token}"}).status_code == 403

    metrics = client.get("/api/infra/ux-metrics?days=7", headers={"Authorization": f"Bearer {admin_token}"})
    assert metrics.status_code == 200
    payload = metrics.json()
    assert payload["first_chat"]["count"] == 1
    assert payload["first_chat"]["avg_ms"] == 1240
    assert payload["errors"]["total"] == 1
    assert payload["errors"]["by_code"][0]["code"] == "CREDENTIAL_KEY_MISSING"


def test_t16_short_instructions_keep_the_full_toolset():
    # Each of these was answered without tools, printing raw tool-call markup.
    for prompt in [
        "在工作区新建 hello.txt，写入 hi",
        "帮我算一下 37*89 并保存到 result.txt",
        "把刚才的回答整理成 Word",
        "今天北京天气怎么样",
        "写一个 Python 冒泡排序",
        "你好，帮我新建一个文件",
    ]:
        assert is_lightweight_query(prompt) is False, prompt
    for prompt in ["你好", "您好！", "谢谢", "你能做什么？", "hi"]:
        assert is_lightweight_query(prompt) is True, prompt


def test_t16_prompt_cache_never_exceeds_four_breakpoints():
    marked = {"type": "text", "text": "x", "cache_control": {"type": "ephemeral"}}
    body = {
        "system": [dict(marked), dict(marked, text="y" * 2000)],
        "tools": [{"name": "a"}, {"name": "b"}],
        "messages": [{"role": "user", "content": [dict(marked), dict(marked)]}],
    }
    apply_anthropic_prompt_cache(body)
    assert "cache_control" not in body["tools"][-1]

    roomy = {"system": "s" * 2000, "tools": [{"name": "a"}, {"name": "b"}], "messages": []}
    apply_anthropic_prompt_cache(roomy)
    assert roomy["tools"][-1]["cache_control"] == {"type": "ephemeral"}
    assert roomy["system"][0]["cache_control"] == {"type": "ephemeral"}


def test_t03_first_chat_step_counts_succeeded_runs(env):
    client, Session, admin_token, _ = env
    with Session() as db:
        db.add(models.AgentRun(id="r" * 32, agent_id=1, session_id=1, user_id=1, status="succeeded"))
        db.commit()
    res = client.get("/api/infra/setup-status", headers={"Authorization": f"Bearer {admin_token}"})
    step = next(s for s in res.json()["steps"] if s["key"] == "first_chat")
    assert step["done"] is True


def test_t04_connection_test_rejects_internal_addresses_when_enforced():
    from model_test_service import _resolve_and_check_host

    ok, _ips, code, _msg = _resolve_and_check_host("https://127.0.0.1:15174", enforce_gateway_ssrf=True)
    assert ok is False and code == "UPSTREAM_ADDRESS_REJECTED"
    ok, _ips, code, _msg = _resolve_and_check_host("http://10.0.0.5/v1", enforce_gateway_ssrf=True)
    assert ok is False and code == "MODEL_URL_NOT_HTTPS"
