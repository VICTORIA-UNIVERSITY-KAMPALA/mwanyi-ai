"""Durable PostgreSQL-backed background jobs: screening, SMS, AI scans, Coffee Assistant.

Every job is inserted into `background_jobs` inside the caller's DB transaction so
nothing is lost if a container restarts or scales to zero. Jobs are drained immediately
via FastAPI `BackgroundTasks` on always-on hosts AND can be drained on a schedule via
`POST /v1/internal/jobs/drain` (Cloud Scheduler / Cloudflare Cron) or `python -m app.cli drain-jobs`.

All external network I/O (Whisp, Africa's Talking, Gemini, S3/R2) runs strictly
OUTSIDE open database transactions and row locks so slow providers cannot exhaust
the connection pool.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app import models
from app.config import get_settings
from app.db import session_scope, system_session_scope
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

VALID_JOB_TYPES = (
    "run_screening",
    "send_sms",
    "run_defect_scan",
    "run_plant_diagnosis",
    "run_agronomy_copilot",
)


def enqueue(
    db: Session,
    org_id: uuid.UUID,
    job_type: str,
    entity_id: uuid.UUID,
    payload: dict[str, Any] | None = None,
    *,
    max_attempts: int = 5,
) -> models.BackgroundJob:
    """Persist one job in the caller's transaction (survives restarts & scale-to-zero)."""
    if job_type not in VALID_JOB_TYPES:
        raise ValueError(f"Unknown job_type: {job_type}")
    job = models.BackgroundJob(
        id=uuid.uuid4(),
        org_id=org_id,
        job_type=job_type,
        entity_id=entity_id,
        payload=payload,
        status="queued",
        attempts=0,
        max_attempts=max_attempts,
    )
    db.add(job)
    return job


def _backoff_seconds(attempt: int) -> int:
    # 30s, 2m, 8m, 32m, capped at 2h
    return min(7200, 30 * (4 ** max(0, attempt - 1)))


def _geom_bytes(geom: Any) -> bytes:
    data = getattr(geom, "data", None)
    return bytes(data) if data is not None else repr(geom).encode()


def run_screening(org_id: uuid.UUID, plot_id: uuid.UUID) -> None:
    with session_scope(org_id) as db:
        plot = db.get(models.FarmPlot, plot_id)
        if plot is None:
            return
        geometry = geom_to_geojson(plot.geom)
        geom_snapshot = _geom_bytes(plot.geom)

    # External Whisp call strictly outside any DB transaction.
    try:
        result = get_screener().screen(str(plot_id), geometry)
    except Exception as exc:  # a provider bug is an `error` result, never a pass
        log.exception("Screening provider raised for plot %s", plot_id)
        result = ScreeningResult("error", "unknown", payload={"error": type(exc).__name__})

    with session_scope(org_id) as db:
        plot = db.get(models.FarmPlot, plot_id, with_for_update=True)
        if plot is None:
            return
        if _geom_bytes(plot.geom) != geom_snapshot:
            # Plot boundary changed while screening was in flight; discard stale result.
            log.info("Discarding stale screening result for modified plot %s", plot_id)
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
        audit.record(
            db,
            org_id=org_id,
            actor_user_id=None,
            action="plot.screen",
            entity="farm_plot",
            entity_id=plot_id,
            detail={"provider": result.provider, "result": result.result, "status": plot.eudr_risk_status},
        )
    if result.result == "error":
        raise RuntimeError(f"Screening provider error for plot {plot_id}")


def send_sms(org_id: uuid.UUID, sms_id: uuid.UUID) -> None:
    with session_scope(org_id) as db:
        message = db.get(models.SmsMessage, sms_id)
        if message is None or message.status != "queued":
            return  # already handled: a replay must not send twice
        to_phone, body = message.to_phone_e164, message.body

    # Network call strictly outside any DB lock/transaction.
    result = get_sms_provider().send(to_phone, body)

    with session_scope(org_id) as db:
        message = db.get(models.SmsMessage, sms_id, with_for_update=True)
        if message is None or message.status != "queued":
            return
        message.provider = result.provider
        message.provider_message_id = result.provider_message_id
        message.cost = result.cost
        message.last_error = result.error
        if result.status == "sent":
            message.status = "sent"
        elif result.error in ("destination_not_allowed", "InvalidPhoneNumber"):
            message.status = "failed"
        else:
            # Keep status='queued' while background_jobs retries; mark failed only on terminal failure.
            message.status = "failed"
            raise RuntimeError(f"SMS send failed: {result.error or 'unknown'}")


