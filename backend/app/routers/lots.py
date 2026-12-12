"""Segregated lot tracking, weight reconciliation and evidence packs (feature 3, C1)."""

from __future__ import annotations

import hashlib
import io
import json
import logging
import secrets
import uuid
import zipfile
from collections import Counter, defaultdict
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import models, schemas
from app.config import get_settings
from app.db import get_db, set_share_token_hash, set_tenant
from app.deps import geom_to_geojson, get_outturn_ranges, get_storage
from app.routers.intake import receipt_out
from app.security import CurrentUser, TenantDb, get_otp_service, hash_token, require_roles
from app.services import audit
from app.services.eudr_pack import (
    CustodyRow,
    PackFarmer,
    PackLot,
    PackPlot,
    PackRefused,
    build_evidence_pack,
)
from app.services.lots import (
    ConsentFacts,
    LotFacts,
    SourceFacts,
    check_allocation,
    check_outturn,
    effective_consent,
    generate_receipt_code,
)
from app.services.storage import StorageError

log = logging.getLogger(__name__)
router = APIRouter(prefix="/lots", tags=["lots"])
public_router = APIRouter(prefix="/share", tags=["share"])

LotUser = Annotated[CurrentUser, Depends(require_roles("org_admin", "exporter_manager", "mill_manager"))]
# "Mill / Station Manager: lots, no export" in the role table.
Exporter = Annotated[CurrentUser, Depends(require_roles("org_admin", "exporter_manager"))]
MAX_LINEAGE_DEPTH = 12
MAX_LINEAGE_NODES = 500
SHARE_IP_LIMIT_PER_HOUR = 120


def _lot_or_404(db: Session, lot_id: uuid.UUID, lock: bool = False) -> models.CoffeeLot:
    lot = db.get(models.CoffeeLot, lot_id, with_for_update=lock)
    if lot is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lot not found.")
    return lot


def _inputs_by_form(db: Session, lot_id: uuid.UUID) -> dict[str, Decimal]:
    """Kilograms allocated into a lot, grouped by the coffee form of each source."""
    totals: Counter[str] = Counter()
    from_receipts = db.execute(
        select(models.IntakeReceipt.coffee_form, func.sum(models.LotLineage.allocated_weight_kg))
        .join(models.LotLineage, models.LotLineage.source_receipt_id == models.IntakeReceipt.id)
        .where(models.LotLineage.child_lot_id == lot_id)
        .group_by(models.IntakeReceipt.coffee_form)
    ).all()
    from_lots = db.execute(
        select(models.CoffeeLot.coffee_form, func.sum(models.LotLineage.allocated_weight_kg))
        .join(models.LotLineage, models.LotLineage.parent_lot_id == models.CoffeeLot.id)
        .where(models.LotLineage.child_lot_id == lot_id)
        .group_by(models.CoffeeLot.coffee_form)
    ).all()
    for form, kg in [*from_receipts, *from_lots]:
        totals[form] += kg  # type: ignore[assignment]
    return dict(totals)  # type: ignore[arg-type]


def _outturn(db: Session, lot: models.CoffeeLot) -> schemas.OutturnOut | None:
    if lot.output_weight_kg is None:
        return None
    check = check_outturn(
        _inputs_by_form(db, lot.id), lot.coffee_form, lot.output_weight_kg, get_outturn_ranges()
    )
    return schemas.OutturnOut(
        flagged=check.flagged,
        ratio=check.ratio,
        expected_min_kg=check.expected_min_kg,
        expected_max_kg=check.expected_max_kg,
        reasons=check.reasons,
    )


def _detail(db: Session, lot: models.CoffeeLot) -> schemas.LotDetailOut:
    return schemas.LotDetailOut(**schemas.LotOut.model_validate(lot).model_dump(), outturn=_outturn(db, lot))


