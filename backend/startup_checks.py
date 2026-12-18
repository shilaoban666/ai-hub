"""Startup & live preflight self-checks (T02).

Checks the 7 configuration & environment prerequisites that previously required
reading backend logs to diagnose, returning human-readable Chinese summaries,
fix steps, and direct UI links.
"""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import shutil
import socket
import subprocess
import sys
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from sqlalchemy.orm import Session

import models
from database import settings

logger = logging.getLogger("aihub.preflight")

_DEFAULT_JWT_SECRETS = {
    "",
    "aihub-core-local-dev-secret-change-in-prod",
    "change-this-to-a-strong-random-secret",
    "aihub-docker-change-me-please",
    "aihub-local-dev-secret-key-2026",
}


def _sandbox_mode() -> str:
    return (settings.claude_code_sandbox_type or settings.agent_sandbox_type or "directory").strip().lower()


def _allowed_upstream_networks() -> list:
    networks = []
    for item in (settings.model_gateway_allowed_upstream_networks or "").split(","):
        item = item.strip()
        if item:
            try:
                networks.append(ipaddress.ip_network(item, strict=False))
            except ValueError:
                pass
    return networks


def _check_docker_image(image: str) -> tuple[bool, str]:
    docker = shutil.which("docker")
    if not docker:
        return False, "未在 PATH 中找到 docker 命令"
    try:
        proc = subprocess.run(
            [docker, "image", "inspect", image, "--format", "{{.Id}}"],
            capture_output=True,
            text=True,
            timeout=3,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return True, f"镜像 {image} 已就绪"
        return False, f"未找到容器镜像 {image}"
    except subprocess.TimeoutExpired:
        return False, "检查 Docker 镜像超时，请确认 Docker Desktop 正在运行"
    except Exception as exc:
        return False, f"无法调用 Docker：{type(exc).__name__}"


def _probe_upstream_host(url: str) -> tuple[bool, List[str], Optional[str]]:
    parsed = urlparse((url or "").strip())
    if not parsed.hostname:
        return False, [], "模型地址缺少域名"
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(parsed.hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror:
        return False, [], f"域名 {parsed.hostname} 无法解析，请检查 DNS 或网络代理"
    ips = sorted({info[4][0] for info in infos})
    allowed = _allowed_upstream_networks()
    blocked_ips = []
    for raw_ip in ips:
        try:
            ip = ipaddress.ip_address(raw_ip)
        except ValueError:
            continue
        if not ip.is_global and not any(ip in net for net in allowed):
            blocked_ips.append(raw_ip)
    if blocked_ips:
        return (
            False,
            ips,
            f"域名 {parsed.hostname} 解析到非公网 IP {', '.join(blocked_ips)}（常见于代理 fake-ip 模式），已被网关 SSRF 防护拦截",
        )
    return True, ips, None


def _item(
    key: str,
    name: str,
    status: str,
    summary: str,
    detail: str,
    fix_steps: List[str],
    action_path: Optional[str] = None,
    action_label: Optional[str] = None,
    blocking: bool = False,
) -> Dict[str, Any]:
    return {
        "key": key,
        "name": name,
        "status": status,  # ok | warn | error
        "summary": summary,
        "detail": detail,
        "fix_steps": fix_steps,
        "action_path": action_path,
        "action_label": action_label,
        "blocking": blocking,
    }


async def run_preflight_checks(db: Session, *, check_docker: bool = True, check_dns: bool = True) -> Dict[str, Any]:
    """Run all 7 startup & deployment self-checks."""
    items: List[Dict[str, Any]] = []

    # 1. Credential encryption key
    has_enc_key = bool((settings.agent_credential_encryption_key or "").strip())
    items.append(
        _item(
            "encryption_key",
            "凭证加密密钥",
            "ok" if has_enc_key else "error",
            f"已配置（{settings.agent_credential_key_version}）" if has_enc_key else "未配置，无法安全保存模型 API Key 与连接器请求头",
            "用于以 AES-GCM 加密存储平台模型 Key 和 MCP 请求头。"
            if has_enc_key
            else "未设置 AGENT_CREDENTIAL_ENCRYPTION_KEY 时，新增平台模型会返回 503。",
            []
            if has_enc_key
            else [
                "执行 python -c \"import secrets, base64; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())\" 生成 32 字节密钥",
                "将生成的密钥写入项目根目录 .env 的 AGENT_CREDENTIAL_ENCRYPTION_KEY",
                "重启后端服务（若已启动 dev_supervisor 会自动重载）",
            ],
            action_path="/admin/infra/health",
            action_label="查看安全基线",
            blocking=not has_enc_key,
        )
    )

    # 2. JWT secret default check
    jwt_custom = (settings.jwt_secret_key or "").strip() not in _DEFAULT_JWT_SECRETS
    items.append(
        _item(
            "jwt_secret",
            "JWT 登录签名密钥",
            "ok" if jwt_custom else "warn",
            "已自定义" if jwt_custom else "仍使用默认开发密钥",
            "本地开发可先体验，对外开放或正式部署前必须替换为强随机串。"
            if not jwt_custom
            else "登录令牌使用独立随机密钥签发。",
            []
            if jwt_custom
            else [
                "在 .env 中将 JWT_SECRET_KEY 修改为 32 位以上随机字符串",
                "重启后端使新密钥生效（旧登录态会自动刷新或需重新登录）",
            ],
            action_path="/admin/infra/health",
            action_label="查看安全基线",
            blocking=False,
        )
    )

    # 3. Redis availability
    redis_host = (settings.redis_host or "").strip()
    if not redis_host:
        items.append(
            _item(
                "redis",
                "流式对话缓存 (Redis)",
                "error",
                "未配置 REDIS_HOST，工作台无法发起流式对话",
                "Web 工作台的 SSE 流式输出与断线续传依赖 Redis 5+。",
                [
                    "启动本机 Redis 服务，或使用根目录 docker compose up -d redis 启动容器",
                    "在 .env 中配置 REDIS_HOST=127.0.0.1 与 REDIS_PORT=6379",
                    "重启后端服务后刷新本页",
                ],
                action_path="/admin/infra/health",
                action_label="查看组件状态",
                blocking=True,
            )
        )
    else:
        try:
            from agent_stream_redis import get_store

            await asyncio.wait_for(get_store().client.ping(), timeout=2)
            items.append(
                _item(
                    "redis",
                    "流式对话缓存 (Redis)",
                    "ok",
                    f"连接正常（{redis_host}:{settings.redis_port}）",
                    "流式对话与断线恢复可用。",
                    [],
                    blocking=False,
                )
            )
        except Exception as exc:
            items.append(
                _item(
                    "redis",
                    "流式对话缓存 (Redis)",
                    "error",
                    f"无法连接到 {redis_host}:{settings.redis_port}（{type(exc).__name__}）",
                    "Redis 不可达会导致工作台发送消息返回 503。",
                    [
                        "确认 Redis 服务已启动且端口未被防火墙拦截",
                        "检查 .env 中的 REDIS_HOST、REDIS_PORT、REDIS_PASSWORD 是否正确",
                        "也可直接使用 docker compose up -d 一键拉起含 Redis 的完整环境",
                    ],
                    action_path="/admin/infra/health",
                    action_label="重试检查",
                    blocking=True,
                )
            )

    # 4. Sandbox mode vs OS compatibility
    mode = _sandbox_mode()
    is_windows = sys.platform.startswith("win")
    if is_windows and mode == "native":
        items.append(
            _item(
                "sandbox_os_match",
                "执行沙箱与操作系统匹配",
                "error",
                "Windows 不支持 native 沙箱模式",
                "native 模式依赖 Linux 系统用户隔离，在 Windows 上启动 Agent 会直接失败。",
                [
                    "在 .env 中设置 CLAUDE_CODE_SANDBOX_TYPE=container（推荐，配合 Docker Desktop）",
                    "或在纯本机无 Docker 调试时临时使用 directory 模式（不支持多用户工作区隔离）",
                    "重启后端服务",
                ],
                action_path="/admin/global-settings",
                action_label="查看运行环境",
                blocking=True,
            )
        )
    elif mode == "directory":
        items.append(
            _item(
                "sandbox_os_match",
                "执行沙箱与操作系统匹配",
                "warn",
                "当前为 directory 目录模式（不支持多用户工作区隔离）",
                "仅适合单人本地调试；启用完整工作区和文件安全隔离请改用 container 模式。",
                [
                    "安装并启动 Docker Desktop",
                    "在 .env 中设置 CLAUDE_CODE_SANDBOX_TYPE=container",
                ],
                action_path="/admin/global-settings",
                action_label="查看运行环境",
                blocking=False,
            )
        )
    else:
        items.append(
            _item(
                "sandbox_os_match",
                "执行沙箱与操作系统匹配",
                "ok",
                f"沙箱模式 {mode} 与当前系统（{sys.platform}）兼容",
                "每个智能体会话运行在独立的隔离环境中。",
                [],
                blocking=False,
            )
        )

    # 5. Runtime image existence (when container mode)
    if mode == "container":
        image = settings.claude_code_container_image or "aihub/claude-runtime:latest"
        if check_docker:
            img_ok, img_msg = await asyncio.get_running_loop().run_in_executor(
                None, lambda: _check_docker_image(image)
            )
        else:
            img_ok, img_msg = True, f"已跳过镜像探测（{image}）"
        items.append(
            _item(
                "runtime_image",
                "智能体运行时镜像",
                "ok" if img_ok else "error",
                img_msg,
                "容器沙箱启动智能体需要本地存在运行时镜像。" if not img_ok else "容器运行时镜像可用。",
                []
                if img_ok
                else [
                    "确认 Docker Desktop 已启动",
                    f"在项目根目录执行：docker build -t {image} backend/runtime_images/claude",
                    "或执行：docker compose --profile runtime build claude-runtime",
                ],
                action_path="/admin/infra/health",
                action_label="查看健康状态",
                blocking=not img_ok,
            )
        )
    else:
        items.append(
            _item(
                "runtime_image",
                "智能体运行时镜像",
                "ok",
                f"当前使用 {mode} 模式，无需容器镜像",
                "切换到 container 模式时会自动校验运行时镜像。",
                [],
                blocking=False,
            )
        )

    # 6. Platform model upstream DNS & SSRF allowlist
    platform_models = (
        db.query(models.AIModel)
        .filter(
            models.AIModel.is_deleted == False,  # noqa: E712
            models.AIModel.scope == "platform",
            models.AIModel.is_enabled == True,  # noqa: E712
        )
        .all()
    )
    if not platform_models:
        items.append(
            _item(
                "upstream_models",
                "平台模型与上游连通性",
                "error",
                "尚未配置任何已启用的平台模型",
                "没有已启用的平台模型时，默认助手和工作台无法对话。",
                [
                    "前往「模型管理 → 平台模型」新增模型，选择 DeepSeek / Anthropic 等预设",
                    "填写 API Key 后先点「测试连接」，确认模型名和地址通过后再保存",
                ],
                action_path="/admin/models",
                action_label="去配置模型",
                blocking=True,
            )
        )
    else:
        bad_models: List[str] = []
        detail_lines: List[str] = []
        for m in platform_models[:5]:
            url = (m.api_proxy_url or "").strip() or (
                "https://api.anthropic.com" if m.api_protocol == "anthropic-messages" else ""
            )
            if not url:
                bad_models.append(m.name)
                detail_lines.append(f"{m.name}：未填写 API Base URL")
                continue
            if check_dns:
                ok, ips, err = await asyncio.get_running_loop().run_in_executor(
                    None, lambda u=url: _probe_upstream_host(u)
                )
                if not ok:
                    bad_models.append(m.name)
                    detail_lines.append(f"{m.name}：{err}")
                else:
                    detail_lines.append(f"{m.name} → {', '.join(ips[:2])}")
            else:
                detail_lines.append(f"{m.name}（{url}）")

        if bad_models:
            items.append(
                _item(
                    "upstream_models",
                    "平台模型与上游连通性",
                    "error",
                    f"{len(bad_models)} 个已启用模型的地址解析或放行检查失败",
                    "；".join(detail_lines),
                    [
                        "在「模型管理」点击该模型的「测试连接」查看解析到的 IP",
                        "若使用本机代理 fake-ip（如 198.18.0.0/15），在 .env 中设置 MODEL_GATEWAY_ALLOWED_UPSTREAM_NETWORKS=198.18.0.0/15",
                        "确认 API Base URL 与协议填写正确后重启后端",
                    ],
                    action_path="/admin/models",
                    action_label="去测试模型",
                    blocking=True,
                )
            )
        else:
            items.append(
                _item(
                    "upstream_models",
                    "平台模型与上游连通性",
                    "ok",
                    f"已启用 {len(platform_models)} 个平台模型，域名解析正常",
                    "；".join(detail_lines),
                    [],
                    action_path="/admin/models",
                    action_label="管理模型",
                    blocking=False,
                )
            )

    # 7. Default assistant readiness
    agent_pub = None
    wb_pub = None
    default_model_ok = False
    try:
        agent_pub = (
            db.query(models.PlatformAgentSettings)
            .filter(models.PlatformAgentSettings.status == "published")
            .order_by(models.PlatformAgentSettings.version.desc())
            .first()
        )
        wb_pub = (
            db.query(models.WorkbenchSettings)
            .filter(models.WorkbenchSettings.status == "published")
            .order_by(models.WorkbenchSettings.version.desc())
            .first()
        )
        if wb_pub and wb_pub.default_model_id:
            dm = (
                db.query(models.AIModel)
                .filter(
                    models.AIModel.id == wb_pub.default_model_id,
                    models.AIModel.is_deleted == False,  # noqa: E712
                    models.AIModel.is_enabled == True,  # noqa: E712
                )
                .first()
            )
            default_model_ok = dm is not None
    except Exception:
        agent_pub = None
        wb_pub = None
        default_model_ok = False

    if not agent_pub:
        items.append(
            _item(
                "default_assistant",
                "默认助手与运行策略",
                "error",
                "尚未发布运行设置（智能体设置）",
                "工作台启动前需要先发布一次全局运行设置。",
                [
                    "进入「系统设置 → 智能体设置」检查运行参数并点击「发布」",
                    "随后进入「默认助手设置」选择默认模型并点击「发布」",
                ],
                action_path="/admin/assistant-settings",
                action_label="去发布运行设置",
                blocking=True,
            )
        )
    elif not wb_pub or not default_model_ok:
        items.append(
            _item(
                "default_assistant",
                "默认助手与运行策略",
                "error",
                "默认助手未发布或未绑定可用的默认模型",
                "缺少可用的默认模型时，普通用户进入工作台会看到不可用提示。",
                [
                    "进入「系统设置 → 默认助手设置」",
                    "选择一个已启用且测试通过的平台模型，点击右上角「发布」",
                ],
                action_path="/admin/workbench-settings",
                action_label="去配置默认助手",
                blocking=True,
            )
        )
    else:
        items.append(
            _item(
                "default_assistant",
                "默认助手与运行策略",
                "ok",
                f"默认助手「{wb_pub.assistant_name or '默认助手'}」v{wb_pub.version} 已发布",
                "工作台已具备对话条件。",
                [],
                action_path="/workspace/chat",
                action_label="前往对话",
                blocking=False,
            )
        )

    blocking_count = sum(1 for i in items if i["blocking"])
    warn_count = sum(1 for i in items if i["status"] == "warn")
    return {
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "ready": blocking_count == 0,
        "blocking_count": blocking_count,
        "warning_count": warn_count,
        "passed_count": sum(1 for i in items if i["status"] == "ok"),
        "total_count": len(items),
        "items": items,
    }


def log_preflight_summary(report: Dict[str, Any]) -> None:
    """Emit concise, actionable startup self-check summary to backend log."""
    header = (
        f"[启动自检] 通过 {report['passed_count']}/{report['total_count']} 项"
        f"（阻断 {report['blocking_count']} · 警告 {report['warning_count']}）"
    )
    if report["blocking_count"] > 0:
        logger.warning(header)
    else:
        logger.info(header)
    for item in report["items"]:
        if item["status"] == "error":
            fix = f" | 修复：{item['fix_steps'][0]}" if item["fix_steps"] else ""
            logger.warning("  [阻断] %s：%s%s", item["name"], item["summary"], fix)
        elif item["status"] == "warn":
            logger.info("  [提示] %s：%s", item["name"], item["summary"])
