"""Azure Document Intelligence Read — the optional printed/diacritics specialist.

Plan 037 §Stage 3. Azure's prebuilt-read is a strong *printed* Arabic reader
with proper diacritic handling, which complements the calligraphy-first hosted
models. It is opt-in (`AZURE_DI_ENABLED=true` plus an endpoint): the adapter is
constructed disabled otherwise and reports ``disabled_by_policy``.
"""

from __future__ import annotations

import base64

import httpx
from fastapi import HTTPException

from app.vision_providers.base import (
    ConnectBranchResponse,
    ReadSheetResponse,
    SheetLayout,
    SheetReading,
)
from app.vision_providers.http_base import post_json

API_PATH = "/formrecognizer/documentModels/prebuilt-read:analyze"


class AzureReadVision:
    provider_name = "azure"
    model_name = "prebuilt-read"

    def __init__(
        self,
        endpoint: str,
        api_key: str,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        enabled: bool = True,
    ) -> None:
        self.endpoint = endpoint.rstrip("/")
        self.api_key = api_key
        self.transport = transport
        self.enabled = enabled

    def _guard(self) -> None:
        if not self.enabled or not self.endpoint or not self.api_key:
            raise HTTPException(status_code=503, detail="azure read vision is not configured")

    async def read_sheet(self, image: bytes, layout: SheetLayout) -> ReadSheetResponse:
        """Azure Read returns one flat transcription per page, so a sheet read
        yields ONE reading bound to the sheet's FIRST cell id: the caller treats
        a one-line Azure answer as page evidence, not per-cell readings. That
        limitation is why Azure is an optional specialist, never a Tier-1."""
        self._guard()
        text = await self._read(image)
        return ReadSheetResponse(
            readings=[SheetReading(cell_id=layout.cell_ids[0], status="readable", text_ar=text)]
        )

    async def read_crop(self, image: bytes) -> SheetReading:
        self._guard()
        return SheetReading(cell_id="crop", status="readable", text_ar=await self._read(image))

    async def connect_branch(self, image: bytes, nodes) -> ConnectBranchResponse:  # noqa: ANN001
        # A layout-reading model does not draw lineage; refuse rather than guess.
        raise HTTPException(status_code=422, detail="azure read cannot propose branch edges")

    async def _read(self, image: bytes) -> str:
        url = f"{self.endpoint}{API_PATH}?api-version=2023-07-31"
        headers = {"ocp-apim-subscription-key": self.api_key}
        payload = {"base64Source": base64.b64encode(image).decode("ascii")}
        async with httpx.AsyncClient(
            timeout=90.0, follow_redirects=False, transport=self.transport
        ) as client:
            body = await post_json(client, url, headers=headers, payload=payload)
            # The analyze call is asynchronous: poll the operation-location until
            # the status is succeeded, bounded, then read the content.
            operation = body.get("operationLocation", "")
            if not operation:
                raise HTTPException(status_code=422, detail="azure read returned no operation")
            import asyncio

            for _ in range(20):
                await asyncio.sleep(0.25)
                response = await client.get(operation, headers=headers)
                if response.status_code >= 300:
                    raise HTTPException(status_code=502, detail="azure read operation failed")
                state = response.json()
                if state.get("status") == "succeeded":
                    lines = []
                    for page in state.get("analyzeResult", {}).get("readResults", []):
                        for line in page.get("lines", []):
                            lines.append(line.get("text", ""))
                    return "\n".join(lines)
                if state.get("status") != "running":
                    break
        raise HTTPException(status_code=504, detail="azure read operation timed out")


def azure_endpoint() -> str:
    import os

    return os.getenv("AZURE_DI_ENDPOINT", "").strip()
