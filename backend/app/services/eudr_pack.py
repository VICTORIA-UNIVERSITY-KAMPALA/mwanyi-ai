"""EUDR evidence pack builder (feature 3). Pure: plain data in, zip bytes out.

Files: plots.geojson, chain_of_custody.csv, screening_report.json, legality.csv,
manifest.json (SHA-256 of each file). Built only for a segregated lot whose whole
lineage is segregated and whose plots are all `low_risk`.

The pack never contains a national ID or a phone number.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import zipfile
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any

from app.services.lots import SEGREGATED

COORD_DECIMALS = 6
PRODUCER_COUNTRY = "UG"
COMMODITY_HS_CODE = "0901"
DEFORESTATION_CUTOFF_DATE = "2020-12-31"
STUB_WARNING = "Screening by the 'stub' provider is a development placeholder and is not evidence."
_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


class PackRefused(Exception):
    """The pack cannot be issued. The message says why."""


@dataclass(frozen=True)
class PackLot:
    lot_code: str
    stage: str
    coffee_form: str
    eudr_stream: str
    status: str
    input_weight_kg: Decimal
    output_weight_kg: Decimal | None
    org_name: str
    country_code: str = PRODUCER_COUNTRY
    maaif_license_no: str | None = None


@dataclass(frozen=True)
class PackPlot:
    plot_id: str
    farmer_id: str
    producer_name: str
    production_place: str
    geometry: dict[str, Any]
    area_hectares: Decimal
    risk_status: str
    screening_provider: str | None = None
    screening_dataset_version: str | None = None
    screening_result: str | None = None
    screening_checked_at: str | None = None
    reviewed: bool = False
    review_note: str | None = None
    overlap_flag: bool = False


@dataclass(frozen=True)
class PackFarmer:
    farmer_id: str
    full_name: str
    maaif_registration_no: str | None
    land_tenure: str | None
    labour_declaration: bool | None
    consent_granted: bool
    consent_text_version: str | None
    consent_recorded_at: str | None


@dataclass(frozen=True)
class CustodyRow:
    kind: str  # "receipt" | "lot_transfer"
    source_code: str
    into_lot_code: str
    weight_kg: Decimal
    coffee_form: str
    eudr_stream: str
    recorded_at: str
    farmer_id: str = ""
    plot_id: str = ""


@dataclass(frozen=True)
class EvidencePack:
    zip_bytes: bytes
    manifest: dict[str, Any]
    manifest_sha256: str
    plot_count: int
    total_weight_kg: Decimal
    files: dict[str, bytes]


def _round_coords(value: Any) -> Any:
    if isinstance(value, (list, tuple)):
        if value and all(isinstance(v, (int, float)) for v in value):
            return [round(float(v), COORD_DECIMALS) for v in value[:2]]
        return [_round_coords(v) for v in value]
    return value


def _json_bytes(obj: Any) -> bytes:
    return (json.dumps(obj, indent=2, sort_keys=True, ensure_ascii=False, default=str) + "\n").encode("utf-8")


def _safe_csv_cell(value: Any) -> Any:
    """Neutralize spreadsheet formula injection (CWE-1236) in exported CSV cells."""
    if value is None:
        return ""
    if isinstance(value, str) and value.startswith(_CSV_FORMULA_PREFIXES):
        return "'" + value
    return value


def _csv_bytes(header: Sequence[str], rows: Sequence[Sequence[Any]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(header)
    for row in rows:
        writer.writerow([_safe_csv_cell(v) for v in row])
    return buf.getvalue().encode("utf-8")


def build_plots_geojson(
    plots: Sequence[PackPlot], *, country_code: str = PRODUCER_COUNTRY
) -> dict[str, Any]:
    """FeatureCollection in the shape of the EU Information System file description."""
    features = []
    for plot in sorted(plots, key=lambda p: p.plot_id):
        gtype = plot.geometry.get("type")
        if gtype not in ("Point", "Polygon"):
            raise PackRefused(f"Plot {plot.plot_id} has an unsupported geometry type.")
        props: dict[str, Any] = {
            "ProducerName": plot.producer_name,
            "ProducerCountry": country_code,
            "ProductionPlace": plot.production_place,
        }
        if gtype == "Point":
            props["Area"] = float(plot.area_hectares)  # hectares
        features.append(
            {
                "type": "Feature",
                "properties": props,
                "geometry": {"type": gtype, "coordinates": _round_coords(plot.geometry["coordinates"])},
            }
        )
    return {"type": "FeatureCollection", "features": features}


def check_pack_allowed(
    lot: PackLot,
    plots: Sequence[PackPlot],
    custody: Sequence[CustodyRow],
    farmers: Sequence[PackFarmer] = (),
    *,
    allow_stub_screening: bool = True,
) -> None:
    if lot.eudr_stream != SEGREGATED:
        raise PackRefused(
            f"Lot {lot.lot_code} is in the conventional stream. Evidence packs are issued only for "
            "segregated lots."
        )
    if lot.status not in ("closed", "shipped"):
        raise PackRefused(f"Lot {lot.lot_code} is still open. Close it before issuing a pack.")
    if not custody:
        raise PackRefused(f"Lot {lot.lot_code} has no inputs.")
    mixed = [row.source_code for row in custody if row.eudr_stream != SEGREGATED]
    if mixed:
        raise PackRefused(
            f"Lot {lot.lot_code} has conventional inputs in its lineage: {', '.join(sorted(mixed))}."
        )
    if not plots:
        raise PackRefused(f"Lot {lot.lot_code} has no mapped plots in its lineage.")
    not_low = [p.plot_id for p in plots if p.risk_status != "low_risk"]
    if not_low:
        raise PackRefused(f"These plots are no longer 'low_risk': {', '.join(sorted(not_low))}.")
    overlapping = [p.plot_id for p in plots if p.overlap_flag]
    if overlapping:
        raise PackRefused(
            f"These plots have unresolved overlaps and need review: {', '.join(sorted(overlapping))}."
        )
    if not allow_stub_screening:
        stubbed = [p.plot_id for p in plots if p.screening_provider in (None, "", "stub")]
        if stubbed:
            raise PackRefused(
                f"These plots lack real deforestation screening evidence: {', '.join(sorted(stubbed))}."
            )
    unplotted = [row.source_code for row in custody if row.kind == "receipt" and not row.plot_id]
    if unplotted:
        raise PackRefused(f"These receipts have no plot: {', '.join(sorted(unplotted))}.")
    plot_ids = {p.plot_id for p in plots}
    missing_plots = [
        row.source_code for row in custody if row.kind == "receipt" and row.plot_id not in plot_ids
    ]
    if missing_plots:
        raise PackRefused(f"These receipts reference missing plots: {', '.join(sorted(missing_plots))}.")
    if farmers:
        without_consent = [f.farmer_id for f in farmers if not f.consent_granted]
        if without_consent:
            raise PackRefused(
                "These farmers have withdrawn or missing consent and cannot be exported: "
                f"{', '.join(sorted(without_consent))}."
            )


def build_evidence_pack(
    lot: PackLot,
    plots: Sequence[PackPlot],
    farmers: Sequence[PackFarmer],
    custody: Sequence[CustodyRow],
    issued_at: datetime,
    *,
    allow_stub_screening: bool = True,
) -> EvidencePack:
    check_pack_allowed(lot, plots, custody, farmers, allow_stub_screening=allow_stub_screening)

    warnings: list[str] = []
    if any(p.screening_provider in (None, "", "stub") for p in plots):
        warnings.append(STUB_WARNING)

    screening = {
        "lot_code": lot.lot_code,
        "deforestation_cutoff_date": DEFORESTATION_CUTOFF_DATE,
        "note": "Risk screening with stored evidence. It supports a human decision, not a legal finding.",
        "warnings": warnings,
        "plots": [
            {
                "plot_id": p.plot_id,
                "provider": p.screening_provider,
                "dataset_version": p.screening_dataset_version,
                "result": p.screening_result,
                "checked_at": p.screening_checked_at,
                "risk_status": p.risk_status,
                "reviewed_by_person": p.reviewed,
                "review_note": p.review_note,
            }
            for p in sorted(plots, key=lambda p: p.plot_id)
        ],
    }
    custody_rows = [
        [
            r.kind,
            r.source_code,
            r.into_lot_code,
            f"{Decimal(r.weight_kg):.2f}",
            r.coffee_form,
            r.eudr_stream,
            r.recorded_at,
            r.farmer_id,
            r.plot_id,
        ]
        for r in sorted(
            custody,
            key=lambda r: (
                r.into_lot_code,
                r.kind,
                r.source_code,
                r.recorded_at,
                f"{Decimal(r.weight_kg):.2f}",
            ),
        )
    ]
    legality_rows = [
        [
            f.farmer_id,
            f.full_name,
            f.maaif_registration_no,
            f.land_tenure,
            "" if f.labour_declaration is None else ("yes" if f.labour_declaration else "no"),
            "yes" if f.consent_granted else "no",
            f.consent_text_version,
            f.consent_recorded_at,
        ]
        for f in sorted(farmers, key=lambda f: f.farmer_id)
    ]

    files: dict[str, bytes] = {
        "plots.geojson": _json_bytes(build_plots_geojson(plots, country_code=lot.country_code)),
        "chain_of_custody.csv": _csv_bytes(
            [
                "kind",
                "source_code",
                "into_lot_code",
                "weight_kg",
                "coffee_form",
                "eudr_stream",
                "recorded_at",
                "farmer_id",
                "plot_id",
            ],
            custody_rows,
        ),
        "screening_report.json": _json_bytes(screening),
        "legality.csv": _csv_bytes(
            [
                "farmer_id",
                "producer_name",
                "maaif_registration_no",
                "land_tenure",
                "labour_declaration_no_forced_or_child_labour",
                "consent_granted",
                "consent_text_version",
                "consent_recorded_at",
            ],
            legality_rows,
        ),
    }
    total_weight = lot.output_weight_kg if lot.output_weight_kg is not None else lot.input_weight_kg
    manifest = {
        "pack_format": 1,
        "issued_at": issued_at.isoformat(),
        "organization": lot.org_name,
        "country_code": lot.country_code,
        "maaif_license_no": lot.maaif_license_no,
        "commodity_hs_code": COMMODITY_HS_CODE,
        "deforestation_cutoff_date": DEFORESTATION_CUTOFF_DATE,
        "lot": {
            "lot_code": lot.lot_code,
            "stage": lot.stage,
            "coffee_form": lot.coffee_form,
            "eudr_stream": lot.eudr_stream,
            "input_weight_kg": f"{Decimal(lot.input_weight_kg):.2f}",
            "output_weight_kg": None
            if lot.output_weight_kg is None
            else f"{Decimal(lot.output_weight_kg):.2f}",
        },
        "plot_count": len(plots),
        "warnings": warnings,
        "files": [
            {"name": name, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}
            for name, data in sorted(files.items())
        ],
    }
    manifest_bytes = _json_bytes(manifest)
    files["manifest.json"] = manifest_bytes

    stamp = (
        issued_at.year,
        issued_at.month,
        issued_at.day,
        issued_at.hour,
        issued_at.minute,
        issued_at.second,
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name in sorted(files):
            info = zipfile.ZipInfo(name, date_time=stamp)
            info.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(info, files[name])
    return EvidencePack(
        zip_bytes=buf.getvalue(),
        manifest=manifest,
        manifest_sha256=hashlib.sha256(manifest_bytes).hexdigest(),
        plot_count=len(plots),
        total_weight_kg=Decimal(total_weight),
        files=files,
    )
