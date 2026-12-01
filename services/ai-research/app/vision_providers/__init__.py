"""Vision provider adapters for the chart ingestion pipeline.

Plan 037 §Stage 3. The pipeline reads names through a TIER-1 provider (a fast,
cheap hosted vision model over numbered contact sheets) and escalates a bounded
subset to a TIER-2 provider (a stronger model on tight individual crops). The
registry is the only place that knows which provider fills which tier.

Design rules this package keeps:

  * Fail closed. A provider without its credential is constructed disabled and
    reported as ``not_configured``; nothing retries a missing key inside a
    request path.
  * A provider proposes; it never decides. Every reading is a hypothesis beside
    an immutable crop, and cross-model agreement is computed by the caller.
  * No provider SDKs. Each adapter is raw HTTP with an injectable transport so
    tests never touch the network.
  * Provider output is validated before it leaves this package, and provider
    bodies are never echoed in error details.
"""

from __future__ import annotations

from app.vision_providers.registry import VisionProviders, configured_vision_providers

__all__ = ["VisionProviders", "configured_vision_providers"]