def run_defect_scan(org_id: uuid.UUID, receipt_id: uuid.UUID) -> None:
    """Advisory scan of the sample photo. Never touches the clerk grade or the payout (T1)."""
    with session_scope(org_id) as db:
        receipt = db.get(models.IntakeReceipt, receipt_id)
        if receipt is None or not receipt.sample_photo_key or receipt.ai_defect_pct is not None:
            return
        key, coffee_form = receipt.sample_photo_key, receipt.coffee_form

    if not key_belongs_to_org(key, org_id, kind="sample"):
        log.warning("Refused defect scan for invalid sample key %s", key)
        return
    try:
        image = get_storage().get(key, max_bytes=get_settings().max_photo_bytes)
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
        audit.record(
            db,
            org_id=org_id,
            actor_user_id=None,
            action="intake.defect_scan",
            entity="intake_receipt",
            entity_id=receipt_id,
            detail={"model": result.model, "defect_pct": result.defect_pct},
        )


def analyse_plant_photo(
    org_id: uuid.UUID,
    session_id: uuid.UUID,
    *,
    actor_user_id: uuid.UUID | None = None,
) -> bool:
    """Diagnose a plant photo session without holding DB locks across S3/Gemini I/O."""
    with session_scope(org_id) as db:
        session = db.get(models.PlantingAiSession, session_id)
        if session is None or session.ai_recommendation is not None:
            return session is not None and session.ai_recommendation is not None
        key = session.image_key

    if not key or not key_belongs_to_org(key, org_id, kind="planting"):
        return False
    try:
        image = get_storage().get(key, max_bytes=get_settings().max_photo_bytes)
    except StorageError:
        return False

    diagnosis = get_ai_engine().diagnose_plant(
        image, load_approved_products(org_id), get_settings().ai_confidence_threshold
    )
    if diagnosis is None:
        return False

    with session_scope(org_id) as db:
        session = db.get(models.PlantingAiSession, session_id, with_for_update=True)
        if session is None or session.ai_recommendation is not None:
            return True
        session.detected_condition = diagnosis.condition
        session.severity_level = diagnosis.severity
        session.confidence = Decimal(str(round(diagnosis.confidence, 3)))
        session.ai_recommendation = diagnosis.recommendation_text
        session.ai_model = diagnosis.model
        audit.record(
            db,
            org_id=org_id,
            actor_user_id=actor_user_id,
            action="planting.analyse",
            entity="planting_ai_session",
            entity_id=session.id,
            detail={"model": diagnosis.model, "referred": diagnosis.refer_to_agronomist},
        )
    return True


def run_plant_diagnosis(org_id: uuid.UUID, session_id: uuid.UUID) -> None:
    analyse_plant_photo(org_id, session_id)


def answer_copilot_session(
    org_id: uuid.UUID,
    session_id: uuid.UUID,
    *,
    actor_user_id: uuid.UUID | None = None,
) -> bool:
    """Answer a written Coffee Assistant question (`agronomy_copilot`) using zero farmer PII."""
    with session_scope(org_id) as db:
        session = db.get(models.PlantingAiSession, session_id)
        if session is None or session.ai_recommendation is not None:
            return session is not None and session.ai_recommendation is not None
        question = (session.user_prompt or "").strip()
        if not question:
            return False
        context: dict[str, Any] = {}
        if session.plot_id is not None:
            plot = db.get(models.FarmPlot, session.plot_id)
            if plot is not None and plot.coffee_variety:
                context["coffee_variety"] = plot.coffee_variety
        if session.farmer_id is not None:
            latest_receipt = db.scalar(
                select(models.IntakeReceipt)
                .where(models.IntakeReceipt.farmer_id == session.farmer_id)
                .order_by(models.IntakeReceipt.recorded_offline_at.desc())
                .limit(1)
            )
            if latest_receipt is not None:
                context["coffee_form"] = latest_receipt.coffee_form
                if latest_receipt.ai_defect_pct is not None:
                    context["recent_defect_pct"] = float(latest_receipt.ai_defect_pct)

    reply = get_ai_engine().answer_question(question, context)
    if reply is None:
        return False

    with session_scope(org_id) as db:
        session = db.get(models.PlantingAiSession, session_id, with_for_update=True)
        if session is None or session.ai_recommendation is not None:
            return True
        session.ai_recommendation = reply.recommendation_text
        session.ai_model = reply.model
        audit.record(
            db,
            org_id=org_id,
            actor_user_id=actor_user_id,
            action="planting.copilot",
            entity="planting_ai_session",
            entity_id=session.id,
            detail={"model": reply.model},
        )
    return True


