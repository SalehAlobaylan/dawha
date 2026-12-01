"""Local self-hosted vision providers (Phase-4 placeholders).

Plan 037 §Stage 6 item 4: fine-tuned Kraken / Qwen readers trained on the
verified `(crop_image, true_arabic_text)` pairs exported from
`source_name_decision_evidence`. Until a deployment pins a base URL AND serves
a model, these adapters refuse every call — a placeholder that silently passed
through to another provider would break the evidence chain the pipeline runs on.
"""

from __future__ import annotations

import base64

import httpx
from fastapi import HTTPException

from app.vision_providers.http_base import post_json


class LocalSelfHostedVision:
    provider_name = "local"
    model_name = "unspecified"

    def __init__(
        self, kind: str, base_url: str, *, enabled: bool = True, api_key: str = ""
    ) -> None:
        self.kind = kind
        self.base_url = base_url.rstrip("/")
        self.enabled = enabled
        self.api_key = api_key
        self.model_name = kind

    def _guard(self) -> None:
        if not self.enabled or not self.base_url:
            raise HTTPException(
                status_code=503,
                detail=(
                    f"local {self.kind} reader is not deployed; "
                    f"configure LOCAL_{self.kind.upper()}_BASE_URL"
                ),
            )

    async def read_sheet(self, image: bytes, layout) -> dict:  # noqa: ANN001
        self._guard()
        return await self._post(
            "/v1/sheet/read",
            {
                "image": base64.b64encode(image).decode("ascii"),
                "cell_ids": list(layout.cell_ids),
            },
        )

    async def read_crop(self, image: bytes):  # noqa: ANN202
        self._guard()
        return await self._post("/v1/crop/read", {"image": base64.b64encode(image).decode("ascii")})

    async def connect_branch(self, image: bytes, nodes: list):  # noqa: ANN202
        self._guard()
        return await self._post("/v1/branch/connect", {"badges": [node.badge for node in nodes]})

    async def _post(self, path: str, payload: dict) -> dict:  # noqa: ANN202
        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        async with httpx.AsyncClient(timeout=90.0) as client:
            return await post_json(client, self.base_url + path, headers=headers, payload=payload)
