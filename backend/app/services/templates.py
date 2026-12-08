"""Message template catalogue (P3). Receipts are templates, never model output.

A language is used only when its template is `reviewed_by_native_speaker`.
Otherwise the English template is used.
"""

from __future__ import annotations

import json
import os
import string
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

FALLBACK_LANGUAGE = "en"


@dataclass(frozen=True)
class Template:
    key: str
    language: str
    body: str
    reviewed_by_native_speaker: bool


@dataclass(frozen=True)
class RenderedMessage:
    key: str
    body: str
    language: str  # language actually used
    requested_language: str
    fell_back: bool


class TemplateError(Exception):
    pass


def find_templates_file(explicit: str | None = None) -> Path:
    """Locate data/templates/sms.json: TEMPLATES_PATH, then the image, then the repo."""
    here = Path(__file__).resolve()
    candidates = [Path(p) for p in (explicit, os.environ.get("TEMPLATES_PATH")) if p]
    # /app/data in the Docker image (parents[2]), the repo root in a checkout (parents[3]).
    candidates += [parent / "data" / "templates" / "sms.json" for parent in here.parents[2:4]]
    for path in candidates:
        if path.is_file():
            return path
    raise FileNotFoundError("data/templates/sms.json not found. Set TEMPLATES_PATH.")


def load_templates_file(path: str | Path | None = None) -> dict[str, Any]:
    file = Path(path) if path else find_templates_file()
    return json.loads(file.read_text(encoding="utf-8"))


class Catalogue:
    def __init__(
        self, templates: Iterable[Template], labels: Mapping[str, Mapping[str, str]] | None = None
    ) -> None:
        self._templates = {(t.key, t.language): t for t in templates}
        self._labels = {lang: dict(values) for lang, values in (labels or {}).items()}

    @classmethod
    def from_data(cls, data: Mapping[str, Any]) -> Catalogue:
        templates = [
            Template(
                key=t["key"],
                language=t["language"],
                body=t["body"],
                reviewed_by_native_speaker=bool(t.get("reviewed_by_native_speaker", False)),
            )
            for t in data.get("templates", [])
        ]
        return cls(templates, data.get("labels"))

    @classmethod
    def from_file(cls, path: str | Path | None = None) -> Catalogue:
        return cls.from_data(load_templates_file(path))

    def resolve(self, key: str, language: str) -> Template:
        wanted = self._templates.get((key, language))
        if wanted is not None and wanted.reviewed_by_native_speaker:
            return wanted
        fallback = self._templates.get((key, FALLBACK_LANGUAGE))
        if fallback is None:
            raise TemplateError(f"No '{FALLBACK_LANGUAGE}' template for '{key}'.")
        return fallback

    def label(self, value: str, language: str) -> str:
        """Display name of a coded value. Falls back to English, then to the code."""
        for lang in (language, FALLBACK_LANGUAGE):
            text = self._labels.get(lang, {}).get(value)
            if text:
                return text
        return value.replace("_", " ")

    def render(self, key: str, language: str, params: Mapping[str, Any]) -> RenderedMessage:
        template = self.resolve(key, language)
        needed = {name for _, name, _, _ in string.Formatter().parse(template.body) if name}
        missing = needed - set(params)
        if missing:
            raise TemplateError(f"Template '{key}' is missing values: {', '.join(sorted(missing))}.")
        return RenderedMessage(
            key=key,
            body=template.body.format(**{name: params[name] for name in needed}),
            language=template.language,
            requested_language=language,
            fell_back=template.language != language,
        )


def format_ugx(amount: Decimal | float | int) -> str:
    return f"{Decimal(str(amount)).quantize(Decimal(1)):,}"


def format_kg(weight: Decimal | float | int) -> str:
    return f"{Decimal(str(weight)).quantize(Decimal('0.1'))}"


def render_receipt_sms(
    catalogue: Catalogue,
    language: str,
    *,
    receipt_code: str,
    net_weight_kg: Decimal | float,
    coffee_form: str,
    clerk_grade: str,
    total_paid_ugx: Decimal | float | None,
) -> RenderedMessage:
    """Render the receipt SMS. Takes receipt facts only: no name, phone or ID."""
    key = "receipt" if total_paid_ugx is not None else "receipt_no_amount"
    used_language = catalogue.resolve(key, language).language
    params: dict[str, Any] = {
        "weight_kg": format_kg(net_weight_kg),
        "coffee_form": catalogue.label(coffee_form, used_language),
        "grade": catalogue.label(clerk_grade, used_language),
        "receipt_code": receipt_code,
    }
    if total_paid_ugx is not None:
        params["amount_ugx"] = format_ugx(total_paid_ugx)
    return catalogue.render(key, language, params)