@router.post("", response_model=schemas.LotOut, status_code=status.HTTP_201_CREATED)
def create_lot(body: schemas.LotCreateIn, user: LotUser, db: TenantDb) -> schemas.LotOut:
    """Open a lot. Its EUDR stream is fixed here and never changes: a segregated
    lot refuses conventional input, and a conventional lot stays conventional."""
    lot: models.CoffeeLot | None = None
    attempts = 1 if body.lot_code else 3
    for _ in range(attempts):
        candidate = models.CoffeeLot(
            id=uuid.uuid4(),
            org_id=user.org_id,
            lot_code=body.lot_code or generate_receipt_code("LOT", 6),
            stage=body.stage,
            coffee_form=body.coffee_form,
            eudr_stream=body.eudr_stream,
            created_by=user.id,
        )
        try:
            with db.begin_nested():
                db.add(candidate)
                db.flush()
            lot = candidate
            break
        except IntegrityError as exc:
            if body.lot_code:
                raise HTTPException(status.HTTP_409_CONFLICT, "A lot with this code already exists.") from exc
    if lot is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Could not generate a unique lot code. Try again.")
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="lot.create",
        entity="coffee_lot",
        entity_id=lot.id,
        detail={"lot_code": lot.lot_code, "eudr_stream": lot.eudr_stream},
    )
    db.commit()
    db.refresh(lot)
    return schemas.LotOut.model_validate(lot)


@router.get("", response_model=list[schemas.LotOut])
def list_lots(
    user: LotUser,
    db: TenantDb,
    eudr_stream: schemas.Stream | None = None,
    lot_status: Annotated[Literal["open", "closed", "shipped"] | None, Query(alias="status")] = None,
) -> list[schemas.LotOut]:
    query = select(models.CoffeeLot).order_by(models.CoffeeLot.created_at.desc()).limit(500)
    if eudr_stream:
        query = query.where(models.CoffeeLot.eudr_stream == eudr_stream)
    if lot_status:
        query = query.where(models.CoffeeLot.status == lot_status)
    return [schemas.LotOut.model_validate(lot) for lot in db.scalars(query).all()]


@router.get("/{lot_id}", response_model=schemas.LotDetailOut)
def get_lot(lot_id: uuid.UUID, user: LotUser, db: TenantDb) -> schemas.LotDetailOut:
    return _detail(db, _lot_or_404(db, lot_id))


@router.post(
    "/{lot_id}/allocations", response_model=schemas.AllocationOut, status_code=status.HTTP_201_CREATED
)
def allocate(
    lot_id: uuid.UUID, body: schemas.AllocationIn, user: LotUser, db: TenantDb
) -> schemas.AllocationOut:
    """Put weight from one receipt or one closed lot into this lot.

    Both rows are locked in deterministic UUID order to prevent deadlocks and
    prevent two concurrent requests from allocating the same kilograms.
    """
    if (body.source_receipt_id is None) == (body.parent_lot_id is None):
        raise HTTPException(422, "Give exactly one of source_receipt_id or parent_lot_id.")

    if body.source_receipt_id is not None:
        child = _lot_or_404(db, lot_id, lock=True)
        receipt = db.get(models.IntakeReceipt, body.source_receipt_id, with_for_update=True)
        if receipt is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Receipt not found.")
        source = SourceFacts(
            "receipt", receipt.id, receipt.eudr_stream, receipt.net_weight_kg, code=receipt.receipt_code
        )
        source_filter = models.LotLineage.source_receipt_id == receipt.id
    else:
        parent_id = body.parent_lot_id
        assert parent_id is not None
        if parent_id == lot_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "A lot cannot be its own source.")
        # Lock both coffee_lots rows in canonical UUID order to eliminate lock-order deadlocks.
        first_id, second_id = (lot_id, parent_id) if str(lot_id) < str(parent_id) else (parent_id, lot_id)
        first = _lot_or_404(db, first_id, lock=True)
        second = _lot_or_404(db, second_id, lock=True)
        child, parent = (first, second) if first.id == lot_id else (second, first)
        # Prevent EUDR double-counting: a lot that already issued a pack cannot feed another lot.
        existing_pack = db.scalar(
            select(models.EudrEvidencePack.id)
            .where(models.EudrEvidencePack.lot_id == parent.id)
            .limit(1)
        )
        if existing_pack is not None:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"Lot {parent.lot_code} already has an issued evidence pack and cannot be re-allocated.",
            )
        source = SourceFacts(
            "lot",
            parent.id,
            parent.eudr_stream,
            parent.output_weight_kg,
            status=parent.status,
            code=parent.lot_code,
        )
        source_filter = models.LotLineage.parent_lot_id == parent.id

    already = db.scalar(
        select(func.coalesce(func.sum(models.LotLineage.allocated_weight_kg), 0)).where(source_filter)
    )
    decision = check_allocation(
        LotFacts(child.id, child.eudr_stream, child.status, child.lot_code),
        source,
        body.weight_kg,
        already or 0,
    )
    if not decision.ok:
        audit.record(
            db,
            org_id=user.org_id,
            actor_user_id=user.id,
            action="lot.allocation_refused",
            entity="coffee_lot",
            entity_id=child.id,
            detail={"source_kind": source.kind, "source_id": source.id, "reason": decision.reason},
        )
        db.commit()
        raise HTTPException(status.HTTP_409_CONFLICT, decision.reason)

    row = models.LotLineage(
        id=uuid.uuid4(),
        org_id=user.org_id,
        child_lot_id=child.id,
        parent_lot_id=body.parent_lot_id,
        source_receipt_id=body.source_receipt_id,
        allocated_weight_kg=body.weight_kg,
    )
    db.add(row)
    child.input_weight_kg = child.input_weight_kg + body.weight_kg
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="lot.allocate",
        entity="coffee_lot",
        entity_id=child.id,
        detail={"source_kind": source.kind, "source_id": source.id, "weight_kg": body.weight_kg},
    )
    db.commit()
    return schemas.AllocationOut(
        id=row.id,
        lot=schemas.LotOut.model_validate(child),
        source_remaining_kg=(decision.remaining_kg or Decimal(0)) - body.weight_kg,
    )


