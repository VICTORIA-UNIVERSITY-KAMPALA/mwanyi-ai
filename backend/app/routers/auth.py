"""Phone OTP sign-in and the 30-day device session (T5, S1)."""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models, schemas
from app.config import get_settings
from app.db import get_db, set_auth_phone, set_tenant
from app.deps import get_sms_provider, load_catalogue
from app.security import (
    AnyStaff,
    OtpError,
    OtpService,
    TenantDb,
    create_session_token,
    get_otp_service,
    hash_token,
)
from app.services import audit
from app.services.lots import org_prefix

log = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])

Db = Annotated[Session, Depends(get_db)]
Otp = Annotated[OtpService, Depends(get_otp_service)]


def _client_ip(request: Request) -> str:
    # request.client is the proxy when deployed behind one. Configure uvicorn's
    # --proxy-headers / --forwarded-allow-ips so this is the real client address.
    return request.client.host if request.client else "unknown"


def _user_by_phone(db: Session, phone: str) -> models.User | None:
    set_auth_phone(db, phone)  # RLS `auth_lookup` policy: this one row, read-only
    return db.scalar(select(models.User).where(models.User.phone_e164 == phone))


@router.post("/otp/request", response_model=schemas.OtpRequestOut, status_code=status.HTTP_202_ACCEPTED)
def request_otp(body: schemas.OtpRequestIn, request: Request, db: Db, otp: Otp) -> schemas.OtpRequestOut:
    """Send a sign-in code. The answer is the same whether or not the phone is
    enrolled, and an SMS goes only to enrolled, active users: this endpoint is
    not an open SMS trigger."""
    try:
        otp.check_rate(body.phone_e164, _client_ip(request))
    except OtpError as exc:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many code requests. Try again later."
        ) from exc

    user = _user_by_phone(db, body.phone_e164)
    if user is not None and user.is_active:
        code = otp.issue(body.phone_e164)
        set_tenant(db, user.org_id)
        message = load_catalogue(db).render(
            "otp", user.preferred_lang, {"code": code, "minutes": otp.ttl_seconds // 60}
        )
        result = get_sms_provider().send(body.phone_e164, message.body)
        db.add(
            models.SmsMessage(
                org_id=user.org_id,
                to_phone_e164=body.phone_e164,
                template_key="otp",
                body="[sign-in code not stored]",  # the code is never written to the database
                provider=result.provider,
                provider_message_id=result.provider_message_id,
                status=result.status,
                cost=result.cost,
            )
        )
        db.commit()
    return schemas.OtpRequestOut(expires_in_seconds=otp.ttl_seconds)


@router.post("/otp/verify", response_model=schemas.TokenOut)
def verify_otp(body: schemas.OtpVerifyIn, db: Db, otp: Otp) -> schemas.TokenOut:
    try:
        otp.verify(body.phone_e164, body.code)
    except OtpError as exc:
        if exc.reason == "locked":
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS, "Too many wrong codes. Request a new code."
            ) from exc
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The code is wrong or has expired.") from exc

    user = _user_by_phone(db, body.phone_e164)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The code is wrong or has expired.")
    settings = get_settings()
    token = create_session_token(
        user.id, user.org_id, user.role, settings.require("jwt_secret"), days=settings.session_days
    )
    set_tenant(db, user.org_id)
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="auth.sign_in",
        entity="user",
        entity_id=user.id,
        detail={"session": hash_token(token)[:12]},
    )
    db.commit()
    return schemas.TokenOut(
        access_token=token, expires_in_days=settings.session_days, user=schemas.UserOut.model_validate(user)
    )


@router.get("/me", response_model=schemas.MeOut)
def me(user: AnyStaff, db: TenantDb) -> schemas.MeOut:
    org = db.get(models.Organization, user.org_id)
    name = org.name if org else ""
    return schemas.MeOut(
        id=user.id,
        org_id=user.org_id,
        full_name=user.full_name,
        phone_e164=user.phone_e164,
        role=user.role,  # type: ignore[arg-type]
        preferred_lang=user.preferred_lang,
        org_name=name,
        receipt_prefix=org_prefix(name),
    )
