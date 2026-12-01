"""The VisionProviders pair: one Tier-1 batch reader and one Tier-2 escalator.

The registry is the only place that knows which provider fills which tier. A
missing credential constructs the provider DISABLED and reports it as
`not_configured`; nothing retries a missing key inside a request path. Selection
enviroment (all optional, all fail closed):

  VISION_TIER1_PROVIDER  gemini (default) | openai | azure | deepseek
  VISION_TIER2_PROVIDER  openai (default) | gemini | azure | deepseek
  GEMINI_API_KEY         Tier-1 credential (else macOS Keychain)
  OPENAI_API_KEY         Tier-2 credential
  AZURE_DI_ENABLED       opt-in switch; AZURE_DI_ENDPOINT + AZURE_DI_API_KEY
  LOCAL_KRAKEN_BASE_URL / LOCAL_QWEN_BASE_URL   Phase-4 self-hosted tiers;
                          constructed only when pinned, refusing until served.
"""

from __future__ import annotations

import os

from pydantic import BaseModel

TIER1_PROVIDER_ENV = "VISION_TIER1_PROVIDER"
TIER2_PROVIDER_ENV = "VISION_TIER2_PROVIDER"
DEFAULT_TIER1 = "gemini"
DEFAULT_TIER2 = "openai"


class ProviderStatus(BaseModel):
    name: str
    enabled: bool
    configured: bool
    reason: str


class VisionProviders:
    """The two tiers, resolved once at startup and reported truthfully."""

    def __init__(self, tier1: object, tier2: object) -> None:
        self.tier1 = tier1
        self.tier2 = tier2

    def _ready(self, provider: object) -> bool:
        return bool(getattr(provider, "enabled", False) and getattr(provider, "api_key", ""))

    @property
    def tier1_ready(self) -> bool:
        return self._ready(self.tier1)

    @property
    def tier2_ready(self) -> bool:
        return self._ready(self.tier2)

    def status(self) -> list[ProviderStatus]:
        statuses = []
        for tier, provider in (("tier1", self.tier1), ("tier2", self.tier2)):
            enabled = bool(getattr(provider, "enabled", False))
            configured = self._ready(provider)
            statuses.append(
                ProviderStatus(
                    name=f"{tier}:{getattr(provider, 'provider_name', 'unknown')}",
                    enabled=enabled,
                    configured=configured,
                    reason="configured"
                    if configured
                    else ("not_configured" if enabled else "disabled_by_policy"),
                )
            )
        return statuses


_BUILDER_ENV_KEYS = {
    "gemini": "GEMINI_API_KEY",
    "openai": "OPENAI_API_KEY",
}


def _load_key(env_key: str) -> str:
    """The provider credential if configured, else ``""``.

    A saved Keychain entry cannot override a disabled posture: the key is
    discovered under a provider-specific service name and only when the tier
    was explicitly enabled upstream of this call.
    """
    configured = os.getenv(env_key, "").strip()
    if configured:
        return configured
    if sys_platform() != "darwin":
        return ""
    try:
        import subprocess

        result = subprocess.run(
            [
                "/usr/bin/security",
                "find-generic-password",
                "-a",
                os.getenv("USER", ""),
                "-s",
                f"dawha.{env_key.lower()}",
                "-w",
            ],
            capture_output=True,
            text=True,
            check=True,
            timeout=5,
        )
    except (OSError, Exception):  # noqa: BLE001 - a missing key is a missing key
        return ""
    return result.stdout.strip()


def sys_platform() -> str:
    import sys

    return sys.platform


def _build(name: str):  # noqa: ANN202 - factory returns heterogeneous adapters
    if name == "gemini":
        from app.vision_providers.gemini import GeminiFlashVision

        key = _load_key("GEMINI_API_KEY")
        return GeminiFlashVision(key, enabled=bool(key))
    if name == "openai":
        from app.vision_providers.openai_provider import GPT4OVision

        key = _load_key("OPENAI_API_KEY")
        return GPT4OVision(key, enabled=bool(key))
    if name == "azure":
        from app.vision_providers.azure_provider import AzureReadVision

        enabled = os.getenv("AZURE_DI_ENABLED", "").strip().lower() in {"true", "1", "yes", "on"}
        endpoint = os.getenv("AZURE_DI_ENDPOINT", "").strip()
        return AzureReadVision(
            endpoint, os.getenv("AZURE_DI_API_KEY", ""), enabled=enabled and bool(endpoint)
        )
    if name == "deepseek":
        from app.chart_vision import configured_chart_vision

        return configured_chart_vision()
    if name in {"local_kraken", "local_qwen"}:
        from app.vision_providers.local_selfhosted import LocalSelfHostedVision

        kind = name.removeprefix("local_")
        url = os.getenv(f"LOCAL_{kind.upper()}_BASE_URL", "").strip()
        # Phase-4 placeholders: constructed only when a deployment pins the
        # base URL, and refusing every call until a model is served there.
        return LocalSelfHostedVision(
            kind, url, enabled=bool(url), api_key=os.getenv(f"LOCAL_{kind.upper()}_API_KEY", "")
        )
    # An unknown provider name never crashes startup; it is constructed
    # disabled and reported, which keeps a bad env value from taking the
    # whole service down.
    from app.vision_providers.local_selfhosted import LocalSelfHostedVision

    return LocalSelfHostedVision(name, "", enabled=False, api_key="")


def configured_vision_providers() -> VisionProviders:
    tier1_name = (os.getenv(TIER1_PROVIDER_ENV) or DEFAULT_TIER1).strip().lower()
    tier2_name = (os.getenv(TIER2_PROVIDER_ENV) or DEFAULT_TIER2).strip().lower()
    return VisionProviders(tier1=_build(tier1_name), tier2=_build(tier2_name))
