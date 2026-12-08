"""Intake receipts: read side. Receipts are created through POST /v1/sync/push,
because intake is offline-first (T1). They are append-only."""

from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select

from app import models, schemas
from app.config import get_settings
from app.security import AnyStaff, TenantDb
from app.services.ai import grade_disagreement

router = APIRouter(prefix="/intake", tags=["intake"])

_allocated = (
    select(func.coalesce(func.sum(models.LotLineage.allocated_weight_kg), 0))
    .where(models.LotLineage.source_receipt_id == models.IntakeReceipt.id)
    .correlate(models.IntakeReceipt)
    .scalar_subquery()
)


def receipt_out(r: models.IntakeReceipt, allocated_kg: Decimal | int = 0) -> schemas.ReceiptOut:
    return schemas.ReceiptOut(
        id=r.id,
        receipt_code=r.receipt_code,
        agent_id=r.agent_id,
        farmer_id=r.farmer_id,
        plot_id=r.plot_id,
        collection_center_id=r.collection_center_id,
        coffee_form=r.coffee_form,  # type: ignore[arg-type]
        gross_weight_kg=r.gross_weight_kg,
        net_weight_kg=r.net_weight_kg,
        deduction_reason=r.deduction_reason,
        moisture_pct=r.moisture_pct,
        clerk_grade=r.clerk_grade,  # type: ignore[arg-type]
        ai_defect_pct=r.ai_defect_pct,
        ai_defects=r.ai_defects,
        ai_confidence=r.ai_confidence,
        ai_disagreement=grade_disagreement(
            r.clerk_grade,
            None if r.ai_defect_pct is None else float(r.ai_defect_pct),
            None if r.ai_confidence is None else float(r.ai_confidence),
            get_settings().ai_confidence_threshold,
        ),
        has_photo=r.sample_photo_key is not None,
        unit_price_ugx=r.unit_price_ugx,
        total_paid_ugx=r.total_paid_ugx,
        eudr_stream=r.eudr_stream,  # type: ignore[arg-type]
        allocated_kg=Decimal(allocated_kg),
        recorded_offline_at=r.recorded_offline_at,
        synced_at=r.synced_at,
    )


@router.get("", response_model=list[schemas.ReceiptOut])
def list_receipts(
    user: AnyStaff,
    db: TenantDb,
    eudr_stream: schemas.Stream | None = None,
    farmer_id: uuid.UUID | None = None,
    unallocated: bool = False,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[schemas.ReceiptOut]:
    """Newest first. `unallocated=true` lists receipts with weight still to place in a lot."""
    query = select(models.IntakeReceipt, _allocated).order_by(
        models.IntakeReceipt.recorded_offline_at.desc(), models.IntakeReceipt.id
    )
    if eudr_stream:
        query = query.where(models.IntakeReceipt.eudr_stream == eudr_stream)
    if farmer_id:
        query = query.where(models.IntakeReceipt.farmer_id == farmer_id)
    if unallocated:
        query = query.where(_allocated < models.IntakeReceipt.net_weight_kg)
    rows = db.execute(query.limit(limit).offset(offset)).all()
    return [receipt_out(receipt, allocated) for receipt, allocated in rows]


@router.get("/{receipt_id}", response_model=schemas.ReceiptOut)
def get_receipt(receipt_id: uuid.UUID, user: AnyStaff, db: TenantDb) -> schemas.ReceiptOut:
    row = db.execute(
        select(models.IntakeReceipt, _allocated).where(models.IntakeReceipt.id == receipt_id)
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Receipt not found.")
    return receipt_out(row[0], row[1])
