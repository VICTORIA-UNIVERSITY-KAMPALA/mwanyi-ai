"""Deforestation risk screening behind a provider interface (T7).

Screening is evidence for a human decision, not a legal finding. A provider
failure is recorded as `error` and never moves a plot to `low_risk`.
"""

from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx

log = logging.getLogger(__name__)

RESULTS = ("low_risk", "needs_review", "high_risk", "error")


@dataclass(frozen=True)
class ScreeningResult:
    result: str  # one of RESULTS
    provider: str
    dataset_version: str | None = None
    payload: dict[str, Any] = field(default_factory=dict)


class Screener(Protocol):
    name: str

    def screen(self, plot_id: str, geometry: dict[str, Any]) -> ScreeningResult: ...


class StubScreener:
    """Deterministic stand-in for development and tests. NOT evidence.

    The same geometry always gets the same answer. About one plot in ten comes
    back `needs_review` so the review screens have something to show.
    """

    name = "stub"

    def screen(self, plot_id: str, geometry: dict[str, Any]) -> ScreeningResult:
        digest = hashlib.sha256(json.dumps(geometry, sort_keys=True).encode()).hexdigest()
        result = "needs_review" if int(digest[:8], 16) % 10 == 0 else "low_risk"
        return ScreeningResult(
            result=result,
            provider=self.name,
            dataset_version="stub-1",
            payload={"stub": True, "note": "Development stub. Not deforestation evidence."},
        )


# The endpoint, the `x-api-key` header and the request body match Whisp's published
# API document (https://whisp.openforis.org/api/openapi.json), checked 2026-12-11.
WHISP_URL = "https://whisp.openforis.org/api/submit/geojson"
WHISP_RISK_FIELD = "risk_pcrop"  # coffee is a perennial crop in Whisp's risk columns
_WHISP_RISK_MAP = {
    "low": "low_risk",
    "high": "high_risk",
    "more_info_needed": "needs_review",
}


def map_whisp_response(body: Any) -> ScreeningResult:
    """Map a Whisp response to our result. Anything unexpected is `error`.

    Shape checked against Whisp's published API document (api/openapi.json) on 2026-12-11.
    A finished analysis carries `risk_pcrop` and `whisp_processing_metadata.whisp_version`
    in `data.features[].properties`; a queued analysis answers with a token and no features.
    """
    if isinstance(body, dict) and body.get("code") == "analysis_queued":
        return ScreeningResult("error", "whisp", payload={"error": "analysis_queued"})
    try:
        features = body["data"]["features"]
        props = features[0]["properties"]
        raw = str(props[WHISP_RISK_FIELD]).strip().lower()
    except (KeyError, IndexError, TypeError):
        return ScreeningResult("error", "whisp", payload={"error": "unexpected_response", "raw": _clip(body)})
    result = _WHISP_RISK_MAP.get(raw)
    if result is None:
        return ScreeningResult("error", "whisp", payload={"error": "unknown_risk_value", "raw": _clip(body)})
    metadata = props.get("whisp_processing_metadata")
    version = metadata.get("whisp_version") if isinstance(metadata, dict) else None
    clean_version = str(version) if version not in (None, "") else None
    serialized = json.dumps(props, default=str)
    payload: dict[str, Any] = (
        {"properties": props}
        if len(serialized) <= 16_000
        else {"properties_truncated": serialized[:16_000]}
    )
    return ScreeningResult(result, "whisp", dataset_version=clean_version, payload=payload)


def _clip(body: Any, limit: int = 4000) -> str:
    return json.dumps(body, default=str)[:limit]


class WhispScreener:
    name = "whisp"

    def __init__(self, api_key: str, client: httpx.Client | None = None, url: str = WHISP_URL) -> None:
        self._api_key = api_key
        self._client = client or httpx.Client(timeout=60.0)
        self._url = url

    def screen(self, plot_id: str, geometry: dict[str, Any]) -> ScreeningResult:
        # Only the geometry and an opaque plot id leave the system. No farmer data.
        request_body = {
            "type": "FeatureCollection",
            "features": [{"type": "Feature", "properties": {"external_id": plot_id}, "geometry": geometry}],
        }
        try:
            response = self._client.post(self._url, json=request_body, headers={"x-api-key": self._api_key})
            response.raise_for_status()
            return map_whisp_response(response.json())
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("Whisp screening failed for plot %s: %s", plot_id, type(exc).__name__)
            return ScreeningResult("error", self.name, payload={"error": type(exc).__name__})


def get_screener(provider: str, whisp_api_key: str = "", *, strict: bool = False) -> Screener:
    normalized = provider.strip().lower()
    if normalized == "whisp":
        if not whisp_api_key:
            raise RuntimeError("SCREENING_PROVIDER=whisp needs WHISP_API_KEY")
        return WhispScreener(whisp_api_key)
    if normalized != "stub":
        if strict:
            raise RuntimeError(f"Unknown SCREENING_PROVIDER '{provider}'. Expected 'whisp' or 'stub'.")
        log.warning("Unknown SCREENING_PROVIDER '%s'; falling back to development stub.", provider)
    elif strict:
        raise RuntimeError("SCREENING_PROVIDER=stub is not allowed when APP_ENV=production.")
    return StubScreener()


def next_plot_status(current: str, result: str, human_reviewed: bool = False) -> str:
    """Plot status after a screening run.

    - `error` changes nothing: a failed check is never a pass.
    - A status set by a human reviewer is kept, EXCEPT a fresh automated `high_risk`
      alert against a previously cleared `low_risk` plot escalates to `needs_review`
      so new deforestation is never silently ignored.
    """
    if result == "error" or result not in RESULTS:
        return current
    if human_reviewed and current == "low_risk" and result == "high_risk":
        return "needs_review"
    if human_reviewed and current in ("low_risk", "high_risk"):
        return current
    return result


def check_risk_review(current: str, decision: str, note: str | None) -> str | None:
    """Return a refusal reason for a manual review, or None if it may proceed."""
    if decision not in ("low_risk", "high_risk"):
        return "A review decides 'low_risk' or 'high_risk'."
    if current != "needs_review":
        return f"Only plots marked 'needs_review' can be reviewed. This plot is '{current}'."
    if not note or len(note.strip()) < 10:
        return "A review needs a note that explains the decision."
    return None
