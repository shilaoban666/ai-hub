"""Model provider presets and live 1-token connectivity testing (T04)."""

from __future__ import annotations

import asyncio
import ipaddress
import socket
import time
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import httpx

from database import settings

PROVIDER_PRESETS: List[Dict[str, Any]] = [
    {
        "id": "deepseek",
        "label": "DeepSeek（Anthropic 兼容接口）",
        "provider": "DeepSeek",
        "api_protocol": "anthropic-messages",
        "api_proxy_url": "https://api.deepseek.com/anthropic",
        "models": ["deepseek-chat", "deepseek-reasoner", "deepseek-flash", "deepseek-v4-pro"],
        "hint": "推荐使用 DeepSeek Anthropic 兼容端点以支持智能体工作台；若使用本机代理 fake-ip，请在 .env 放行对应网段。",
    },
    {
        "id": "anthropic",
        "label": "Anthropic 官方",
        "provider": "Anthropic",
        "api_protocol": "anthropic-messages",
        "api_proxy_url": "https://api.anthropic.com",
        "models": ["claude-sonnet-4-20250514", "claude-3-7-sonnet-20250219", "claude-3-5-haiku-20241022"],
        "hint": "原生支持 Anthropic Messages 与提示词缓存（Prompt Caching）。",
    },
    {
        "id": "openai",
        "label": "OpenAI / 兼容中转",
        "provider": "OpenAI",
        "api_protocol": "openai-completions",
        "api_proxy_url": "https://api.openai.com/v1",
        "models": ["gpt-4o", "gpt-4o-mini", "o3-mini"],
        "hint": "适用于 OpenAI 及兼容 OpenAI Chat Completions 协议的服务。",
    },
    {
        "id": "vllm",
        "label": "本地 vLLM / Ollama",
        "provider": "vLLM",
        "api_protocol": "openai-completions",
        "api_proxy_url": "http://127.0.0.1:8001/v1",
        "models": ["qwen2.5-32b-instruct", "deepseek-r1-distill-qwen-32b", "llama-3.3-70b-instruct"],
        "hint": "本地私有化推理节点；若作为平台模型接入网关，建议配置反代 HTTPS 并在内网白名单放行。",
    },
]


def _allowed_networks() -> list:
    nets = []
    for item in (settings.model_gateway_allowed_upstream_networks or "").split(","):
        item = item.strip()
        if item:
            try:
                nets.append(ipaddress.ip_network(item, strict=False))
            except ValueError:
                pass
    return nets


