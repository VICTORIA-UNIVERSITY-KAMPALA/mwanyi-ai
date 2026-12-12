"""AI Plant & Cherry Doctor + Coffee Assistant (features 4 & 6, P1). All output is advisory (T8).

Sessions are created through POST /v1/sync/push (photos and written questions work offline).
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
    """Run AI analysis for a planting session now (photo diagnosis or written question).

    Releases the request DB transaction before calling S3/Gemini so slow external calls
    cannot exhaust the connection pool, and refuses repeated re-analysis once answered.
    """
    session = db.get(models.PlantingAiSession, session_id)
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    if session.ai_recommendation is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This session has already been analysed.")
    feature_type = session.feature_type
    has_image = bool(session.image_key)
    has_prompt = bool(session.user_prompt and session.user_prompt.strip())
    # End read transaction before external I/O.
    db.rollback()

    if feature_type == "disease_pest_scan":
        if not has_image:
            raise HTTPException(status.HTTP_409_CONFLICT, "This session has no photo yet.")
        ok = jobs.analyse_plant_photo(user.org_id, session_id, actor_user_id=user.id)
    elif feature_type == "agronomy_copilot":
        if not has_prompt:
            raise HTTPException(status.HTTP_409_CONFLICT, "This session has no question yet.")
        ok = jobs.answer_copilot_session(user.org_id, session_id, actor_user_id=user.id)
    else:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Unsupported feature_type '{feature_type}'.")

    if not ok:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Could not analyse this session. Try again later.")

    updated = db.get(models.PlantingAiSession, session_id)
    if updated is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Session not found.")
    return schemas.PlantingSessionOut.model_validate(updated)