@router.post("/{lot_id}/close", response_model=schemas.LotDetailOut)
def close_lot(
    lot_id: uuid.UUID, body: schemas.LotCloseIn, user: LotUser, db: TenantDb
) -> schemas.LotDetailOut:
    """Record the weighed output and close the lot. Out-turn outside the expected
    range is flagged in the response and the audit log. It does not block closing."""
    lot = _lot_or_404(db, lot_id, lock=True)
    if lot.status != "open":
        raise HTTPException(status.HTTP_409_CONFLICT, f"Lot {lot.lot_code} is already {lot.status}.")
    if lot.input_weight_kg <= 0:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "The lot has no input. Allocate receipts or lots first."
        )
    if body.output_weight_kg > lot.input_weight_kg:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Output {body.output_weight_kg} kg is more than the input {lot.input_weight_kg} kg.",
        )
    lot.output_weight_kg = body.output_weight_kg
    lot.avg_moisture_pct = body.avg_moisture_pct
    lot.status = "closed"
    db.flush()
    detail = _detail(db, lot)
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="lot.close",
        entity="coffee_lot",
        entity_id=lot.id,
        detail={
            "output_weight_kg": body.output_weight_kg,
            "outturn_flagged": bool(detail.outturn and detail.outturn.flagged),
            "reasons": detail.outturn.reasons if detail.outturn else [],
        },
    )
    db.commit()
    return detail


@router.post("/{lot_id}/ship", response_model=schemas.LotDetailOut)
def ship_lot(lot_id: uuid.UUID, user: Exporter, db: TenantDb) -> schemas.LotDetailOut:
    """Mark a closed lot as shipped so it can no longer feed other lots."""
    lot = _lot_or_404(db, lot_id, lock=True)
    if lot.status != "closed":
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"Only closed lots can be shipped (lot is {lot.status})."
        )
    lot.status = "shipped"
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="lot.ship",
        entity="coffee_lot",
        entity_id=lot.id,
        detail={"lot_code": lot.lot_code},
    )
    db.commit()
    return _detail(db, lot)


