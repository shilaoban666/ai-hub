"""Lightweight Mock ERP MCP Server (Stdio) for FDE & AI Infra Showcase.

Provides read-only order/logistics lookup tools and write tools (intended to
trigger HITL approval gates inside AI Hub's Harness).
"""

from __future__ import annotations

import json
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("erp-mock-mcp")

_ORDERS = {
    "ORD-2026-1001": {
        "order_id": "ORD-2026-1001",
        "customer": "Acme Global Trading Ltd.",
        "status": "customs_hold",
        "currency": "USD",
        "amount": 18450.00,
        "declaration_no": "CUS-5100293847",
        "tracking_no": "SF-INTL-998811",
        "tax_rate": 0.13,
        "exception_flag": None,
    },
    "ORD-2026-1002": {
        "order_id": "ORD-2026-1002",
        "customer": "Nordic Supply Co.",
        "status": "completed",
        "currency": "USD",
        "amount": 32000.00,
        "declaration_no": "CUS-5100293999",
        "tracking_no": "DHL-88223344",
        "tax_rate": 0.13,
        "exception_flag": None,
    },
}

_LOGISTICS = {
    "SF-INTL-998811": {
        "tracking_no": "SF-INTL-998811",
        "carrier": "SF International",
        "current_node": "Shanghai Pudong Customs Inspection",
        "stalled_hours": 64,
        "events": [
            {"time": "2026-12-07 09:00", "desc": "Picked up from Suzhou Warehouse"},
            {"time": "2026-12-07 18:30", "desc": "Arrived at Shanghai Pudong Customs — Pending HS Code Review"},
        ],
    },
    "DHL-88223344": {
        "tracking_no": "DHL-88223344",
        "carrier": "DHL Express",
        "current_node": "Delivered - Stockholm",
        "stalled_hours": 0,
        "events": [
            {"time": "2026-12-05 11:00", "desc": "Customs cleared"},
            {"time": "2026-12-08 14:20", "desc": "Signed by consignee"},
        ],
    },
}


@mcp.tool()
def query_order_detail(order_id: str) -> str:
    """[Read-Only] 查询 ERP 订单详情、报关单号与金额。"""
    order = _ORDERS.get(order_id)
    if not order:
        return json.dumps({"found": False, "error": f"Order {order_id} not found"}, ensure_ascii=False)
    return json.dumps({"found": True, "order": order}, ensure_ascii=False)


@mcp.tool()
def query_logistics_track(tracking_no: str) -> str:
    """[Read-Only] 查询跨境物流轨迹与滞留时长。"""
    track = _LOGISTICS.get(tracking_no)
    if not track:
        return json.dumps({"found": False, "error": f"Tracking {tracking_no} not found"}, ensure_ascii=False)
    return json.dumps({"found": True, "logistics": track}, ensure_ascii=False)


@mcp.tool()
def flag_order_exception(order_id: str, reason: str) -> str:
    """[Write - HITL Required] 将 ERP 订单标记为异常挂起状态。"""
    order = _ORDERS.get(order_id)
    if not order:
        return json.dumps({"ok": False, "error": f"Order {order_id} not found"}, ensure_ascii=False)
    order["exception_flag"] = reason
    order["status"] = "exception_flagged"
    return json.dumps({"ok": True, "order_id": order_id, "status": order["status"], "reason": reason}, ensure_ascii=False)


@mcp.tool()
def submit_tax_audit(order_id: str, declaration_no: str, amount: float) -> str:
    """[Write - HITL Required] 提交出口退税初审单。"""
    order = _ORDERS.get(order_id)
    if not order:
        return json.dumps({"ok": False, "error": f"Order {order_id} not found"}, ensure_ascii=False)
    estimated_refund = round(amount * order["tax_rate"], 2)
    return json.dumps(
        {
            "ok": True,
            "audit_id": f"TAX-{order_id}",
            "declaration_no": declaration_no,
            "estimated_refund": estimated_refund,
            "status": "submitted_for_review",
        },
        ensure_ascii=False,
    )


if __name__ == "__main__":
    mcp.run(transport="stdio")
