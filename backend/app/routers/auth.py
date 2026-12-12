"""Sign-in by code (our own, or one Google sends), profile updates, logout and 30-day sessions (T5, S1)."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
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
from app.services.google_auth import GoogleAuthError, verify_google_id_token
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


def _google_project() -> str:
    """The Google project that sends sign-in codes. Empty means the app's own code flow is in use."""
    return get_settings().google_auth_project_id.strip()


def _own_code_flow_closed() -> None:
    """With Google sending the codes, our own flow would be a second way to send paid SMS."""
    if _google_project():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")


def _start_session(db: Session, user: models.User, method: str) -> schemas.TokenOut:
    """A 30-day session token for a staff member whose phone number has just been proven."""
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
        detail={"session": hash_token(token)[:12], "method": method},
    )
    db.commit()
    return schemas.TokenOut(
        access_token=token, expires_in_days=settings.session_days, user=schemas.UserOut.model_validate(user)
    )


def _me_out(user: models.User | AnyStaff, org_name: str) -> schemas.MeOut:
    return schemas.MeOut(
        id=user.id,
        org_id=user.org_id,
        full_name=user.full_name,
        phone_e164=user.phone_e164,
        role=user.role,  # type: ignore[arg-type]
        preferred_lang=user.preferred_lang,
        org_name=org_name,
        receipt_prefix=org_prefix(org_name),
    )


@router.post("/otp/request", response_model=schemas.OtpRequestOut, status_code=status.HTTP_202_ACCEPTED)
def request_otp(body: schemas.OtpRequestIn, request: Request, db: Db, otp: Otp) -> schemas.OtpRequestOut:
    """Send a sign-in code. The answer is the same whether or not the phone is
    enrolled, and an SMS goes only to enrolled, active users."""
    _own_code_flow_closed()
    try:
        otp.check_rate(body.phone_e164, _client_ip(request))
    except OtpError as exc:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many code requests. Try again later."
        ) from exc

    user = _user_by_phone(db, body.phone_e164)
    if user is not None and user.is_active:
        org_id, lang = user.org_id, user.preferred_lang
        code = otp.issue(body.phone_e164)
        set_tenant(db, org_id)
        message = load_catalogue(db).render("otp", lang, {"code": code, "minutes": otp.ttl_seconds // 60})
        # Close the read transaction before calling the external SMS provider.
        db.rollback()
        result = get_sms_provider().send(body.phone_e164, message.body)
        set_tenant(db, org_id)
        db.add(
            models.SmsMessage(
                org_id=org_id,
                to_phone_e164=body.phone_e164,
                template_key="otp",
                body="[sign-in code not stored]",  # the code is never written to the database
                provider=result.provider,
                provider_message_id=result.provider_message_id,
                status=result.status,
                cost=result.cost,
                last_error=result.error,
            )
        )
        audit.record(
            db,
            org_id=org_id,
            actor_user_id=user.id,
            action="auth.otp_request",
            entity="user",
            entity_id=user.id,
            detail={"status": result.status},
        )
        db.commit()
    return schemas.OtpRequestOut(expires_in_seconds=otp.ttl_seconds)


@router.post("/otp/verify", response_model=schemas.TokenOut)
def verify_otp(body: schemas.OtpVerifyIn, request: Request, db: Db, otp: Otp) -> schemas.TokenOut:
    _own_code_flow_closed()
    try:
        otp.check_verify_rate(_client_ip(request))
    except OtpError as exc:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many sign-in attempts. Try again later."
        ) from exc

    try:
        otp.verify(body.phone_e164, body.code)
    except OtpError as exc:
        # Uniform 401 across expired/invalid/locked prevents staff phone enumeration.
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The code is wrong or has expired.") from exc

    user = _user_by_phone(db, body.phone_e164)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The code is wrong or has expired.")
    return _start_session(db, user, "otp")


@router.post("/google", response_model=schemas.TokenOut)
def google_sign_in(body: schemas.GoogleSignInIn, request: Request, db: Db, otp: Otp) -> schemas.TokenOut:
    """Start a session from Google's proof that it verified this phone number.

    A bad proof and a number without an active staff account get the same answer, so
    the response never says whether a number belongs to a staff member.
    """
    project = _google_project()
    if not project:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")
    try:
        otp.check_verify_rate(_client_ip(request))
    except OtpError as exc:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many sign-in attempts. Try again later."
        ) from exc
    try:
        phone = verify_google_id_token(body.id_token, project)
    except GoogleAuthError as exc:
        if exc.unavailable:
            raise HTTPException(
                status.HTTP_503_SERVICE_UNAVAILABLE, "Sign-in is unavailable right now. Try again shortly."
            ) from exc
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The code is wrong or has expired.") from exc

    user = _user_by_phone(db, phone)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The code is wrong or has expired.")
    return _start_session(db, user, "google")


@router.get("/me", response_model=schemas.MeOut)
def me(user: AnyStaff, db: TenantDb) -> schemas.MeOut:
    org = db.get(models.Organization, user.org_id)
    return _me_out(user, org.name if org else "")


@router.patch("/me", response_model=schemas.MeOut)
def update_me(body: schemas.MeUpdateIn, user: AnyStaff, db: TenantDb) -> schemas.MeOut:
    """Let any signed-in staff member update their own display name or preferred language."""
    target = db.get(models.User, user.id, with_for_update=True)
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found.")
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if "full_name" in changes:
        changes["full_name"] = changes["full_name"].strip()
        if not changes["full_name"]:
            raise HTTPException(422, "Name cannot be empty.")
    for name, value in changes.items():
        setattr(target, name, value)
    if changes:
        db.flush()
        audit.record(
            db,
            org_id=user.org_id,
            actor_user_id=user.id,
            action="user.update_self",
            entity="user",
            entity_id=user.id,
            detail={"fields": sorted(changes)},
        )
        db.commit()
    org = db.get(models.Organization, user.org_id)
    return _me_out(target, org.name if org else "")


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(user: AnyStaff, db: TenantDb) -> None:
    """Revoke all currently issued device session tokens for this user immediately."""
    target = db.get(models.User, user.id, with_for_update=True)
    if target is None:
        return
    target.tokens_valid_after = datetime.now(UTC)
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="auth.logout",
        entity="user",
        entity_id=user.id,
    )
    db.commit()
