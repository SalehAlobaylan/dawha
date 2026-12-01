"""Shared HTTP helpers for hosted providers.

Every adapter in this package posts raw JSON with an httpx transport injected
for tests, maps provider failures onto the chart-vision error taxonomy, and
never echoes a provider body in an error detail.
"""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
from fastapi import HTTPException

REQUEST_TIMEOUT_SECONDS = 90.0
WAIT_TIMEOUT_SECONDS = 95.0


async def post_json(
    client: httpx.AsyncClient,
    url: str,
    *,
    headers: dict[str, str],
    payload: dict[str, Any],
) -> dict[str, Any]:
    """POST `payload`, return the parsed JSON object, or raise an HTTPException.

    408/425/429/5xx are temporary (502); 401/403 are credentials (503); other
    non-2xx are rejections (422). Provider bodies are never echoed.
    """
    try:
        response = await asyncio.wait_for(
            client.post(url, headers=headers, json=payload), timeout=WAIT_TIMEOUT_SECONDS
        )
    except (httpx.TransportError, TimeoutError) as error:
        raise HTTPException(status_code=502, detail="vision provider transport failed") from error
    if response.status_code in {408, 425, 429} or response.status_code >= 500:
        raise HTTPException(status_code=502, detail="vision provider is temporarily unavailable")
    if response.status_code in {401, 403}:
        raise HTTPException(
            status_code=503, detail="vision provider credentials were rejected; check setup"
        )
    if response.status_code < 200 or response.status_code >= 300:
        raise HTTPException(status_code=422, detail="vision provider rejected the request")
    try:
        body = response.json()
    except ValueError as error:
        raise HTTPException(
            status_code=422, detail="vision provider returned an invalid response"
        ) from error
    if not isinstance(body, dict):
        raise HTTPException(status_code=422, detail="vision provider returned an invalid response")
    return body


def chat_text_response(body: dict[str, object]) -> str:
    """Extract the assistant text from an OpenAI-shaped chat completion body."""
    choices = body.get("choices")
    if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
        raise HTTPException(
            status_code=422, detail="vision provider returned empty or refused output"
        )
    choice = choices[0]
    finish_reason = choice.get("finish_reason")
    if finish_reason == "length":
        raise HTTPException(
            status_code=422, detail="vision output truncated at configured token limit"
        )
    if finish_reason != "stop":
        raise HTTPException(status_code=422, detail="vision provider did not complete the reading")
    message = choice.get("message")
    if not isinstance(message, dict) or message.get("refusal"):
        raise HTTPException(
            status_code=422, detail="vision provider returned empty or refused output"
        )
    raw = message.get("content")
    if not isinstance(raw, str) or not raw.strip():
        raise HTTPException(
            status_code=422, detail="vision provider returned empty or refused output"
        )
    return raw.strip()
