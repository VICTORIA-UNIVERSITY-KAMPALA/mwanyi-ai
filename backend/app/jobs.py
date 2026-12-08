"""Work done after a sync response is sent: screening, SMS, AI scans.

These run as FastAPI background tasks, each in its own tenant-scoped session.
That is not a durable queue: a process restart loses tasks that have not run.
SMS rows stay `queued` and plots stay `not_screened`, so a later sweep can pick
them up. The sweep is not built yet.
"""

from __future__ import annotations

import logging
import uuid
from decimal import Decimal

from sqlalchemy.orm import Session

from app import models
from app.config import get_settings
from app.db import session_scope
from app.deps import (
    geom_to_geojson,
    get_ai_engine,
    get_screener,
    get_sms_provider,
    get_storage,
    load_approved_products,
)
from app.services import audit
from app.services.screening import ScreeningResult, next_plot_status
from app.services.storage import StorageError, key_belongs_to_org

log = logging.getLogger(__name__)


def run_screening(org_id: uuid.UUID, plot_id: uuid.UUID) -> None:
    try:
        with session_scope(org_id) as db:
            plot = db.get(models.FarmPlot, plot_id)
            if plot is None:
                return
            geometry = geom_to_geojson(plot.geom)
        # The provider call is made outside any transaction.
        try:
            result = get_screener().screen(str(plot_id), geometry)
        except Exception as exc:  # a provider bug is an `error` result, never a pass
            log.exception("Screening provider raised for plot %s", plot_id)
            result = ScreeningResult("error", "unknown", payload={"error": type(exc).__name__})
        with session_scope(org_id) as db:
            plot = db.get(models.FarmPlot, plot_id, with_for_update=True)
            if plot is None:
                return
            db.add(
                models.PlotDeforestationCheck(
                    org_id=org_id,
                    plot_id=plot_id,
                    provider=result.provider,
                    dataset_version=result.dataset_version,
                    result=result.result,
                    payload=result.payload,
                )
            )
            plot.eudr_risk_status = next_plot_status(
                plot.eudr_risk_status, result.result, human_reviewed=plot.risk_reviewed_by is not None
            )
    except Exception:
        log.exception("Screening job failed for plot %s", plot_id)


def send_sms(org_id: uuid.UUID, sms_id: uuid.UUID) -> None:
    try:
        with session_scope(org_id) as db:
            message = db.get(models.SmsMessage, sms_id, with_for_update=True)
            if message is None or message.status != "queued":
                return  # already handled: a replay must not send twice
            result = get_sms_provider().send(message.to_phone_e164, message.body)
            message.status = result.status
            message.provider = result.provider
            message.provider_message_id = result.provider_message_id
            message.cost = result.cost
    except Exception:
        log.exception("SMS job failed for message %s", sms_id)


def run_defect_scan(org_id: uuid.UUID, receipt_id: uuid.UUID) -> None:
    """Advisory scan of the sample photo. Never touches the clerk grade or the payout (T1)."""
    try:
        with session_scope(org_id) as db:
            receipt = db.get(models.IntakeReceipt, receipt_id)
            if receipt is None or not receipt.sample_photo_key or receipt.ai_defect_pct is not None:
                return
            key, coffee_form = receipt.sample_photo_key, receipt.coffee_form
        if not key_belongs_to_org(key, org_id):
            return
        try:
            image = get_storage().get(key)
        except StorageError:
            return
        result = get_ai_engine().scan_defects(image, coffee_form)  # photo and coffee form only
        if result is None:
            return  # invalid model output is discarded
        with session_scope(org_id) as db:
            receipt = db.get(models.IntakeReceipt, receipt_id, with_for_update=True)
            if receipt is None or receipt.ai_defect_pct is not None:
                return
            receipt.ai_defect_pct = Decimal(str(result.defect_pct))
            receipt.ai_defects = {**result.defects, "model": result.model}
            receipt.ai_confidence = Decimal(str(round(result.confidence, 3)))
    except Exception:
        log.exception("Defect scan job failed for receipt %s", receipt_id)


def analyse_session(db: Session, org_id: uuid.UUID, session: models.PlantingAiSession) -> bool:
    """Diagnose one planting session in the caller's transaction. False if nothing was stored."""
    if not session.image_key or not key_belongs_to_org(session.image_key, org_id):
        return False
    try:
        image = get_storage().get(session.image_key)
    except StorageError:
        return False
    diagnosis = get_ai_engine().diagnose_plant(
        image, load_approved_products(org_id), get_settings().ai_confidence_threshold
    )
    if diagnosis is None:
        return False
    session.detected_condition = diagnosis.condition
    session.severity_level = diagnosis.severity
    session.confidence = Decimal(str(round(diagnosis.confidence, 3)))
    session.ai_recommendation = diagnosis.recommendation_text
    session.ai_model = diagnosis.model
    audit.record(
        db,
        org_id=org_id,
        actor_user_id=None,
        action="planting.analyse",
        entity="planting_ai_session",
        entity_id=session.id,
        detail={"model": diagnosis.model, "referred": diagnosis.refer_to_agronomist},
    )
    return True


def run_plant_diagnosis(org_id: uuid.UUID, session_id: uuid.UUID) -> None:
    try:
        with session_scope(org_id) as db:
            session = db.get(models.PlantingAiSession, session_id)
            if session is None or session.ai_recommendation is not None:
                return
            analyse_session(db, org_id, session)
    except Exception:
        log.exception("Plant diagnosis job failed for session %s", session_id)
