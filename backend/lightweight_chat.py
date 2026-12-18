"""Lightweight chat heuristic & Anthropic prompt-caching helpers (T16).

Keeps simple greetings / casual Q&A under 5,000 input tokens and < 1.5s TTFT
without impairing tool-using or skill-driven Agent tasks.
"""

from __future__ import annotations

import re
from typing import Any, Dict

_GREETING_RE = re.compile(
    r"^\s*("
    r"hi|hello|hey|yo|good\s*(morning|afternoon|evening)|thanks|thank\s*you|ok|test|"
    r"你好|您好|嗨|哈喽|早上好|下午好|晚上好|在吗|测试|谢谢|你是谁|你能做什么|介绍一下你自己"
    r")[!！。.?？~～\s]*$",
    re.IGNORECASE,
)


def is_lightweight_query(
    prompt: str,
    *,
    has_attachments: bool = False,
    has_skill_mention: bool = False,
    has_file_refs: bool = False,
) -> bool:
    """Return True only for a pure greeting or self-introduction question.

    A turn without tools cannot act: a short instruction such as "新建 hello.txt"
    sent here makes the model print raw tool-call markup instead of doing it.
    So anything that is not clearly small talk keeps the full Agent toolset.
    """
    if has_attachments or has_skill_mention or has_file_refs:
        return False
    text = (prompt or "").strip()
    if not text or len(text) > 40:
        return False
    return bool(_GREETING_RE.match(text))


# Anthropic rejects a request with more than 4 cache_control breakpoints.
MAX_CACHE_BREAKPOINTS = 4


def _count_cache_breakpoints(body: Dict[str, Any]) -> int:
    count = 0
    for key in ("system", "tools"):
        items = body.get(key)
        if isinstance(items, list):
            count += sum(1 for item in items if isinstance(item, dict) and "cache_control" in item)
    for message in body.get("messages") or []:
        content = message.get("content") if isinstance(message, dict) else None
        if isinstance(content, list):
            count += sum(1 for block in content if isinstance(block, dict) and "cache_control" in block)
    return count


def apply_anthropic_prompt_cache(body: Dict[str, Any]) -> Dict[str, Any]:
    """Attach ephemeral cache_control to large static system/tool blocks (best-effort).

    Never pushes the request past the provider's breakpoint limit: Claude Code
    already marks its own blocks, and a fifth marker would fail every call.
    """
    if not isinstance(body, dict):
        return body
    budget = MAX_CACHE_BREAKPOINTS - _count_cache_breakpoints(body)

    tools = body.get("tools")
    if budget > 0 and isinstance(tools, list) and len(tools) >= 2:
        last_tool = tools[-1]
        if isinstance(last_tool, dict) and "cache_control" not in last_tool:
            last_tool = dict(last_tool)
            last_tool["cache_control"] = {"type": "ephemeral"}
            body["tools"] = [*tools[:-1], last_tool]
            budget -= 1

    system = body.get("system")
    if budget > 0 and isinstance(system, str) and len(system) >= 1200:
        body["system"] = [
            {"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}
        ]
    elif budget > 0 and isinstance(system, list) and system:
        last = system[-1]
        if isinstance(last, dict) and last.get("type") == "text" and "cache_control" not in last:
            if sum(len(str(item.get("text") or "")) for item in system if isinstance(item, dict)) >= 1200:
                last = dict(last)
                last["cache_control"] = {"type": "ephemeral"}
                body["system"] = [*system[:-1], last]

    return body