def _lineage_node_bounded(db: Session, root: models.CoffeeLot) -> schemas.LineageNode:
    """Breadth-first, cycle-safe, bounded lineage load (eliminates exponential DAG DoS and N+1)."""
    lots_by_id: dict[uuid.UUID, models.CoffeeLot] = {root.id: root}
    edges_by_child: dict[uuid.UUID, list[models.LotLineage]] = defaultdict(list)
    receipt_ids: set[uuid.UUID] = set()
    frontier = {root.id}
    visited_lots: set[uuid.UUID] = set()

    for _ in range(MAX_LINEAGE_DEPTH):
        pending = frontier - visited_lots
        if not pending:
            break
        visited_lots |= pending
        rows = db.scalars(
            select(models.LotLineage)
            .where(models.LotLineage.child_lot_id.in_(pending))
            .order_by(models.LotLineage.created_at, models.LotLineage.id)
        ).all()
        next_lot_ids: set[uuid.UUID] = set()
        for row in rows:
            edges_by_child[row.child_lot_id].append(row)
            if row.source_receipt_id is not None:
                receipt_ids.add(row.source_receipt_id)
            elif row.parent_lot_id is not None and row.parent_lot_id not in lots_by_id:
                next_lot_ids.add(row.parent_lot_id)
        if len(lots_by_id) + len(next_lot_ids) > MAX_LINEAGE_NODES:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                f"Lot lineage exceeds {MAX_LINEAGE_NODES} lots and cannot be expanded in one tree.",
            )
        if next_lot_ids:
            parents = db.scalars(
                select(models.CoffeeLot).where(models.CoffeeLot.id.in_(next_lot_ids))
            ).all()
            for parent in parents:
                lots_by_id[parent.id] = parent
        frontier = next_lot_ids

    receipts_by_id: dict[uuid.UUID, models.IntakeReceipt] = {}
    allocated_by_receipt: dict[uuid.UUID, Decimal] = {}
    if receipt_ids:
        recs = db.scalars(
            select(models.IntakeReceipt).where(models.IntakeReceipt.id.in_(receipt_ids))
        ).all()
        for rec in recs:
            receipts_by_id[rec.id] = rec
        totals = db.execute(
            select(
                models.LotLineage.source_receipt_id,
                func.coalesce(func.sum(models.LotLineage.allocated_weight_kg), 0),
            )
            .where(models.LotLineage.source_receipt_id.in_(receipt_ids))
            .group_by(models.LotLineage.source_receipt_id)
        ).all()
        for rid, total in totals:
            if rid is not None:
                allocated_by_receipt[rid] = Decimal(total)

    memo: dict[uuid.UUID, schemas.LineageNode] = {}
    emitted = [0]

    def build(lot_id: uuid.UUID, depth: int, path: frozenset[uuid.UUID]) -> schemas.LineageNode:
        if lot_id in memo:
            return memo[lot_id]
        lot = lots_by_id[lot_id]
        inputs: list[schemas.LineageInput] = []
        if depth < MAX_LINEAGE_DEPTH and emitted[0] < MAX_LINEAGE_NODES:
            for row in edges_by_child.get(lot_id, ()):
                if emitted[0] >= MAX_LINEAGE_NODES:
                    break
                if row.source_receipt_id is not None:
                    rec = receipts_by_id.get(row.source_receipt_id)
                    if rec is not None:
                        emitted[0] += 1
                        inputs.append(
                            schemas.LineageInput(
                                allocated_weight_kg=row.allocated_weight_kg,
                                receipt=receipt_out(rec, allocated_by_receipt.get(rec.id, Decimal(0))),
                            )
                        )
                elif (
                    row.parent_lot_id is not None
                    and row.parent_lot_id in lots_by_id
                    and row.parent_lot_id not in path
                ):
                    emitted[0] += 1
                    inputs.append(
                        schemas.LineageInput(
                            allocated_weight_kg=row.allocated_weight_kg,
                            lot=build(row.parent_lot_id, depth + 1, path | {row.parent_lot_id}),
                        )
                    )
        node = schemas.LineageNode(lot=schemas.LotOut.model_validate(lot), inputs=inputs)
        memo[lot_id] = node
        return node

    return build(root.id, 0, frozenset({root.id}))


@router.get("/{lot_id}/lineage", response_model=schemas.LineageNode)
def lineage(lot_id: uuid.UUID, user: LotUser, db: TenantDb) -> schemas.LineageNode:
    """Farm receipt -> collection batch -> washing or dry mill lot -> export lot, as a bounded tree."""
    return _lineage_node_bounded(db, _lot_or_404(db, lot_id))


