"""One AI interface with a deterministic fallback (T8).

Rules from docs/TECH_STACK.md:
- The app works with no key set: `StubAI` is used when GEMINI_API_KEY is empty.
- Responses are structured JSON validated against a schema. Invalid output is discarded.
- No farmer name, phone or ID is sent to an AI provider. The engine methods take
  a photo and coded context only, so there is nowhere to put one.
- Chemical products come only from the approved list passed in.
- A diagnosis below the confidence threshold becomes "show this to your agronomist".

The model classifies. The words a farmer hears are fixed text in ACTION_STEPS,
not model output, so a model cannot slip an unapproved product into the advice.
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
from collections.abc import Iterable
from typing import Any, Literal, Protocol

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

log = logging.getLogger(__name__)

DEFAULT_CONFIDENCE_THRESHOLD = 0.6
REFER_MESSAGE = "Show this to your agronomist."
ADVISORY_LABEL = "Advisory only. Not a substitute for an agronomist's inspection."

Condition = Literal[
    "coffee_leaf_rust", "coffee_berry_disease", "black_coffee_twig_borer", "healthy", "unknown"
]
Severity = Literal["none", "low", "moderate", "high"]

# Cultural and organic measures only. English only: other languages need a
# native-speaker review like the SMS templates.
# TO REVIEW: the partner's agronomist must confirm this text before field use.
ACTION_STEPS: dict[str, list[str]] = {
    "coffee_leaf_rust": [
        "Prune and open the canopy so air moves through the trees.",
        "Remove badly affected leaves and keep the ground under the trees clean.",
        "Keep shade moderate and feed the trees so they stay strong.",
        "Tell your agronomist. They decide whether any treatment is needed.",
    ],
    "coffee_berry_disease": [
        "Pick off affected and mummified berries and take them out of the garden.",
        "Prune to let light and air into the tree.",
        "Harvest ripe cherry promptly and do not leave berries on the tree after the season.",
        "Tell your agronomist. They decide whether any treatment is needed.",
    ],
    "black_coffee_twig_borer": [
        "Cut off wilting and dead twigs below the entry hole.",
        "Burn the cut twigs away from the garden. Do not leave them on the ground.",
        "Check shade trees and nearby plants for the same damage.",
        "Tell your agronomist. They decide whether any treatment is needed.",
    ],
    "healthy": ["No sign of the three screened conditions. Keep checking your trees."],
    "unknown": [REFER_MESSAGE],
}


# --- Raw model output: strict schemas ---------------------------------------


class RawDefectScan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    unripe_pct: float = Field(ge=0, le=100)
    black_pct: float = Field(ge=0, le=100)
    insect_damaged_pct: float = Field(ge=0, le=100)
    foreign_matter_pct: float = Field(ge=0, le=100)
    confidence: float = Field(ge=0, le=1)


class RawDiagnosis(BaseModel):
    model_config = ConfigDict(extra="forbid")
    condition: Condition
    severity: Severity
    confidence: float = Field(ge=0, le=1)
    suggested_products: list[str] = Field(default_factory=list, max_length=10)


# --- Results handed to the rest of the app ----------------------------------


class DefectScanResult(BaseModel):
    defects: dict[str, float]  # unripe, black, insect_damaged, foreign_matter (percent)
    defect_pct: float
    confidence: float
    model: str
    advisory: str = ADVISORY_LABEL


class PlantDiagnosis(BaseModel):
    condition: Condition
    severity: Severity
    confidence: float
    refer_to_agronomist: bool
    action_steps: list[str]
    products: list[str]
    model: str
    advisory: str = ADVISORY_LABEL

    @property
    def recommendation_text(self) -> str:
        lines = list(self.action_steps)
        if self.products:
            lines.append("Approved products: " + ", ".join(self.products) + ".")
        lines.append(self.advisory)
        return "\n".join(lines)


def finalize_defect_scan(raw: Any, model: str) -> DefectScanResult | None:
    """Validate raw model output. Returns None (discard) if it does not fit the schema."""
    try:
        parsed = RawDefectScan.model_validate(raw)
    except ValidationError:
        return None
    defects = {
        "unripe": parsed.unripe_pct,
        "black": parsed.black_pct,
        "insect_damaged": parsed.insect_damaged_pct,
        "foreign_matter": parsed.foreign_matter_pct,
    }
    total = round(sum(defects.values()), 2)
    if total > 100.0:
        return None
    return DefectScanResult(defects=defects, defect_pct=total, confidence=parsed.confidence, model=model)


def filter_products(suggested: Iterable[str], approved: Iterable[str]) -> list[str]:
    """Keep only products on the approved list. Returns the approved spelling."""
    allowed = {name.strip().casefold(): name.strip() for name in approved if name and name.strip()}
    kept: list[str] = []
    for name in suggested:
        match = allowed.get(str(name).strip().casefold())
        if match and match not in kept:
            kept.append(match)
    return kept


def finalize_diagnosis(
    raw: Any,
    model: str,
    approved_products: Iterable[str] = (),
    threshold: float = DEFAULT_CONFIDENCE_THRESHOLD,
) -> PlantDiagnosis | None:
    """Validate raw model output and apply the safety rules. None means discard."""
    try:
        parsed = RawDiagnosis.model_validate(raw)
    except ValidationError:
        return None
    refer = parsed.confidence < threshold or parsed.condition == "unknown"
    if refer:
        steps, products = [REFER_MESSAGE], []
    else:
        steps = list(ACTION_STEPS[parsed.condition])
        products = (
            []
            if parsed.condition == "healthy"
            else filter_products(parsed.suggested_products, approved_products)
        )
    return PlantDiagnosis(
        condition=parsed.condition,
        severity=parsed.severity,
        confidence=parsed.confidence,
        refer_to_agronomist=refer,
        action_steps=steps,
        products=products,
        model=model,
    )


# Clerk grade against the advisory scan. DEFAULTS ARE PLACEHOLDERS for the
# manager flag (T1). The scan never changes a grade or a payout.
DISAGREEMENT_MAX_DEFECT_PCT = {"premium": 8.0, "faq": 20.0}


def grade_disagreement(
    clerk_grade: str,
    ai_defect_pct: float | None,
    ai_confidence: float | None,
    threshold: float = DEFAULT_CONFIDENCE_THRESHOLD,
) -> bool:
    """True when a confident scan sees far more defects than the clerk's grade allows."""
    if ai_defect_pct is None or ai_confidence is None or ai_confidence < threshold:
        return False
    limit = DISAGREEMENT_MAX_DEFECT_PCT.get(clerk_grade)
    return limit is not None and float(ai_defect_pct) > limit


