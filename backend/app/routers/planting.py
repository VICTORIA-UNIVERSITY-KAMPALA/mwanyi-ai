"""AI Plant & Cherry Doctor (feature 4, P1). All output is advisory (T8).

Sessions are created through POST /v1/sync/push (photos are taken offline).
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select

from app import jobs, models, schemas
from app.security import CurrentUser, TenantDb, require_roles

router = APIRouter(prefix="/planting", tags=["planting"])

FieldUser = Annotated[CurrentUser, Depends(require_roles("buying_agent", "agronomist"))]


@router.get("/sessions", response_model=list[schemas.PlantingSessionOut])
def list_sessions(
    user: FieldUser,
    db: TenantDb,
    plot_id: uuid.UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[schemas.PlantingSessionOut]:
    query = select(models.PlantingAiSession).order_by(models.PlantingAiSession.recorded_offline_at.desc())
    if plot_id:
        query = query.where(models.PlantingAiSession.plot_id == plot_id)
    rows = db.scalars(query.limit(limit)).all()
    return [schemas.PlantingSessionOut.model_validate(r) for r in rows]


@router.get("/sessions/{session_id}", response_model=schemas.PlantingSessionOut)
def get_session(session_id: uuid.UUID, user: FieldUser, db: TenantDb) -> schemas.PlantingSessionOut:
    session = db.get(models.PlantingAiSession, session_id)
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    return schemas.PlantingSessionOut.model_validate(session)


@router.post("/sessions/{session_id}/analyse", response_model=schemas.PlantingSessionOut)
def analyse(session_id: uuid.UUID, user: FieldUser, db: TenantDb) -> schemas.PlantingSessionOut:
    """Diagnose the session's photo now. Only the photo goes to the AI provider.
    Low confidence gives "Show this to your agronomist." and no products."""
    session = db.get(models.PlantingAiSession, session_id, with_for_update=True)
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    if not session.image_key:
        raise HTTPException(status.HTTP_409_CONFLICT, "This session has no photo yet.")
    if not jobs.analyse_session(db, user.org_id, session):
        db.rollback()
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "The photo could not be analysed. Try again later.")
    db.commit()
    return schemas.PlantingSessionOut.model_validate(session)
