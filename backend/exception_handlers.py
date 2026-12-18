from datetime import datetime, timezone
import logging
from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException


from error_catalog import infer_error_enrichment

logger = logging.getLogger("aihub.exception")


async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    headers = dict(exc.headers or {})
    if exc.status_code == 503:
        # Distinguish business dependency failures from a gateway outage.
        headers['X-AIHub-Error'] = 'business'
    detail = exc.detail
    explicit_code = None
    explicit_hint = None
    explicit_action = None
    if isinstance(detail, dict):
        message = detail.get("message", str(detail))
        data = detail.get("data")
        explicit_code = detail.get("error_code") or detail.get("code")
        explicit_hint = detail.get("hint")
        explicit_action = detail.get("action")
    else:
        message = str(detail)
        data = None
    enriched = infer_error_enrichment(exc.status_code, message, explicit_code)
    hint = explicit_hint or enriched["hint"]
    action = explicit_action or enriched["action"]
    if request is not None and request.url.path.startswith("/api/open/agents/"):
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": {"code": exc.status_code, "message": message}},
            headers=headers or None,
        )
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "code": exc.status_code,
            "error_code": enriched["error_code"],
            "message": enriched["message"],
            "hint": hint,
            "action": action,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": data,
        },
        headers=headers or None,
    )


async def validation_exception_handler(request: Request, exc: RequestValidationError):
    if request.url.path.startswith("/api/open/agents/"):
        return JSONResponse(status_code=422, content={"error": {"code": 422, "message": "请求参数验证失败"}})
    return JSONResponse(
        status_code=422,
        content={
            "code": 422,
            "error_code": "VALIDATION_ERROR",
            "message": "请求参数验证失败，请检查表单中标红的必填项或格式要求",
            "hint": "核对必填项、URL 格式与数值范围后重新提交。",
            "action": None,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": exc.errors(),
        },
    )


async def general_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled API exception: %s %s", request.method, request.url.path)
    enriched = infer_error_enrichment(500, "服务器内部错误", "INTERNAL_ERROR")
    if request.url.path.startswith("/api/open/agents/"):
        return JSONResponse(status_code=500, content={"error": {"code": 500, "message": "服务器内部错误"}})
    return JSONResponse(
        status_code=500,
        content={
            "code": 500,
            "error_code": enriched["error_code"],
            "message": enriched["message"],
            "hint": enriched["hint"],
            "action": enriched["action"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": None,
        },
    )
