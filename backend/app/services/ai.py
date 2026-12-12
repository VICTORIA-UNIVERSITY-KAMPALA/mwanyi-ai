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
from collections.abc import Iterable, Mapping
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
            lines.append(
                "Approved products: "
                + ", ".join(self.products)
                + ". Confirm dosage, PPE and pre-harvest interval with your agronomist."
            )
        lines.append(self.advisory)
        return "\n".join(lines)


class CopilotAnswer(BaseModel):
    answer: str
    model: str
    advisory: str = ADVISORY_LABEL

    @property
    def recommendation_text(self) -> str:
        return f"{self.answer.strip()}\n{self.advisory}"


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


ApprovedCatalog = Iterable[str] | Mapping[str, Iterable[str]]


def _products_for_condition(approved: ApprovedCatalog, condition: str | None = None) -> list[str]:
    if isinstance(approved, Mapping):
        if condition is None:
            seen: list[str] = []
            for items in approved.values():
                for item in items:
                    if item and item.strip() and item.strip() not in seen:
                        seen.append(item.strip())
            return seen
        return [str(p).strip() for p in approved.get(condition, ()) if p and str(p).strip()]
    return [str(p).strip() for p in approved if p and str(p).strip()]


def filter_products(
    suggested: Iterable[str], approved: ApprovedCatalog, *, condition: str | None = None
) -> list[str]:
    """Keep only products on the approved list (scoped per condition when a mapping is supplied)."""
    allowed = {name.casefold(): name for name in _products_for_condition(approved, condition)}
    kept: list[str] = []
    for name in suggested:
        match = allowed.get(str(name).strip().casefold())
        if match and match not in kept:
            kept.append(match)
    return kept


