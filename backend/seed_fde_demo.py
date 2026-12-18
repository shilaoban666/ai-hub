"""Idempotent seed script for FDE & AI Infra Showcase assets.

Seeds:
1. Two FDE demo Skills (order-troubleshoot, tax-refund-audit)
2. One local Mock ERP MCP Service (erp-mock-mcp)
3. Two sample AIModel records (local Ollama + cloud OpenAI-compatible) if none exist
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from database import SessionLocal, engine
import models
from auth import ensure_default_admin
import hashlib
import os
import uuid

from asset_security import read_skill_manifest
from skill_utils import RELEASES_DIR, build_skill_archive, load_skill_files, parse_skill_md, save_skill_files

DEMO_SKILLS_DIR = Path(__file__).resolve().parent / "demo_assets" / "skills"


MCP_DESCRIPTION = "模拟企业 ERP：查询订单、物流节点和出口退税进度。查询会直接执行，提交审批等写入操作会先请你确认。"
OLD_MCP_DESCRIPTION = "模拟企业 ERP 订单、物流查询与退税审批 MCP 服务（Read-Only + HITL Write）"


def publish_first_release(db, skill, owner_id: int) -> None:
    """Publish the skill's current files as its first version, so employees see it in the skill market.

    The market only lists skills with a published release; without one a public skill stays invisible.
    """
    published = (
        db.query(models.SkillRelease)
        .filter(models.SkillRelease.skill_id == skill.id, models.SkillRelease.status == "published")
        .first()
    )
    if published:
        return
    version = skill.version or "1.0.0"
    if db.query(models.SkillRelease).filter(models.SkillRelease.skill_id == skill.id, models.SkillRelease.version == version).first():
        return
    tree = load_skill_files(skill.id, include_binary=True)
    archive = build_skill_archive(tree, f"skill-{skill.id}")
    os.makedirs(RELEASES_DIR, exist_ok=True)
    filename = f"skill-{skill.id}-{uuid.uuid4().hex}.zip"
    file_path = os.path.join(RELEASES_DIR, filename)
    with open(file_path, "xb") as fh:
        fh.write(archive)
    db.add(models.SkillRelease(
        skill_id=skill.id,
        version=version,
        description="首个正式版本",
        file_path=file_path,
        file_url=f"/releases/{filename}",
        content_sha256=hashlib.sha256(archive).hexdigest(),
        manifest_json=json.dumps(read_skill_manifest(tree), ensure_ascii=False, sort_keys=True),
        status="published",
        scan_status="not_required",
        published_by=owner_id,
    ))
    skill.version = version


def seed_demo_assets() -> None:
    models.Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        ensure_default_admin(db)
        admin = db.query(models.User).order_by(models.User.id.asc()).first()
        owner_id = admin.id if admin else 1
        owner_name = admin.username if admin else "admin"

        examples_by_skill = {
            "order-troubleshoot": [
                "帮我排查订单 ORD-2026-1001 为什么卡在海关，如果滞留超 48 小时请标记异常。",
                "查询运单 SF-INTL-998811 的最新物流节点和滞留时长。",
            ],
            "tax-refund-audit": [
                "核验订单 ORD-2026-1002 的报关单与金额是否符合出口退税条件。",
                "帮我计算 ORD-2026-1002 的预估退税额并准备提交初审单。",
            ],
        }
        # 1. Seed Skills
        for skill_dir in sorted(DEMO_SKILLS_DIR.iterdir()):
            skill_md_path = skill_dir / "SKILL.md"
            if not skill_md_path.is_file():
                continue
            content = skill_md_path.read_text(encoding="utf-8")
            meta, _ = parse_skill_md(content)
            name = meta.get("name") or skill_dir.name
            existing = (
                db.query(models.Skill)
                .filter(models.Skill.name == name, models.Skill.is_deleted == False)
                .first()
            )
            if not existing:
                skill = models.Skill(
                    user_id=owner_id,
                    name=name,
                    version=meta.get("version") or "1.0.0",
                    description=meta.get("description") or f"{name} SOP skill",
                    conversation_examples=examples_by_skill.get(name, []),
                    author=meta.get("author") or owner_name,
                    roles="FDE,ERP,SOP",
                    content=content,
                    is_public=True,
                )
                db.add(skill)
                db.flush()
                file_tree = [
                    {
                        "id": "skill-md",
                        "label": "SKILL.md",
                        "type": "file",
                        "path": "SKILL.md",
                        "content": content,
                    }
                ]
                save_skill_files(skill.id, file_tree)
                existing = skill
            elif not existing.conversation_examples and examples_by_skill.get(name):
                # Skills seeded before examples existed: without them the workbench shows no skill prompts.
                existing.conversation_examples = examples_by_skill[name]
            publish_first_release(db, existing, owner_id)

        # 2. Seed Mock ERP MCP
        mcp_name = "erp-mock-mcp"
        existing_mcp = (
            db.query(models.McpService)
            .filter(models.McpService.name == mcp_name, models.McpService.is_deleted == False)
            .first()
        )
        if existing_mcp and existing_mcp.description == OLD_MCP_DESCRIPTION:
            existing_mcp.description = MCP_DESCRIPTION
        if not existing_mcp:
            mcp_script = str(Path(__file__).resolve().parent / "demo_assets" / "mock_erp_mcp.py")
            cfg = {
                "command": sys.executable,
                "args": [mcp_script],
                "env": {},
            }
            mcp_svc = models.McpService(
                user_id=owner_id,
                name=mcp_name,
                description=MCP_DESCRIPTION,
                type="stdio",
                tags="FDE,ERP,MCP",
                author=owner_name,
                is_public=True,
            )
            mcp_svc.store_config(json.dumps(cfg, ensure_ascii=False))
            db.add(mcp_svc)

        # 3. Seed sample AIModels if empty (so Infra Routing Console shows local + cloud topology)
        model_count = db.query(models.AIModel).filter(models.AIModel.is_deleted == False).count()
        if model_count == 0:
            db.add(
                models.AIModel(
                    user_id=owner_id,
                    scope="platform",
                    is_enabled=True,
                    name="qwen2.5-32b-instruct",
                    provider="vllm-local",
                    api_proxy_url="http://127.0.0.1:8001/v1",
                    api_protocol="openai-completions",
                    remarks="本地 GPU 推理节点（示例）",
                )
            )
            db.add(
                models.AIModel(
                    user_id=owner_id,
                    scope="platform",
                    is_enabled=True,
                    name="claude-sonnet-4",
                    provider="anthropic-cloud",
                    api_proxy_url="https://api.anthropic.com",
                    api_protocol="anthropic-messages",
                    remarks="云端高阶推理兜底模型（示例）",
                )
            )

        db.commit()
    print("[OK] FDE & AI Infra demo assets seeded.")


if __name__ == "__main__":
    seed_demo_assets()