def run_agronomy_copilot(org_id: uuid.UUID, session_id: uuid.UUID) -> None:
    answer_copilot_session(org_id, session_id)


_RUNNERS = {
    "run_screening": run_screening,
    "send_sms": send_sms,
    "run_defect_scan": run_defect_scan,
    "run_plant_diagnosis": run_plant_diagnosis,
    "run_agronomy_copilot": run_agronomy_copilot,
}


def drain_jobs(limit: int = 25) -> tuple[int, int, int]:
    """Claim and run up to `limit` due jobs from `background_jobs`.

    Returns (processed, succeeded, failed). Safe under concurrent workers via
    `FOR UPDATE SKIP LOCKED`.
    """
    claimed: list[tuple[uuid.UUID, uuid.UUID, str, uuid.UUID, int, int]] = []
    with system_session_scope(job_worker=True) as db:
        # Recover jobs stuck in 'running' for >10 minutes after a hard process crash.
        db.execute(
            text(
                "UPDATE background_jobs SET status = 'queued', run_after = NOW() "
                "WHERE status = 'running' AND updated_at < NOW() - INTERVAL '10 minutes'"
            )
        )
        rows = db.scalars(
            select(models.BackgroundJob)
            .where(
                models.BackgroundJob.status == "queued",
                models.BackgroundJob.run_after <= datetime.now(UTC),
            )
            .order_by(models.BackgroundJob.run_after, models.BackgroundJob.id)
            .limit(limit)
            .with_for_update(skip_locked=True)
        ).all()
        for row in rows:
            row.status = "running"
            row.attempts += 1
            claimed.append((row.id, row.org_id, row.job_type, row.entity_id, row.attempts, row.max_attempts))
        # Opportunistically prune expired kv_store rows during sweeps.
        db.execute(text("DELETE FROM kv_store WHERE expires_at <= NOW()"))

    succeeded = failed = 0
    for job_id, org_id, job_type, entity_id, attempts, max_attempts in claimed:
        runner = _RUNNERS.get(job_type)
        err: str | None = None
        if runner is None:
            err = f"Unknown job_type: {job_type}"
        else:
            try:
                runner(org_id, entity_id)
            except Exception as exc:
                log.exception("Background job %s (%s) failed on attempt %d", job_id, job_type, attempts)
                err = f"{type(exc).__name__}: {str(exc)[:300]}"

        with system_session_scope(job_worker=True) as db:
            job = db.get(models.BackgroundJob, job_id, with_for_update=True)
            if job is None:
                continue
            if err is None:
                job.status = "done"
                job.last_error = None
                succeeded += 1
            elif attempts < max_attempts:
                job.status = "queued"
                job.last_error = err
                job.run_after = datetime.now(UTC) + timedelta(seconds=_backoff_seconds(attempts))
                # Re-queue SMS row so the next retry can actually send it.
                if job_type == "send_sms":
                    with session_scope(org_id) as tenant:
                        sms_row = tenant.get(models.SmsMessage, entity_id, with_for_update=True)
                        if sms_row is not None and sms_row.status == "failed":
                            sms_row.status = "queued"
                failed += 1
            else:
                job.status = "failed"
                job.last_error = err
                failed += 1

    return len(claimed), succeeded, failed