def finalize_diagnosis(
    raw: Any,
    model: str,
    approved_products: ApprovedCatalog = (),
    threshold: float = DEFAULT_CONFIDENCE_THRESHOLD,
) -> PlantDiagnosis | None:
    """Validate raw model output and apply the safety rules. None means discard."""
    try:
        parsed = RawDiagnosis.model_validate(raw)
    except ValidationError:
        return None
    # Reject contradictory condition/severity hallucinations.
    if parsed.condition == "healthy" and parsed.severity != "none":
        return None
    if parsed.condition not in ("healthy", "unknown") and parsed.severity == "none":
        return None
    refer = parsed.confidence < threshold or parsed.condition == "unknown"
    if refer:
        steps, products = [REFER_MESSAGE], []
    else:
        steps = list(ACTION_STEPS[parsed.condition])
        products = (
            []
            if parsed.condition == "healthy"
            else filter_products(parsed.suggested_products, approved_products, condition=parsed.condition)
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


def build_diagnosis_prompt(approved_products: ApprovedCatalog) -> str:
    approved = sorted(set(_products_for_condition(approved_products)))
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


def build_copilot_prompt(question: str, context: Mapping[str, Any] | None = None) -> str:
    """Build an agronomy Q&A prompt using coded agricultural context only (zero farmer PII)."""
    safe_ctx = []
    if context:
        for key in ("coffee_variety", "district", "coffee_form", "recent_defect_pct", "indicative_prices"):
            if context.get(key) is not None:
                safe_ctx.append(f"{key}={context[key]}")
    ctx_line = ("Context: " + "; ".join(safe_ctx) + "\n") if safe_ctx else ""
    return (
        "You are a practical Ugandan coffee agronomy and post-harvest helper. "
        "Give concise, plain-language advice in English (4-6 short sentences). "
        "Never recommend unapproved chemical sprays, dosages, or banned pesticides; "
        "focus on cultural practices, harvesting, drying moisture targets (14% kiboko, 13% parchment, "
        "12.5% green), and advise consulting the co-op agronomist for chemical treatments.\n"
        f"{ctx_line}Question: {question.strip()[:1500]}"
    )


class AIEngine(Protocol):
    model_name: str

    def scan_defects(self, image: bytes, coffee_form: str) -> DefectScanResult | None: ...

    def diagnose_plant(
        self,
        image: bytes,
        approved_products: ApprovedCatalog = (),
        threshold: float = DEFAULT_CONFIDENCE_THRESHOLD,
    ) -> PlantDiagnosis | None: ...

    def answer_question(
        self,
        question: str,
        context: Mapping[str, Any] | None = None,
    ) -> CopilotAnswer | None: ...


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
        approved_products: ApprovedCatalog = (),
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

    def answer_question(
        self,
        question: str,
        context: Mapping[str, Any] | None = None,
    ) -> CopilotAnswer | None:
        q = question.strip().lower()
        if not q:
            return None
        if any(w in q for w in ("dry", "moisture", "mould", "mold", "tarp", "kiboko")):
            text = (
                "Dry coffee on raised beds or clean tarpaulins, never bare soil. Turn the cherries often "
                "and cover them before rain or night dew. Target 14% moisture for kiboko and 13% for "
                "parchment before storing in clean bags off the floor."
            )
        elif any(w in q for w in ("rust", "leaf", "spot", "berry", "borer", "twig", "pest", "disease")):
            text = (
                "Prune dense canopy so air and light reach the branches, remove heavily affected leaves "
                "or wilted twigs, and burn cut twigs away from the garden. Show a clear photo or sample "
                "to your co-op agronomist before applying any treatment."
            )
        elif any(w in q for w in ("price", "sell", "market", "grade", "buy")):
            text = (
                "Pick only fully ripe red cherries and separate floaters or black beans before drying to "
                "protect your grade. Check the public indicative price board and your collection center's "
                "posted prices before delivery."
            )
        else:
            text = (
                "Keep coffee trees well mulched, prune suckers and dead wood after harvest, and pick only "
                "ripe red cherries. For site-specific fertiliser or spray questions, check with your co-op "
                "agronomist."
            )
        return CopilotAnswer(answer=text, model=self.model_name)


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
        text_model: str = "",
        client: httpx.Client | None = None,
        base_url: str = GEMINI_BASE_URL,
    ) -> None:
        if not vision_model:
            raise RuntimeError("GEMINI_MODEL_VISION must be set when GEMINI_API_KEY is set")
        self._api_key = api_key
        self.model_name = vision_model
        self.text_model = text_model or vision_model
        self._client = client or httpx.Client(timeout=45.0)
        self._base_url = base_url

    @staticmethod
    def _extract_text(payload: Any) -> str | None:
        parts = payload["candidates"][0]["content"]["parts"]
        # Gemini 2.5+ thinking models emit parts with `thought: true` before the answer text.
        for part in parts:
            if isinstance(part, dict) and not part.get("thought") and isinstance(part.get("text"), str):
                return part["text"]
        return None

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
            text = self._extract_text(response.json())
            return json.loads(text) if text is not None else None
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
            log.warning("Gemini call failed: %s", type(exc).__name__)
            return None

    def scan_defects(self, image: bytes, coffee_form: str) -> DefectScanResult | None:
        raw = self._generate(image, build_defect_prompt(coffee_form), _DEFECT_SCHEMA)
        return finalize_defect_scan(raw, self.model_name)

    def diagnose_plant(
        self,
        image: bytes,
        approved_products: ApprovedCatalog = (),
        threshold: float = DEFAULT_CONFIDENCE_THRESHOLD,
    ) -> PlantDiagnosis | None:
        raw = self._generate(image, build_diagnosis_prompt(approved_products), _DIAGNOSIS_SCHEMA)
        return finalize_diagnosis(raw, self.model_name, approved_products, threshold)

    def answer_question(
        self,
        question: str,
        context: Mapping[str, Any] | None = None,
    ) -> CopilotAnswer | None:
        if not question or not question.strip():
            return None
        body = {
            "contents": [{"parts": [{"text": build_copilot_prompt(question, context)}]}],
            "generationConfig": {"maxOutputTokens": 400, "temperature": 0.3},
        }
        try:
            response = self._client.post(
                f"{self._base_url}/models/{self.text_model}:generateContent",
                json=body,
                headers={"x-goog-api-key": self._api_key},
            )
            response.raise_for_status()
            text = self._extract_text(response.json())
            if not text or not text.strip():
                return None
            return CopilotAnswer(answer=text.strip()[:2000], model=self.text_model)
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
            log.warning("Gemini copilot call failed: %s", type(exc).__name__)
            return None


def get_ai_engine(api_key: str = "", vision_model: str = "", text_model: str = "") -> AIEngine:
    if not api_key:
        return StubAI()
    return GeminiAI(api_key, vision_model, text_model)
