"""UX telemetry & one-click demo seeding endpoints (T21, T23)."""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import Column, DateTime, Integer, String, Text
from sqlalchemy.orm import Session
from sqlalchemy.sql import func

import models
from auth import CurrentUser, get_current_active_user
from database import Base, engine, get_db


class UxTelemetryEvent(Base):
    __tablename__ = "ux_telemetry_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, nullable=True, index=True)
    event_type = Column(String(64), nullable=False, index=True)  # first_chat | setup_step | page_error | tour_completed
    page = Column(String(120), nullable=True, index=True)
    step = Column(String(80), nullable=True)
    duration_ms = Column(Integer, nullable=True)
    error_code = Column(String(80), nullable=True)
    detail = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


def ensure_ux_telemetry_schema(bind_engine=engine) -> None:
    Base.metadata.create_all(bind=bind_engine, tables=[UxTelemetryEvent.__table__])


router = APIRouter(tags=["ux-telemetry"])


class UxEventCreate(BaseModel):
    event_type: str = Field(..., min_length=1, max_length=64)
    page: Optional[str] = Field(None, max_length=120)
    step: Optional[str] = Field(None, max_length=80)
    duration_ms: Optional[int] = Field(None, ge=0, le=3_600_000)
    error_code: Optional[str] = Field(None, max_length=80)
    detail: Optional[str] = Field(None, max_length=500)


@router.post("/api/telemetry/ux")
def record_ux_event(
    body: UxEventCreate,
    current_user: CurrentUser = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    ensure_ux_telemetry_schema(db.get_bind())
    ev = UxTelemetryEvent(
        user_id=current_user.user_id,
        event_type=body.event_type.strip(),
        page=(body.page or "").strip() or None,
        step=(body.step or "").strip() or None,
        duration_ms=body.duration_ms,
        error_code=(body.error_code or "").strip() or None,
        detail=(body.detail or "").strip() or None,
    )
    db.add(ev)
    db.commit()
    return {"ok": True, "id": ev.id}


@router.get("/api/infra/ux-metrics")
def get_ux_metrics(
    days: int = Query(7, ge=1, le=90),
    current_user: CurrentUser = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    if not current_user.is_superuser:
        raise HTTPException(status_code=403, detail="仅超级管理员可查看体验指标")
    ensure_ux_telemetry_schema(db.get_bind())
    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)
    rows = (
        db.query(UxTelemetryEvent)
        .filter(UxTelemetryEvent.created_at >= since)
        .order_by(UxTelemetryEvent.created_at.desc())
        .limit(5000)
        .all()
    )

    first_chat_durations = [r.duration_ms for r in rows if r.event_type == "first_chat" and r.duration_ms is not None]
    setup_steps = Counter(r.step or "unknown" for r in rows if r.event_type == "setup_step")
    error_pages = Counter(r.page or "unknown" for r in rows if r.event_type == "page_error")
    error_codes = Counter(r.error_code or "UNKNOWN" for r in rows if r.event_type == "page_error")
    tour_completed = sum(1 for r in rows if r.event_type == "tour_completed")

    # Also compute live gateway greeting / short-input stats from real traces
    traces = (
        db.query(models.ModelGatewayTrace)
        .filter(models.ModelGatewayTrace.started_at >= since, models.ModelGatewayTrace.status == "ok")
        .limit(2000)
        .all()
    )
    light_traces = [t for t in traces if (t.input_tokens or 0) > 0 and (t.input_tokens or 0) <= 5000]
    all_inputs = [int(t.input_tokens) for t in traces if t.input_tokens]
    all_ttfts = [int(t.ttft_ms) for t in traces if t.ttft_ms is not None]

    return {
        "days": days,
        "first_chat": {
            "count": len(first_chat_durations),
            "avg_ms": int(round(sum(first_chat_durations) / len(first_chat_durations))) if first_chat_durations else None,
            "p50_ms": sorted(first_chat_durations)[len(first_chat_durations) // 2] if first_chat_durations else None,
        },
        "setup_steps": [{"step": k, "count": v} for k, v in setup_steps.most_common(10)],
        "errors": {
            "total": sum(error_pages.values()),
            "by_page": [{"page": k, "count": v} for k, v in error_pages.most_common(8)],
            "by_code": [{"code": k, "count": v} for k, v in error_codes.most_common(8)],
        },
        "tour_completed": tour_completed,
        "gateway_efficiency": {
            "total_ok_calls": len(traces),
            "lightweight_calls": len(light_traces),
            "avg_input_tokens": int(round(sum(all_inputs) / len(all_inputs))) if all_inputs else None,
            "avg_ttft_ms": int(round(sum(all_ttfts) / len(all_ttfts))) if all_ttfts else None,
        },
    }


@router.post("/api/infra/demo/seed")
def seed_demo_mode(
    days: int = Query(2, ge=1, le=7),
    current_user: CurrentUser = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    if not current_user.is_superuser:
        raise HTTPException(status_code=403, detail="仅超级管理员可操作演示数据")
    from seed_fde_demo import seed_demo_assets
    from seed_infra_traffic import seed as seed_traffic

    seed_demo_assets()
    written_traces = seed_traffic(days=days, peak_rpm=1.2, seed_value=42)
    return {
        "ok": True,
        "message": f"已填充示例技能、连接器与 {written_traces} 条带标记的模拟流量",
        "written_traces": written_traces,
    }


@router.post("/api/infra/demo/clear")
def clear_demo_mode(
    current_user: CurrentUser = Depends(get_current_active_user),
):
    if not current_user.is_superuser:
        raise HTTPException(status_code=403, detail="仅超级管理员可清理演示数据")
    from seed_infra_traffic import clear as clear_traffic

    removed = clear_traffic()
    return {"ok": True, "removed_traces": removed, "message": f"已清理 {removed} 条模拟流量记录"}