# --- Prompts: built from coded context only ---------------------------------


def build_defect_prompt(coffee_form: str) -> str:
    return (
        f"The photo shows a sample tray of coffee in the form '{coffee_form}'. Estimate the share of the "
        "sample, in percent, that is unripe, black, insect-damaged, and foreign matter. Give your confidence "
        "from 0 to 1. Answer with JSON only."
    )


def build_diagnosis_prompt(approved_products: Iterable[str]) -> str:
    approved = sorted({p.strip() for p in approved_products if p and p.strip()})
    product_rule = (
        "If a product would help, choose only from this approved list: " + ", ".join(approved) + "."
        if approved
        else "Do not name any chemical product. Leave suggested_products empty."
    )
    return (
        "The photo shows coffee leaves, stems or berries. Decide whether it shows Coffee Leaf Rust, Coffee "
        "Berry Disease, Black Coffee Twig Borer damage, a healthy plant, or something you cannot identify "
        "(unknown). Give a severity and your confidence from 0 to 1. "
        + product_rule
        + " Answer with JSON only."
    )


class AIEngine(Protocol):
    model_name: str

    def scan_defects(self, image: bytes, coffee_form: str) -> DefectScanResult | None: ...

    def diagnose_plant(
        self,
        image: bytes,
        approved_products: Iterable[str] = (),
        threshold: float = DEFAULT_CONFIDENCE_THRESHOLD,
    ) -> PlantDiagnosis | None: ...


