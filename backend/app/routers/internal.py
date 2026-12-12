"""Internal worker drain endpoint (Cloud Scheduler / Cron) and Africa's Talking delivery webhook."""

from __future__ import annotations

import hmac
from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, status
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import jobs, models, schemas
from app.config import get_settings
from app.db import get_db, set_sms_provider_id

router = APIRouter(tags=["internal"])

_cron_bearer = HTTPBearer(auto_error=False)
_sms_token_header = APIKeyHeader(name="X-Sms-Callback-Token", auto_error=False)


def _require_cron_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_cron_bearer)],
) -> None:
    expected = get_settings().internal_cron_token
    if not expected:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Job drain token is not configured.")
    if credentials is None or not hmac.compare_digest(credentials.credentials, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid cron token.")


def _require_sms_callback_token(
    token: Annotated[str | None, Depends(_sms_token_header)],
) -> None:
    expected = get_settings().sms_callback_token
    if not expected:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "SMS callback token is not configured.")
    if not token or not hmac.compare_digest(token, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid callback token.")


@router.post("/internal/jobs/drain", response_model=schemas.JobDrainOut)
def drain(
    _: Annotated[None, Depends(_require_cron_token)],
    limit: int = 25,
) -> schemas.JobDrainOut:
    """Drain due jobs from `background_jobs` (for Cloud Scheduler / Cloudflare Cron Triggers)."""
    capped = max(1, min(limit, 100))
    processed, succeeded, failed = jobs.drain_jobs(limit=capped)
    return schemas.JobDrainOut(processed=processed, succeeded=succeeded, failed=failed)


@router.post("/webhooks/sms/delivery", status_code=status.HTTP_204_NO_CONTENT)
def sms_delivery_callback(
    _: Annotated[None, Depends(_require_sms_callback_token)],
    db: Annotated[Session, Depends(get_db)],
    provider_id: Annotated[str, Form(alias="id")],
    delivery_status: Annotated[str, Form(alias="status")],
    failure_reason: Annotated[str | None, Form(alias="failureReason")] = None,
) -> None:
    """Africa's Talking delivery report callback (S1). Scoped to the single matching row by RLS."""
    if not provider_id or len(provider_id) > 120:
        return
    set_sms_provider_id(db, provider_id)
    row = db.scalar(
        select(models.SmsMessage)
        .where(models.SmsMessage.provider_message_id == provider_id)
        .with_for_update()
    )
    if row is None:
        return
    norm = delivery_status.strip().lower()
    if norm in ("success", "delivered"):
        row.status = "delivered"
        row.last_error = None
    elif norm in ("failed", "rejected"):
        row.status = "failed"
        row.last_error = (failure_reason or delivery_status)[:200]
    db.commit()