# --- evidence packs ---------------------------------------------------------


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def gather_pack_inputs(
    db: Session, lot: models.CoffeeLot
) -> tuple[list[PackPlot], list[PackFarmer], list[CustodyRow]]:
    """Walk the lot's whole lineage and batch-load plots, checks and consents (no N+1)."""
    custody: list[CustodyRow] = []
    receipts: dict[uuid.UUID, models.IntakeReceipt] = {}
    seen: set[uuid.UUID] = set()
    frontier = [lot]
    for _ in range(MAX_LINEAGE_DEPTH):
        next_frontier: list[models.CoffeeLot] = []
        for child in frontier:
            if child.id in seen:
                continue
            seen.add(child.id)
            rows = db.scalars(
                select(models.LotLineage).where(models.LotLineage.child_lot_id == child.id)
            ).all()
            for row in rows:
                if row.source_receipt_id is not None:
                    receipt = db.get(models.IntakeReceipt, row.source_receipt_id)
                    if receipt is None:
                        raise PackRefused(f"Receipt {row.source_receipt_id} is missing from lineage.")
                    receipts[receipt.id] = receipt
                    custody.append(
                        CustodyRow(
                            kind="receipt",
                            source_code=receipt.receipt_code,
                            into_lot_code=child.lot_code,
                            weight_kg=row.allocated_weight_kg,
                            coffee_form=receipt.coffee_form,
                            eudr_stream=receipt.eudr_stream,
                            recorded_at=receipt.recorded_offline_at.isoformat(),
                            farmer_id=str(receipt.farmer_id),
                            plot_id=str(receipt.plot_id) if receipt.plot_id else "",
                        )
                    )
                elif row.parent_lot_id is not None:
                    parent = db.get(models.CoffeeLot, row.parent_lot_id)
                    if parent is None:
                        raise PackRefused(f"Parent lot {row.parent_lot_id} is missing from lineage.")
                    next_frontier.append(parent)
                    custody.append(
                        CustodyRow(
                            kind="lot_transfer",
                            source_code=parent.lot_code,
                            into_lot_code=child.lot_code,
                            weight_kg=row.allocated_weight_kg,
                            coffee_form=parent.coffee_form,
                            eudr_stream=parent.eudr_stream,
                            recorded_at=row.created_at.isoformat(),
                        )
                    )
        frontier = next_frontier
        if not frontier:
            break
    else:
        raise PackRefused("The lot's lineage is too deep to export.")

    plot_ids = {r.plot_id for r in receipts.values() if r.plot_id}
    farmer_ids = {r.farmer_id for r in receipts.values()}
    farmers = (
        {f.id: f for f in db.scalars(select(models.Farmer).where(models.Farmer.id.in_(farmer_ids))).all()}
        if farmer_ids
        else {}
    )

    # Batch-load latest valid non-manual deforestation check per plot.
    latest_valid_check: dict[uuid.UUID, models.PlotDeforestationCheck] = {}
    latest_any_check: dict[uuid.UUID, models.PlotDeforestationCheck] = {}
    if plot_ids:
        all_checks = db.scalars(
            select(models.PlotDeforestationCheck)
            .where(
                models.PlotDeforestationCheck.plot_id.in_(plot_ids),
                models.PlotDeforestationCheck.provider != "manual",
            )
            .order_by(models.PlotDeforestationCheck.checked_at.desc())
        ).all()
        for chk in all_checks:
            latest_any_check.setdefault(chk.plot_id, chk)
            if chk.result != "error":
                latest_valid_check.setdefault(chk.plot_id, chk)

    pack_plots: list[PackPlot] = []
    if plot_ids:
        for plot in db.scalars(select(models.FarmPlot).where(models.FarmPlot.id.in_(plot_ids))).all():
            check = latest_valid_check.get(plot.id) or latest_any_check.get(plot.id)
            farmer = farmers.get(plot.farmer_id)
            pack_plots.append(
                PackPlot(
                    plot_id=str(plot.id),
                    farmer_id=str(plot.farmer_id),
                    producer_name=farmer.full_name if farmer else "",
                    production_place=plot.plot_name or f"Plot {str(plot.id)[:8]}",
                    geometry=geom_to_geojson(plot.geom),
                    area_hectares=plot.area_hectares,
                    risk_status=plot.eudr_risk_status,
                    screening_provider=check.provider if check else None,
                    screening_dataset_version=check.dataset_version if check else None,
                    screening_result=check.result if check else None,
                    screening_checked_at=_iso(check.checked_at) if check else None,
                    reviewed=plot.risk_reviewed_by is not None,
                    review_note=plot.risk_review_note,
                    overlap_flag=plot.overlap_flag,
                )
            )

    # Batch-load all consents for farmers in lineage.
    consents_by_farmer: dict[uuid.UUID, list[models.ConsentRecord]] = defaultdict(list)
    if farmer_ids:
        all_consents = db.scalars(
            select(models.ConsentRecord)
            .where(models.ConsentRecord.farmer_id.in_(farmer_ids))
            .order_by(models.ConsentRecord.recorded_offline_at.desc(), models.ConsentRecord.id.desc())
        ).all()
        for rec in all_consents:
            consents_by_farmer[rec.farmer_id].append(rec)

    pack_farmers: list[PackFarmer] = []
    for farmer in farmers.values():
        records = consents_by_farmer.get(farmer.id, [])
        facts_to_row = [
            (ConsentFacts(c.granted, c.withdrawn_at, c.recorded_offline_at), c) for c in records
        ]
        current = effective_consent(f for f, _ in facts_to_row)
        chosen = next((c for f, c in facts_to_row if f == current), None) if current else None
        pack_farmers.append(
            PackFarmer(
                farmer_id=str(farmer.id),
                full_name=farmer.full_name,
                maaif_registration_no=farmer.maaif_registration_no,
                land_tenure=farmer.land_tenure,
                labour_declaration=farmer.labour_declaration,
                consent_granted=bool(current and current.granted and current.withdrawn_at is None),
                consent_text_version=chosen.consent_text_version if chosen else None,
                consent_recorded_at=_iso(current.recorded_offline_at) if current else None,
            )
        )
    return pack_plots, pack_farmers, custody


