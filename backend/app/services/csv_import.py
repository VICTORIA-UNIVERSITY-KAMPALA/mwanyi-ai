"""CSV import of existing farmer and plot lists (P8). Pure parser.

"No consent, no record" (R1) holds for imports too: a row is accepted only if it
carries a granted consent, normally one collected on paper.

Columns (header row required):
  full_name*, phone_e164, preferred_lang, maaif_registration_no, land_tenure,
  labour_declaration, consent_granted*, consent_text_version*, consent_method,
  consent_date*, plot_name, latitude, longitude, area_hectares, coffee_variety
A plot is imported when latitude, longitude and area_hectares are all present.
It is a point plot, so its area must be below 4 ha.
"""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from app.services.geo import validate_plot

REQUIRED_COLUMNS = ("full_name", "consent_granted", "consent_text_version", "consent_date")
MAX_ROWS = 5000
_PHONE_RE = re.compile(r"^\+[1-9][0-9]{7,14}$")
_TRUE = {"yes", "y", "true", "1"}
_FALSE = {"no", "n", "false", "0"}
_TENURES = {"owned", "customary", "leased", "family", "other"}
_VARIETIES = {"robusta", "arabica", "mixed"}
_METHODS = {"read_aloud", "self_read", "paper"}


@dataclass
class ImportRow:
    line: int
    full_name: str
    phone_e164: str | None
    preferred_lang: str
    maaif_registration_no: str | None
    land_tenure: str | None
    labour_declaration: bool | None
    consent_text_version: str
    consent_method: str
    consent_recorded_at: datetime
    plot: dict[str, Any] | None = None  # {plot_name, geometry, area_hectares, coffee_variety}


@dataclass
class ImportParse:
    rows: list[ImportRow] = field(default_factory=list)
    errors: list[dict[str, Any]] = field(default_factory=list)  # {line, error}


def _bool(value: str) -> bool | None:
    v = value.strip().lower()
    if v in _TRUE:
        return True
    if v in _FALSE:
        return False
    return None


def parse_farmer_csv(text: str) -> ImportParse:
    out = ImportParse()
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    header = [h.strip().lower() for h in (reader.fieldnames or [])]
    missing = [c for c in REQUIRED_COLUMNS if c not in header]
    if missing:
        out.errors.append({"line": 1, "error": f"Missing columns: {', '.join(missing)}."})
        return out

    for line, raw in enumerate(reader, start=2):
        if line - 1 > MAX_ROWS:
            out.errors.append({"line": line, "error": f"Too many rows. The limit is {MAX_ROWS}."})
            break
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw.items()}
        if not any(row.values()):
            continue
        problems: list[str] = []

        name = row.get("full_name", "")
        if not name:
            problems.append("full_name is empty")
        phone = row.get("phone_e164") or None
        if phone and not _PHONE_RE.match(phone):
            problems.append("phone_e164 must look like +2567XXXXXXXX")
        tenure = (row.get("land_tenure") or "").lower() or None
        if tenure and tenure not in _TENURES:
            problems.append(f"land_tenure must be one of {', '.join(sorted(_TENURES))}")
        labour = _bool(row.get("labour_declaration", "")) if row.get("labour_declaration") else None

        if _bool(row.get("consent_granted", "")) is not True:
            problems.append("consent_granted is not yes: no consent, no record")
        version = row.get("consent_text_version", "")
        if not version:
            problems.append("consent_text_version is empty")
        method = (row.get("consent_method") or "paper").lower()
        if method not in _METHODS:
            problems.append(f"consent_method must be one of {', '.join(sorted(_METHODS))}")
        consent_at: datetime | None = None
        try:
            consent_at = datetime.fromisoformat(row.get("consent_date", ""))
            if consent_at.tzinfo is None:
                consent_at = consent_at.replace(tzinfo=UTC)
        except ValueError:
            problems.append("consent_date must be an ISO date, such as 2026-11-30")

        plot: dict[str, Any] | None = None
        lat, lon, area = row.get("latitude"), row.get("longitude"), row.get("area_hectares")
        if lat or lon or area:
            variety = (row.get("coffee_variety") or "").lower() or None
            if variety and variety not in _VARIETIES:
                problems.append(f"coffee_variety must be one of {', '.join(sorted(_VARIETIES))}")
            try:
                geometry = {"type": "Point", "coordinates": [float(lon or ""), float(lat or "")]}
                check = validate_plot(geometry, declared_area_ha=float(area or ""))
            except ValueError:
                problems.append("latitude, longitude and area_hectares must all be numbers")
            else:
                if check.ok:
                    plot = {
                        "plot_name": row.get("plot_name") or None,
                        "geometry": check.geometry,
                        "area_hectares": check.area_hectares,
                        "coffee_variety": variety,
                    }
                else:
                    problems.extend(check.errors)

        if problems or consent_at is None:
            out.errors.append({"line": line, "error": "; ".join(problems)})
            continue
        out.rows.append(
            ImportRow(
                line=line,
                full_name=name,
                phone_e164=phone,
                preferred_lang=(row.get("preferred_lang") or "lg").lower(),
                maaif_registration_no=row.get("maaif_registration_no") or None,
                land_tenure=tenure,
                labour_declaration=labour,
                consent_text_version=version,
                consent_method=method,
                consent_recorded_at=consent_at,
                plot=plot,
            )
        )
    return out
