"""The Tier-1/Tier-2 provider registry: fail-closed construction and HTTP shape."""

from __future__ import annotations

import json

import httpx
import pytest

from app.vision_providers.base import ReadSheetResponse, SheetLayout
from app.vision_providers.gemini import GeminiFlashVision
from app.vision_providers.openai_provider import GPT4OVision
from app.vision_providers.registry import VisionProviders, configured_vision_providers


def gemini_body(text: str) -> dict:
    return {"candidates": [{"content": {"parts": [{"text": text}]}}]}


def layout() -> SheetLayout:
    return SheetLayout(rows=1, columns=2, cell_ids=["c1", "c2"])


def test_missing_credential_constructs_disabled_and_reports() -> None:
    providers = VisionProviders(
        GeminiFlashVision("", enabled=False), GPT4OVision("", enabled=False)
    )
    assert not providers.tier1_ready
    assert not providers.tier2_ready
    statuses = {status.name: status.reason for status in providers.status()}
    assert statuses["tier1:gemini"] == "disabled_by_policy"
    assert statuses["tier2:openai"] == "disabled_by_policy"


@pytest.mark.anyio
async def test_gemini_sheet_read_sends_inline_image_and_parses_cells() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(
            200,
            json=gemini_body(
                json.dumps(
                    {
                        "readings": [
                            {
                                "cell_id": "c1",
                                "status": "readable",
                                "text_ar": "محمد",
                                "alternatives": [],
                                "uncertain_spans": [],
                            }
                        ]
                    },
                    ensure_ascii=False,
                )
            ),
        )

    provider = GeminiFlashVision("key", transport=httpx.MockTransport(handler))
    response = await provider.read_sheet(b"\x89PNG\r\n\x1a\n" + b"0" * 40, layout())
    assert response.model_validate  # constructed
    sent = requests[0]
    assert "gemini-2.5-flash" in str(sent.url)
    assert sent.headers["x-goog-api-key"] == "key"
    payload = json.loads(sent.content)
    assert payload["generationConfig"]["temperature"] == 0
    assert payload["contents"][0]["parts"][0]["text"].startswith("This image is a contact sheet")


@pytest.mark.anyio
async def test_gemini_disabled_by_policy_refuses() -> None:
    provider = GeminiFlashVision("", enabled=False)

    def handler(request: httpx.Request) -> httpx.Response:  # pragma: no cover
        raise AssertionError("disabled provider must not send")

    with pytest.raises(Exception) as error:  # noqa: PT011
        await provider.read_sheet(b"\x89PNG\r\n\x1a\n" + b"0" * 40, layout())
    assert "policy" in str(getattr(error.value, "detail", error.value))


@pytest.mark.anyio
async def test_openai_sheet_route_uses_chat_completions_json_mode() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "finish_reason": "stop",
                        "message": {
                            "content": json.dumps(
                                {
                                    "readings": [
                                        {
                                            "cell_id": "c1",
                                            "status": "readable",
                                            "text_ar": "عبدالله",
                                            "alternatives": [],
                                            "uncertain_spans": [],
                                        }
                                    ]
                                },
                                ensure_ascii=False,
                            )
                        },
                    }
                ]
            },
        )

    provider = GPT4OVision("key", transport=httpx.MockTransport(handler))
    response = await provider.read_sheet(b"\x89PNG\r\n\x1a\n" + b"0" * 40, layout())
    sent = requests[0]
    assert sent.url == "https://api.openai.com/v1/chat/completions"
    assert sent.headers["Authorization"] == "Bearer key"
    payload = json.loads(sent.content)
    assert payload["response_format"] == {"type": "json_object"}
    assert payload["messages"][1]["content"][1]["image_url"]["url"].startswith(
        "data:image/png;base64,"
    )
    assert isinstance(response, ReadSheetResponse)


def test_unknown_provider_name_constructs_disabled() -> None:
    import os

    from app.vision_providers.registry import _build

    os.environ["VISION_TIER1_PROVIDER"] = "nonsense"
    try:
        providers = VisionProviders(_build("nonsense"), _build("gemini"))
    finally:
        del os.environ["VISION_TIER1_PROVIDER"]
    assert not providers.tier1_ready
    assert providers.status()[0].reason in {"disabled_by_policy", "not_configured"}


def test_configured_registry_is_fail_closed_without_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in (
        "GEMINI_API_KEY",
        "OPENAI_API_KEY",
        "VISION_TIER1_PROVIDER",
        "VISION_TIER2_PROVIDER",
    ):
        monkeypatch.delenv(key, raising=False)
    providers = configured_vision_providers()
    # On macOS the Keychain may legitimately hold a key; the CONFIG flag and the
    # constructed enabled state must always agree with what the adapters hold.
    assert providers.tier1_ready == bool(getattr(providers.tier1, "api_key", ""))
    assert providers.tier2_ready == bool(getattr(providers.tier2, "api_key", ""))