@router.post("/{lot_id}/evidence-pack", response_model=schemas.PackOut, status_code=status.HTTP_201_CREATED)
def issue_pack(lot_id: uuid.UUID, user: Exporter, db: TenantDb) -> schemas.PackOut:
    """Issue an evidence pack for a closed, segregated lot. Refused (409, with the
    reason) for anything else. Each lot may issue at most one pack (prevents double-counting)."""
    lot = _lot_or_404(db, lot_id, lock=True)
    existing = db.scalar(
        select(models.EudrEvidencePack.id).where(models.EudrEvidencePack.lot_id == lot.id).limit(1)
    )
    if existing is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Lot {lot.lot_code} already has an issued evidence pack ({existing}).",
        )
    org = db.get(models.Organization, user.org_id)
    issued_at = datetime.now(UTC).replace(microsecond=0)
    try:
        plots, farmers, custody = gather_pack_inputs(db, lot)
        pack = build_evidence_pack(
            PackLot(
                lot_code=lot.lot_code,
                stage=lot.stage,
                coffee_form=lot.coffee_form,
                eudr_stream=lot.eudr_stream,
                status=lot.status,
                input_weight_kg=lot.input_weight_kg,
                output_weight_kg=lot.output_weight_kg,
                org_name=org.name if org else "",
                country_code=(org.country_code.strip() if org and org.country_code else "UG"),
                maaif_license_no=org.maaif_license_no if org else None,
            ),
            plots,
            farmers,
            custody,
            issued_at,
            allow_stub_screening=get_settings().allow_stub_packs,
        )
    except PackRefused as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc

    pack_id = uuid.uuid4()
    key = f"{user.org_id}/packs/{pack_id}.zip"
    storage = get_storage()
    try:
        storage.put(key, pack.zip_bytes, "application/zip")
    except StorageError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Could not save evidence pack to storage.") from exc

    try:
        row = models.EudrEvidencePack(
            id=pack_id,
            org_id=user.org_id,
            lot_id=lot.id,
            plot_count=pack.plot_count,
            total_weight_kg=pack.total_weight_kg,
            storage_key=key,
            manifest_sha256=pack.manifest_sha256,
            issued_by=user.id,
            issued_at=issued_at,
        )
        db.add(row)
        db.flush()
        audit.record(
            db,
            org_id=user.org_id,
            actor_user_id=user.id,
            action="pack.issue",
            entity="eudr_evidence_pack",
            entity_id=pack_id,
            detail={
                "lot_code": lot.lot_code,
                "manifest_sha256": pack.manifest_sha256,
                "plot_count": pack.plot_count,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        try:
            storage.delete(key)
        except StorageError:
            log.warning("Failed to clean up orphan pack object %s", key)
        raise
    return schemas.PackOut.model_validate(row)


@router.get("/{lot_id}/evidence-packs", response_model=list[schemas.PackOut])
def list_packs(lot_id: uuid.UUID, user: LotUser, db: TenantDb) -> list[schemas.PackOut]:
    _lot_or_404(db, lot_id)
    rows = db.scalars(
        select(models.EudrEvidencePack)
        .where(models.EudrEvidencePack.lot_id == lot_id)
        .order_by(models.EudrEvidencePack.issued_at.desc())
    ).all()
    return [schemas.PackOut.model_validate(r) for r in rows]


def _pack_or_404(db: Session, pack_id: uuid.UUID, *, lock: bool = False) -> models.EudrEvidencePack:
    pack = db.get(models.EudrEvidencePack, pack_id, with_for_update=lock)
    if pack is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Evidence pack not found.")
    return pack


@router.get("/packs/{pack_id}/download")
def download_pack(pack_id: uuid.UUID, user: Exporter, db: TenantDb) -> Response:
    pack = _pack_or_404(db, pack_id, lock=False)
    pack_id_val, storage_key, expected_sha = pack.id, pack.storage_key, pack.manifest_sha256
    # Read from storage outside the write transaction.
    db.rollback()
    data = _read_and_verify_pack(storage_key, expected_sha)
    set_tenant(db, user.org_id)
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="pack.export",
        entity="eudr_evidence_pack",
        entity_id=pack_id_val,
    )
    db.commit()
    return _zip_response(data, pack_id_val)


@router.post("/packs/{pack_id}/share", response_model=schemas.ShareOut, status_code=status.HTTP_201_CREATED)
def create_share(
    pack_id: uuid.UUID, body: schemas.ShareCreateIn, user: Exporter, db: TenantDb
) -> schemas.ShareOut:
    """Create the importer's read-only link (P6). It expires, and a new link
    replaces the old one. The token is shown once and stored only as a hash."""
    pack = _pack_or_404(db, pack_id, lock=True)
    token = secrets.token_urlsafe(32)
    pack.share_token_hash = hash_token(token)
    pack.share_expires_at = datetime.now(UTC) + timedelta(days=body.expires_in_days)
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="pack.share",
        entity="eudr_evidence_pack",
        entity_id=pack.id,
        detail={"expires_at": pack.share_expires_at},
    )
    db.commit()
    return schemas.ShareOut(token=token, path=f"/v1/share/{token}", expires_at=pack.share_expires_at)