def _resolve_and_check_host(url: str, *, enforce_gateway_ssrf: bool = True) -> tuple[bool, List[str], Optional[str], Optional[str]]:
    parsed = urlparse((url or "").strip())
    if not parsed.scheme or not parsed.hostname:
        return False, [], "MODEL_URL_INVALID", "API Base URL 格式无效，请填写完整的 http(s):// 地址"
    if enforce_gateway_ssrf and parsed.scheme != "https":
        return False, [], "MODEL_URL_NOT_HTTPS", "平台模型 API Base URL 必须是 HTTPS 地址"
    if parsed.username or parsed.password:
        return False, [], "MODEL_URL_USERINFO", "API Base URL 不允许包含用户名或密码"
    host = parsed.hostname.lower().rstrip(".")
    if enforce_gateway_ssrf and host == "localhost":
        return False, [], "UPSTREAM_ADDRESS_REJECTED", "平台模型不允许使用 localhost 地址"

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(parsed.hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror:
        return False, [], "UPSTREAM_DNS_FAILED", f"域名 {parsed.hostname} 解析失败，请检查拼写或网络代理"

    ips = sorted({info[4][0] for info in infos})
    if enforce_gateway_ssrf:
        allowed = _allowed_networks()
        for raw_ip in ips:
            try:
                ip = ipaddress.ip_address(raw_ip)
            except ValueError:
                continue
            if not ip.is_global and not any(ip in net for net in allowed):
                return (
                    False,
                    ips,
                    "UPSTREAM_ADDRESS_REJECTED",
                    f"域名 {parsed.hostname} 解析到非公网 IP {raw_ip}（可能是代理 fake-ip 模式），被网关 SSRF 防护拦下。"
                    "请在 .env 中配置 MODEL_GATEWAY_ALLOWED_UPSTREAM_NETWORKS（例如 198.18.0.0/15）后重启后端。",
                )
    return True, ips, None, None


def _build_probe_request(base_url: str, protocol: str, model_name: str, api_key: str) -> tuple[str, Dict[str, str], Dict[str, Any]]:
    base = base_url.strip().rstrip("/")
    proto = (protocol or "anthropic-messages").strip().lower()
    if proto == "anthropic-messages":
        if not base:
            base = "https://api.anthropic.com"
        endpoint = f"{base}/messages" if base.endswith("/v1") else f"{base}/v1/messages"
        host = (urlparse(base).hostname or "").lower().rstrip(".")
        headers = {
            "content-type": "application/json",
            "anthropic-version": "2023-06-01",
        }
        if host == "api.anthropic.com":
            headers["x-api-key"] = api_key
        else:
            headers["authorization"] = f"Bearer {api_key}"
        payload = {
            "model": model_name,
            "max_tokens": 1,
            "messages": [{"role": "user", "content": "hi"}],
        }
        return endpoint, headers, payload

    if not base:
        base = "https://api.openai.com/v1"
    endpoint = f"{base}/chat/completions" if base.endswith("/v1") else f"{base}/v1/chat/completions"
    headers = {
        "content-type": "application/json",
        "authorization": f"Bearer {api_key}",
    }
    payload = {
        "model": model_name,
        "max_tokens": 1,
        "messages": [{"role": "user", "content": "hi"}],
    }
    return endpoint, headers, payload


async def test_model_connection(
    *,
    name: str,
    api_proxy_url: str,
    api_protocol: str,
    api_key: str,
    enforce_gateway_ssrf: bool = True,
) -> Dict[str, Any]:
    """Send a minimal 1-token test request and return structured diagnostics."""
    model_name = (name or "").strip()
    if not model_name:
        return {
            "ok": False,
            "latency_ms": None,
            "resolved_ips": [],
            "http_status": None,
            "model_accepted": False,
            "error_code": "MODEL_NAME_REQUIRED",
            "message": "请先填写模型名称",
            "hint": "可直接从上方提供商预设中选择常用模型名称。",
        }

    base = (api_proxy_url or "").strip()
    if not base:
        base = (
            "https://api.anthropic.com"
            if (api_protocol or "").strip().lower() == "anthropic-messages"
            else "https://api.openai.com/v1"
        )

    if not (api_key or "").strip():
        return {
            "ok": False,
            "latency_ms": None,
            "resolved_ips": [],
            "http_status": None,
            "model_accepted": False,
            "error_code": "API_KEY_REQUIRED",
            "message": "缺少 API Key，无法测试连接",
            "hint": "请输入有效的 API Key 后再点击测试连接。",
        }

    loop = asyncio.get_running_loop()
    host_ok, ips, err_code, err_msg = await loop.run_in_executor(
        None, lambda: _resolve_and_check_host(base, enforce_gateway_ssrf=enforce_gateway_ssrf)
    )
    if not host_ok:
        return {
            "ok": False,
            "latency_ms": None,
            "resolved_ips": ips,
            "http_status": None,
            "model_accepted": False,
            "error_code": err_code,
            "message": err_msg,
            "hint": "请先修正地址或网关放行配置，再保存模型。",
        }

    endpoint, headers, payload = _build_probe_request(base, api_protocol, model_name, api_key.strip())
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=False) as client:
            resp = await client.post(endpoint, headers=headers, json=payload)
        latency_ms = int(round((time.perf_counter() - started) * 1000))
    except httpx.TimeoutException:
        return {
            "ok": False,
            "latency_ms": int(round((time.perf_counter() - started) * 1000)),
            "resolved_ips": ips,
            "http_status": 504,
            "model_accepted": False,
            "error_code": "UPSTREAM_TIMEOUT",
            "message": "连接上游模型服务超时（超过 12 秒）",
            "hint": "请检查网络连通性、代理设置或 API Base URL 是否可达。",
        }
    except httpx.HTTPError as exc:
        return {
            "ok": False,
            "latency_ms": int(round((time.perf_counter() - started) * 1000)),
            "resolved_ips": ips,
            "http_status": None,
            "model_accepted": False,
            "error_code": "UPSTREAM_CONNECTION_FAILED",
            "message": f"无法连接到模型服务：{type(exc).__name__}",
            "hint": "请确认 Base URL、TLS 证书与本机代理配置无误。",
        }

    if 200 <= resp.status_code < 300:
        return {
            "ok": True,
            "latency_ms": latency_ms,
            "resolved_ips": ips,
            "http_status": resp.status_code,
            "model_accepted": True,
            "error_code": None,
            "message": f"连接成功！延迟 {latency_ms} ms，模型「{model_name}」已被上游接受",
            "hint": "可以放心保存模型，并在「默认助手设置」中选用它。",
        }

    body_text = ""
    try:
        body_json = resp.json()
        err_obj = body_json.get("error") if isinstance(body_json, dict) else None
        if isinstance(err_obj, dict):
            body_text = str(err_obj.get("message") or err_obj.get("type") or body_json)
        else:
            body_text = str(body_json)
    except Exception:
        body_text = (resp.text or "")[:300]

    lower = body_text.lower()
    if resp.status_code in (401, 403):
        return {
            "ok": False,
            "latency_ms": latency_ms,
            "resolved_ips": ips,
            "http_status": resp.status_code,
            "model_accepted": False,
            "error_code": "UPSTREAM_AUTH_FAILED",
            "message": f"上游鉴权失败（HTTP {resp.status_code}）：API Key 无效或权限不足",
            "hint": f"请检查 API Key 是否复制完整或余额是否充足。上游返回：{body_text[:160]}",
        }
    if resp.status_code in (400, 404) and any(k in lower for k in ("model", "not found", "invalid", "exist", "unsupported")):
        return {
            "ok": False,
            "latency_ms": latency_ms,
            "resolved_ips": ips,
            "http_status": resp.status_code,
            "model_accepted": False,
            "error_code": "MODEL_NAME_REJECTED",
            "message": f"上游拒绝了模型名「{model_name}」（HTTP {resp.status_code}）",
            "hint": f"请核对提供商支持的模型标识或切换 API 协议。上游返回：{body_text[:180]}",
        }

    return {
        "ok": False,
        "latency_ms": latency_ms,
        "resolved_ips": ips,
        "http_status": resp.status_code,
        "model_accepted": False,
        "error_code": f"UPSTREAM_HTTP_{resp.status_code}",
        "message": f"上游返回异常（HTTP {resp.status_code}）",
        "hint": f"请核对 API Base URL 与协议是否匹配。上游返回：{body_text[:180]}",
    }
