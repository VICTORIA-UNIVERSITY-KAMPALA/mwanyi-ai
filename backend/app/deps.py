"""Provider wiring from settings, and small helpers the routers share."""

from __future__ import annotations

import json
import logging
import uuid
from functools import lru_cache
from typing import Any

from geoalchemy2.shape import from_shape, to_shape
from shapely.geometry import shape
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models, schemas
from app.config import get_settings
from app.services import ai, lots, screening, sms, storage, templates
from app.services.geo import to_geojson

log = logging.getLogger(__name__)


@lru_cache
def get_storage() -> storage.Storage:
    s = get_settings()
    return storage.get_storage(
        s.s3_endpoint, s.s3_bucket, s.s3_access_key, s.s3_secret_key, s.local_storage_dir
    )


@lru_cache
def get_sms_provider() -> sms.SmsProvider:
    s = get_settings()
    return sms.get_sms_provider(
        s.sms_provider,
        s.africastalking_api_key,
        s.africastalking_username,
        s.africastalking_sender_id,
        strict=s.is_production,
        allowed_prefixes=s.sms_prefixes,
    )


@lru_cache
def get_screener() -> screening.Screener:
    s = get_settings()
    return screening.get_screener(s.screening_provider, s.whisp_api_key, strict=s.is_production)


@lru_cache
def get_ai_engine() -> ai.AIEngine:
    s = get_settings()
    return ai.get_ai_engine(s.gemini_api_key, s.gemini_model_vision, s.gemini_model_text)


@lru_cache
def get_outturn_ranges() -> dict[tuple[str, str], tuple[float, float]]:
    return lots.parse_outturn_ranges(get_settings().outturn_ranges)


@lru_cache
def _labels() -> dict[str, dict[str, str]]:
    try:
        return templates.load_templates_file().get("labels", {})
    except FileNotFoundError:
        return {}


def load_catalogue(db: Session) -> templates.Catalogue:
    """Templates come from the message_templates table (seeded from data/templates/sms.json)."""
    rows = db.scalars(select(models.MessageTemplate)).all()
    return templates.Catalogue(
        [templates.Template(r.key, r.language, r.body, r.reviewed_by_native_speaker) for r in rows], _labels()
    )


def load_approved_products(org_id: uuid.UUID) -> list[str] | dict[str, list[str]]:
    """Per-partner approved chemical list: data/approved_products/<org_id>.json.

    Supports either a flat JSON array (legacy) or a per-condition object mapping
    condition names (e.g. `coffee_leaf_rust`) to approved product arrays.
    No file means no products: cultural measures only (T8).
    """
    try:
        path = templates.find_templates_file().parents[1] / "approved_products" / f"{org_id}.json"
        data = json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return []
    if isinstance(data, list):
        return [str(p) for p in data]
    if isinstance(data, dict):
        return {
            str(cond): [str(p) for p in items]
            for cond, items in data.items()
            if isinstance(items, list)
        }
    return []


def close_providers() -> None:
    """Close pooled HTTP clients on application shutdown."""
    for cached in (get_sms_provider, get_screener, get_ai_engine):
        if cached.cache_info().currsize:
            provider = cached()
            client = getattr(provider, "_client", None)
            if client is not None and hasattr(client, "close"):
                client.close()
        cached.cache_clear()
    get_storage.cache_clear()


# --- geometry and row converters --------------------------------------------


def geom_to_geojson(element: Any) -> dict[str, Any]:
    return to_geojson(to_shape(element))


def geojson_to_geom(geometry: dict[str, Any]) -> Any:
    return from_shape(shape(geometry), srid=4326)


def plot_out(p: models.FarmPlot) -> schemas.PlotOut:
    return schemas.PlotOut(
        id=p.id,
        farmer_id=p.farmer_id,
        plot_name=p.plot_name,
        coffee_variety=p.coffee_variety,
        area_hectares=p.area_hectares,
        geometry=geom_to_geojson(p.geom),
        capture_method=p.capture_method,
        capture_accuracy_m=p.capture_accuracy_m,
        eudr_risk_status=p.eudr_risk_status,  # type: ignore[arg-type]
        risk_review_note=p.risk_review_note,
        overlap_flag=p.overlap_flag,
        estimated_harvest_window=p.estimated_harvest_window,
        recorded_offline_at=p.recorded_offline_at,
        synced_at=p.synced_at,
    )


def farmer_out(f: models.Farmer) -> schemas.FarmerOut:
    return schemas.FarmerOut(
        id=f.id,
        full_name=f.full_name,
        phone_e164=f.phone_e164,
        preferred_lang=f.preferred_lang,
        maaif_registration_no=f.maaif_registration_no,
        has_national_id=f.national_id_enc is not None,
        land_tenure=f.land_tenure,
        labour_declaration=f.labour_declaration,
        recorded_offline_at=f.recorded_offline_at,
        updated_at=f.updated_at,
    )


def center_out(c: models.CollectionCenter) -> schemas.CenterOut:
    point = to_shape(c.location)
    return schemas.CenterOut(
        id=c.id,
        name=c.name,
        district=c.district,
        longitude=point.x,
        latitude=point.y,
        buying_days=list(c.buying_days),
        accepted_forms=list(c.accepted_forms),
        posted_price_ugx=dict(c.posted_price_ugx or {}),
        scale_verified_on=c.scale_verified_on,
        updated_at=c.updated_at,
    )