class StubAI:
    """Deterministic engine for development and tests. The same photo gives the same answer."""

    model_name = "stub"

    @staticmethod
    def _bytes(image: bytes) -> bytes:
        return hashlib.sha256(image).digest()

    def scan_defects(self, image: bytes, coffee_form: str) -> DefectScanResult | None:
        d = self._bytes(image)
        raw = {
            "unripe_pct": d[0] % 12,
            "black_pct": d[1] % 6,
            "insect_damaged_pct": d[2] % 5,
            "foreign_matter_pct": d[3] % 3,
            "confidence": round(0.5 + (d[4] % 50) / 100, 2),
        }
        return finalize_defect_scan(raw, self.model_name)

    def diagnose_plant(
        self,
        image: bytes,
        approved_products: Iterable[str] = (),
        threshold: float = DEFAULT_CONFIDENCE_THRESHOLD,
    ) -> PlantDiagnosis | None:
        d = self._bytes(image)
        conditions = ["coffee_leaf_rust", "coffee_berry_disease", "black_coffee_twig_borer", "healthy"]
        condition = conditions[d[0] % len(conditions)]
        raw = {
            "condition": condition,
            "severity": "none" if condition == "healthy" else ["low", "moderate", "high"][d[1] % 3],
            "confidence": round(0.4 + (d[2] % 60) / 100, 2),
            "suggested_products": [],
        }
        return finalize_diagnosis(raw, self.model_name, approved_products, threshold)


# UNVERIFIED: confirm against the Gemini API docs before go-live: the REST path,
# the `x-goog-api-key` header, and the `responseMimeType` / `responseSchema`
# generation settings. Model IDs come from the environment, never from code.
GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"

_DEFECT_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "unripe_pct": {"type": "NUMBER"},
        "black_pct": {"type": "NUMBER"},
        "insect_damaged_pct": {"type": "NUMBER"},
        "foreign_matter_pct": {"type": "NUMBER"},
        "confidence": {"type": "NUMBER"},
    },
    "required": ["unripe_pct", "black_pct", "insect_damaged_pct", "foreign_matter_pct", "confidence"],
}
_DIAGNOSIS_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "condition": {
            "type": "STRING",
            "enum": [
                "coffee_leaf_rust",
                "coffee_berry_disease",
                "black_coffee_twig_borer",
                "healthy",
                "unknown",
            ],
        },
        "severity": {"type": "STRING", "enum": ["none", "low", "moderate", "high"]},
        "confidence": {"type": "NUMBER"},
        "suggested_products": {"type": "ARRAY", "items": {"type": "STRING"}},
    },
    "required": ["condition", "severity", "confidence"],
}


class GeminiAI:
    def __init__(
        self,
        api_key: str,
        vision_model: str,
        client: httpx.Client | None = None,
        base_url: str = GEMINI_BASE_URL,
    ) -> None:
        if not vision_model:
            raise RuntimeError("GEMINI_MODEL_VISION must be set when GEMINI_API_KEY is set")
        self._api_key = api_key
        self.model_name = vision_model
        self._client = client or httpx.Client(timeout=45.0)
        self._base_url = base_url

    def _generate(self, image: bytes, prompt: str, schema: dict[str, Any]) -> Any:
        """Send one photo and one prompt. Returns parsed JSON, or None on any failure."""
        body = {
            "contents": [
                {
                    "parts": [
                        {
                            "inline_data": {
                                "mime_type": "image/jpeg",
                                "data": base64.b64encode(image).decode(),
                            }
                        },
                        {"text": prompt},
                    ]
                }
            ],
            "generationConfig": {"responseMimeType": "application/json", "responseSchema": schema},
        }
        try:
            response = self._client.post(
                f"{self._base_url}/models/{self.model_name}:generateContent",
                json=body,
                headers={"x-goog-api-key": self._api_key},
            )
            response.raise_for_status()
            text = response.json()["candidates"][0]["content"]["parts"][0]["text"]
            return json.loads(text)
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
            log.warning("Gemini call failed: %s", type(exc).__name__)
            return None

    def scan_defects(self, image: bytes, coffee_form: str) -> DefectScanResult | None:
        raw = self._generate(image, build_defect_prompt(coffee_form), _DEFECT_SCHEMA)
        return finalize_defect_scan(raw, self.model_name)

    def diagnose_plant(
        self,
        image: bytes,
        approved_products: Iterable[str] = (),
        threshold: float = DEFAULT_CONFIDENCE_THRESHOLD,
    ) -> PlantDiagnosis | None:
        approved = list(approved_products)
        raw = self._generate(image, build_diagnosis_prompt(approved), _DIAGNOSIS_SCHEMA)
        return finalize_diagnosis(raw, self.model_name, approved, threshold)


def get_ai_engine(api_key: str = "", vision_model: str = "") -> AIEngine:
    if not api_key:
        return StubAI()
    return GeminiAI(api_key, vision_model)
