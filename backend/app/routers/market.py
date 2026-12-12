"""Market board (features 7 and 8).

Invariant (C5): the public price board shows national and district indicative
prices and no organization names. Centers and Sell Ready pings are for signed-in
users and are limited to their own organization by row-level security.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import models, schemas
from app.db import get_db
from app.deps import center_out
from app.security import AnyStaff, TenantDb
from app.services import audit

router = APIRouter(prefix="/market", tags=["market"])

# open -> scheduled -> collected. Cancel from open or scheduled.
PING_TRANSITIONS: dict[str, set[str]] = {
    "open": {"scheduled", "collected", "cancelled"},
    "scheduled": {"collected", "cancelled", "open"},
    "collected": set(),
    "cancelled": set(),
}


def can_move_ping(current: str, new: str) -> bool:
    return new in PING_TRANSITIONS.get(current, set())


@router.get("/prices", response_model=list[schemas.PriceOut])
def price_board(db: Annotated[Session, Depends(get_db)]) -> list[schemas.PriceOut]:
    """PUBLIC, no sign-in. The latest indicative range per district and coffee
    type, with source and date. The table holds no organization data."""
    rows = db.scalars(
        select(models.PriceBoard)
        .distinct(models.PriceBoard.district, models.PriceBoard.coffee_type)
        .order_by(
            models.PriceBoard.district,
            models.PriceBoard.coffee_type,
            models.PriceBoard.valid_date.desc(),
            models.PriceBoard.created_at.desc(),
        )
    ).all()
    ordered = sorted(rows, key=lambda r: (r.district or "", r.coffee_type))
    return [schemas.PriceOut.model_validate(r) for r in ordered]


@router.get("/centers", response_model=list[schemas.CenterOut])
def list_centers(
    user: AnyStaff,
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


@router.get("/pings", response_model=list[schemas.PingOut])
def list_pings(
    user: AnyStaff,
    db: TenantDb,
    ping_status: Annotated[schemas.PingStatus | None, Query(alias="status")] = None,
) -> list[schemas.PingOut]:
    query = select(models.SellReadyPing).order_by(models.SellReadyPing.created_at.desc()).limit(500)
    if ping_status:
        query = query.where(models.SellReadyPing.status == ping_status)
    return [schemas.PingOut.model_validate(p) for p in db.scalars(query).all()]


@router.post("/pings", response_model=schemas.PingOut, status_code=status.HTTP_201_CREATED)
def raise_ping(body: schemas.PingIn, user: AnyStaff, db: TenantDb) -> schemas.PingOut:
    """Raised by the agent on the farmer's behalf. It stays inside the farmer's organization."""
    if db.get(models.Farmer, body.farmer_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Farmer not found.")
    if body.plot_id:
        plot = db.get(models.FarmPlot, body.plot_id)
        if plot is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Plot not found.")
        if plot.farmer_id != body.farmer_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "This plot belongs to another farmer.")
    ping = models.SellReadyPing(
        id=body.id or uuid.uuid4(),
        org_id=user.org_id,
        farmer_id=body.farmer_id,
        plot_id=body.plot_id,
        raised_by=user.id,
        coffee_form=body.coffee_form,
        estimated_kg=body.estimated_kg,
        status="open",
    )
    db.add(ping)
    try:
        db.flush()
    except IntegrityError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, "This ping already exists.") from exc
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="ping.create",
        entity="sell_ready_ping",
        entity_id=ping.id,
        detail={"farmer_id": body.farmer_id, "coffee_form": body.coffee_form},
    )
    db.commit()
    db.refresh(ping)
    return schemas.PingOut.model_validate(ping)


@router.patch("/pings/{ping_id}", response_model=schemas.PingOut)
def update_ping(
    ping_id: uuid.UUID, body: schemas.PingStatusIn, user: AnyStaff, db: TenantDb
) -> schemas.PingOut:
    ping = db.get(models.SellReadyPing, ping_id, with_for_update=True)
    if ping is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ping not found.")
    if ping.status != body.status:
        if not can_move_ping(ping.status, body.status):
            raise HTTPException(
                status.HTTP_409_CONFLICT, f"A ping that is {ping.status} cannot become {body.status}."
            )
        prev = ping.status
        ping.status = body.status
        db.flush()
        audit.record(
            db,
            org_id=user.org_id,
            actor_user_id=user.id,
            action="ping.update",
            entity="sell_ready_ping",
            entity_id=ping.id,
            detail={"from": prev, "to": body.status},
        )
        db.commit()
    return schemas.PingOut.model_validate(ping)
