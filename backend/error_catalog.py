"""Unified structured error catalog (T12).

Maps technical error codes / messages into consistent human-readable Chinese
explanations answering: what happened, why, and what to do next.
"""

from __future__ import annotations

from typing import Any, Dict, Optional

ERROR_CATALOG: Dict[str, Dict[str, Any]] = {
    "CREDENTIAL_KEY_MISSING": {
        "message": "凭证加密密钥未配置，暂时无法保存 API Key",
        "hint": "请在项目根目录 .env 中设置 32 字节的 AGENT_CREDENTIAL_ENCRYPTION_KEY 后重启后端。",
        "action": {"label": "查看启动自检", "path": "/admin/infra/health"},
    },
    "REDIS_UNAVAILABLE": {
        "message": "流式对话缓存（Redis）暂不可用",
        "hint": "请确认本机 Redis 已启动，并在 .env 中配置 REDIS_HOST 与 REDIS_PORT。",
        "action": {"label": "查看组件健康", "path": "/admin/infra/health"},
    },
    "UPSTREAM_ADDRESS_REJECTED": {
        "message": "模型服务地址被网关安全策略拦截",
        "hint": "该域名解析到了内网或代理 fake-ip 地址。若使用本地代理，请在 .env 的 MODEL_GATEWAY_ALLOWED_UPSTREAM_NETWORKS 中放行对应网段（如 198.18.0.0/15）。",
        "action": {"label": "前往模型管理", "path": "/admin/models"},
    },
    "UPSTREAM_DNS_FAILED": {
        "message": "模型服务域名无法解析",
        "hint": "请检查模型 API Base URL 是否拼写正确，或排查本机 DNS / 网络代理设置。",
        "action": {"label": "检查模型配置", "path": "/admin/models"},
    },
    "MODEL_NAME_REJECTED": {
        "message": "上游服务拒绝了该模型名称",
        "hint": "请检查模型名称是否与提供商当前支持的标识一致（例如 DeepSeek 支持 deepseek-chat / deepseek-reasoner / deepseek-flash），并先点击「测试连接」验证。",
        "action": {"label": "修改模型配置", "path": "/admin/models"},
    },
    "DEFAULT_ASSISTANT_NOT_PUBLISHED": {
        "message": "默认助手尚未完成初始化发布",
        "hint": "管理员需先连接平台模型，并在「默认助手设置」选择默认模型后点击发布。",
        "action": {"label": "前往开始使用清单", "path": "/admin/setup"},
    },
    "AGENT_SETTINGS_NOT_PUBLISHED": {
        "message": "全局智能体运行设置尚未发布",
        "hint": "请管理员先前往「智能体设置」确认运行参数并点击发布。",
        "action": {"label": "前往智能体设置", "path": "/admin/assistant-settings"},
    },
    "SANDBOX_UNAVAILABLE": {
        "message": "智能体沙箱环境不可用",
        "hint": "Windows 建议使用 container 沙箱并确保 Docker Desktop 正在运行且已构建 aihub/claude-runtime:latest 镜像。",
        "action": {"label": "查看启动自检", "path": "/admin/infra/health"},
    },
    "MODEL_INCOMPATIBLE": {
        "message": "所选模型协议与当前运行环境不兼容",
        "hint": "Claude Agent 运行环境需要 Anthropic Messages 协议的模型，请切换模型协议或选择兼容模型。",
        "action": {"label": "前往模型管理", "path": "/admin/models"},
    },
    "MODEL_PAUSED": {
        "message": "该模型已被管理员暂停接收流量",
        "hint": "请联系管理员或在「AI Infra → 模型网关」恢复该模型的流量策略。",
        "action": {"label": "前往模型网关", "path": "/admin/infra/gateway"},
    },
    "MODEL_RATE_LIMITED": {
        "message": "模型请求频率达到上限，请稍后再试",
        "hint": "可在「AI Infra → 模型网关」查看或调高该模型的每分钟请求上限（RPM）。",
        "action": {"label": "调整限流策略", "path": "/admin/infra/gateway"},
    },
    "INTERNAL_ERROR": {
        "message": "服务处理请求时遇到意外错误",
        "hint": "请稍后重试；若反复出现，可在「AI Infra → 健康与安全」查看启动自检与组件状态。",
        "action": {"label": "查看健康与安全", "path": "/admin/infra/health"},
    },
}


def infer_error_enrichment(status_code: int, message: str, explicit_code: Optional[str] = None) -> Dict[str, Any]:
    """Return structured {error_code, message, hint, action} for a response."""
    code = (explicit_code or "").strip().upper()
    msg = (message or "").strip()

    if not code:
        if "AGENT_CREDENTIAL_ENCRYPTION_KEY" in msg or "加密密钥" in msg:
            code = "CREDENTIAL_KEY_MISSING"
        elif "REDIS_HOST" in msg or "Redis" in msg or "redis" in msg:
            code = "REDIS_UNAVAILABLE"
        elif "非公网 IP" in msg or "UPSTREAM_ADDRESS_REJECTED" in msg or "fake-ip" in msg:
            code = "UPSTREAM_ADDRESS_REJECTED"
        elif "域名解析失败" in msg or "DNS" in msg:
            code = "UPSTREAM_DNS_FAILED"
        elif "默认助手" in msg and ("尚未发布" in msg or "未配置" in msg or "不可用" in msg):
            code = "DEFAULT_ASSISTANT_NOT_PUBLISHED"
        elif "智能体设置" in msg and ("尚未发布" in msg or "未发布" in msg):
            code = "AGENT_SETTINGS_NOT_PUBLISHED"
        elif "沙箱" in msg or "docker" in msg.lower() or "claude-runtime" in msg:
            code = "SANDBOX_UNAVAILABLE"
        elif "不兼容" in msg:
            code = "MODEL_INCOMPATIBLE"
        elif status_code >= 500:
            code = "INTERNAL_ERROR"
        else:
            code = f"HTTP_{status_code}"

    entry = ERROR_CATALOG.get(code)
    if entry:
        return {
            "error_code": code,
            "message": msg or entry["message"],
            "hint": entry["hint"],
            "action": entry["action"],
        }
    return {
        "error_code": code,
        "message": msg or f"请求失败（HTTP {status_code}）",
        "hint": None,
        "action": None,
    }