@router.delete("/packs/{pack_id}/share", status_code=status.HTTP_204_NO_CONTENT)
def revoke_share(pack_id: uuid.UUID, user: Exporter, db: TenantDb) -> None:
    pack = _pack_or_404(db, pack_id, lock=True)
    pack.share_token_hash = None
    pack.share_expires_at = None
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="pack.share_revoke",
        entity="eudr_evidence_pack",
        entity_id=pack.id,
    )
    db.commit()


def _read_and_verify_pack(storage_key: str, expected_manifest_sha256: str) -> bytes:
    try:
        data = get_storage().get(storage_key, max_bytes=50_000_000)
    except StorageError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The pack file is missing from storage.") from exc
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            manifest_bytes = zf.read("manifest.json")
    except (zipfile.BadZipFile, KeyError) as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Stored evidence pack is corrupt.") from exc
    if hashlib.sha256(manifest_bytes).hexdigest() != expected_manifest_sha256:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Evidence pack integrity check failed.")
    return data


def _zip_response(data: bytes, pack_id: uuid.UUID) -> Response:
    return Response(
        content=data,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="evidence-pack-{pack_id}.zip"',
            "Cache-Control": "private, no-store",
            "Referrer-Policy": "no-referrer",
        },
    )


# --- public, read-only share (no account) -----------------------------------

