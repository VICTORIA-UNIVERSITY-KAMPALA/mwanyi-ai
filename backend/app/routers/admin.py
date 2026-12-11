"""Organization admin (feature 9, Flow F). org_admin only."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from shapely.geometry import Point
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app import models, schemas
from app.config import get_settings
from app.deps import center_out, geojson_to_geom
from app.security import CurrentUser, TenantDb, require_roles
from app.services import audit
from app.services.geo import to_geojson

router = APIRouter(prefix="/admin", tags=["admin"])

Admin = Annotated[CurrentUser, Depends(require_roles("org_admin"))]


# --- users ------------------------------------------------------------------


@router.get("/users", response_model=list[schemas.UserOut])
def list_users(
    user: Admin,
    db: TenantDb,
    limit: Annotated[int, Query(ge=1, le=1000)] = 500,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[schemas.UserOut]:
    rows = db.scalars(
        select(models.User).order_by(models.User.full_name, models.User.id).limit(limit).offset(offset)
    ).all()
    return [schemas.UserOut.model_validate(u) for u in rows]


@router.post("/users", response_model=schemas.UserOut, status_code=status.HTTP_201_CREATED)
def invite_user(body: schemas.UserCreateIn, user: Admin, db: TenantDb) -> schemas.UserOut:
    """Enrol a staff phone. They sign in with an OTP sent to it."""
    new = models.User(
        id=uuid.uuid4(),
        org_id=user.org_id,
        phone_e164=body.phone_e164,
        full_name=body.full_name,
        role=body.role,
        preferred_lang=body.preferred_lang,
        is_active=True,
    )
    db.add(new)
    try:
        db.flush()
    except IntegrityError as exc:
        # users.phone_e164 is unique across organizations. Say no more than that.
        raise HTTPException(status.HTTP_409_CONFLICT, "This phone number is already enrolled.") from exc
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="user.invite",
        entity="user",
        entity_id=new.id,
        detail={"role": body.role},
    )
    db.commit()
    return schemas.UserOut.model_validate(new)


@router.patch("/users/{user_id}", response_model=schemas.UserOut)
def update_user(user_id: uuid.UUID, body: schemas.UserUpdateIn, user: Admin, db: TenantDb) -> schemas.UserOut:
    target = db.get(models.User, user_id, with_for_update=True)
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found.")
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if target.id == user.id and (
        changes.get("is_active") is False or changes.get("role", "org_admin") != "org_admin"
    ):
        raise HTTPException(status.HTTP_409_CONFLICT, "You cannot deactivate or demote your own account.")
    revoke = (
        changes.get("is_active") is False
        or ("role" in changes and changes["role"] != target.role)
        or ("phone_e164" in changes and changes["phone_e164"] != target.phone_e164)
    )
    for name, value in changes.items():
        setattr(target, name, value)
    if revoke:
        target.tokens_valid_after = datetime.now(UTC)
    try:
        db.flush()
    except IntegrityError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, "This phone number is already enrolled.") from exc
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="user.update",
        entity="user",
        entity_id=target.id,
        detail={
            "fields": sorted(changes),
            "is_active": target.is_active,
            "role": target.role,
            "sessions_revoked": revoke,
        },
    )
    db.commit()
    return schemas.UserOut.model_validate(target)


# --- collection centers and posted prices -----------------------------------


def _center_or_404(db: TenantDb, center_id: uuid.UUID) -> models.CollectionCenter:
    center = db.get(models.CollectionCenter, center_id, with_for_update=True)
    if center is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Collection center not found.")
    return center


def _apply_center(center: models.CollectionCenter, body: schemas.CenterIn) -> None:
    center.name = body.name
    center.district = body.district
    center.location = geojson_to_geom(to_geojson(Point(body.longitude, body.latitude)))
    center.buying_days = list(body.buying_days)
    center.accepted_forms = list(body.accepted_forms)
    center.scale_verified_on = body.scale_verified_on
    center.updated_at = datetime.now(UTC)


@router.get("/centers", response_model=list[schemas.CenterOut])
def list_centers(
    user: Admin,
    db: TenantDb,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[schemas.CenterOut]:
    rows = db.scalars(
        select(models.CollectionCenter)
        .order_by(models.CollectionCenter.name, models.CollectionCenter.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return [center_out(c) for c in rows]


@router.post("/centers", response_model=schemas.CenterOut, status_code=status.HTTP_201_CREATED)
def create_center(body: schemas.CenterIn, user: Admin, db: TenantDb) -> schemas.CenterOut:
    center = models.CollectionCenter(id=uuid.uuid4(), org_id=user.org_id, posted_price_ugx={})
    _apply_center(center, body)
    db.add(center)
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="center.create",
        entity="collection_center",
        entity_id=center.id,
    )
    db.commit()
    return center_out(center)


@router.put("/centers/{center_id}", response_model=schemas.CenterOut)
def update_center(
    center_id: uuid.UUID, body: schemas.CenterIn, user: Admin, db: TenantDb
) -> schemas.CenterOut:
    center = _center_or_404(db, center_id)
    _apply_center(center, body)
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="center.update",
        entity="collection_center",
        entity_id=center.id,
    )
    db.commit()
    return center_out(center)


@router.put("/centers/{center_id}/prices", response_model=schemas.CenterOut)
def post_prices(
    center_id: uuid.UUID, body: schemas.PostedPricesIn, user: Admin, db: TenantDb
) -> schemas.CenterOut:
    """Post the center's buying price per coffee form, in UGX per kg."""
    center = _center_or_404(db, center_id)
    center.posted_price_ugx = {
        form: (int(price) if price == int(price) else float(price)) for form, price in body.prices.items()
    }
    center.updated_at = datetime.now(UTC)
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="center.post_prices",
        entity="collection_center",
        entity_id=center.id,
        detail={"prices": center.posted_price_ugx},
    )
    db.commit()
    return center_out(center)


# --- public price board entry -----------------------------------------------


@router.post("/price-board", response_model=schemas.PriceOut, status_code=status.HTTP_201_CREATED)
def add_price(body: schemas.PriceIn, user: Admin, db: TenantDb) -> schemas.PriceOut:
    """Enter a published MAAIF indicative range, with source and date (P9).

    Fails closed: PLATFORM_ORG_ID must be configured and match the caller's org.
    """
    platform_org = get_settings().platform_org_id.strip().lower()
    if not platform_org or str(user.org_id) != platform_org:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only Mwanyi Ai admins enter public prices.")
    if body.price_min_ugx_per_kg > body.price_max_ugx_per_kg:
        raise HTTPException(422, "The minimum price is above the maximum.")
    today = datetime.now(UTC).date()
    valid_date = body.valid_date or today
    if valid_date < today - timedelta(days=365) or valid_date > today + timedelta(days=7):
        raise HTTPException(422, "valid_date must be within the last year and at most 7 days ahead.")
    row = models.PriceBoard(
        id=uuid.uuid4(),
        district=body.district,
        coffee_type=body.coffee_type,
        price_min_ugx_per_kg=body.price_min_ugx_per_kg,
        price_max_ugx_per_kg=body.price_max_ugx_per_kg,
        source=body.source,
        valid_date=valid_date,
    )
    db.add(row)
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="price_board.add",
        entity="price_board",
        entity_id=row.id,
        detail={"coffee_type": body.coffee_type, "district": body.district, "valid_date": row.valid_date},
    )
    db.commit()
    return schemas.PriceOut.model_validate(row)