_SHARE_NOT_FOUND = HTTPException(status.HTTP_404_NOT_FOUND, "This link is not valid or has expired.")


def _check_share_rate(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    if get_otp_service()._store.incr(f"share:ip:{ip}", 3600) > SHARE_IP_LIMIT_PER_HOUR:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests. Try again later.")


def _shared_pack(db: Session, token: str) -> models.EudrEvidencePack:
    if not 20 <= len(token) <= 100:
        raise _SHARE_NOT_FOUND
    token_hash = hash_token(token)
    set_share_token_hash(db, token_hash)  # RLS `share_lookup`: this one pack, read-only
    pack = db.scalar(
        select(models.EudrEvidencePack).where(models.EudrEvidencePack.share_token_hash == token_hash)
    )
    if pack is None or pack.share_expires_at is None or pack.share_expires_at <= datetime.now(UTC):
        raise _SHARE_NOT_FOUND
    set_tenant(db, pack.org_id)  # from here the session reads that one organization
    return pack


def _audit_share(db: Session, org_id: uuid.UUID, pack_id: uuid.UUID, action: str) -> None:
    set_tenant(db, org_id)
    audit.record(
        db,
        org_id=org_id,
        actor_user_id=None,
        action=action,
        entity="eudr_evidence_pack",
        entity_id=pack_id,
    )
    db.commit()


@public_router.get("/{token}", response_model=schemas.SharedPackOut)
def shared_pack(
    token: str, request: Request, response: Response, db: Annotated[Session, Depends(get_db)]
) -> schemas.SharedPackOut:
    """What the importer sees: lot summary, plot count, weights, screening summary
    and the manifest checksum (Flow G)."""
    _check_share_rate(request)
    pack = _shared_pack(db, token)
    lot = db.get(models.CoffeeLot, pack.lot_id)
    if lot is None:
        raise _SHARE_NOT_FOUND
    pack_id, org_id, storage_key, manifest_sha = pack.id, pack.org_id, pack.storage_key, pack.manifest_sha256
    lot_code, stage, coffee_form = lot.lot_code, lot.stage, lot.coffee_form
    plot_count, total_weight = pack.plot_count, pack.total_weight_kg
    issued_at, expires_at = pack.issued_at, pack.share_expires_at
    db.rollback()

    data = _read_and_verify_pack(storage_key, manifest_sha)
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            manifest = json.loads(zf.read("manifest.json"))
            screening = json.loads(zf.read("screening_report.json"))
    except (zipfile.BadZipFile, KeyError, ValueError) as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Stored evidence pack is corrupt.") from exc

    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    out = schemas.SharedPackOut(
        lot_code=lot_code,
        stage=stage,
        coffee_form=coffee_form,
        plot_count=plot_count,
        total_weight_kg=total_weight,
        manifest_sha256=manifest_sha,
        issued_at=issued_at,
        expires_at=expires_at,  # type: ignore[arg-type]
        screening_summary=dict(
            Counter(str(p.get("risk_status") or p.get("result")) for p in screening.get("plots", []))
        ),
        warnings=list(manifest.get("warnings", [])),
        files=list(manifest.get("files", [])),
    )
    _audit_share(db, org_id, pack_id, "pack.share_view")
    return out


@public_router.get("/{token}/download")
def shared_pack_download(
    token: str, request: Request, db: Annotated[Session, Depends(get_db)]
) -> Response:
    _check_share_rate(request)
    pack = _shared_pack(db, token)
    pack_id, org_id, storage_key, manifest_sha = pack.id, pack.org_id, pack.storage_key, pack.manifest_sha256
    db.rollback()
    data = _read_and_verify_pack(storage_key, manifest_sha)
    _audit_share(db, org_id, pack_id, "pack.share_download")
    return _zip_response(data, pack_id)
