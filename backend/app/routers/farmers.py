"""Farmer registry, plots, consent, CSV import and risk review (feature 1)."""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, UploadFile, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError

from app import jobs, models, schemas
from app.deps import farmer_out, geojson_to_geom, plot_out
from app.routers.sync import flag_overlaps
from app.security import AnyStaff, CurrentUser, TenantDb, require_roles
from app.services import audit
from app.services.csv_import import parse_farmer_csv
from app.services.screening import check_risk_review

router = APIRouter(prefix="/farmers", tags=["farmers"])

Reviewer = Annotated[CurrentUser, Depends(require_roles("org_admin", "exporter_manager"))]
MAX_CSV_BYTES = 2_000_000


def _new_id() -> uuid.UUID:
    return getattr(uuid, "uuid7", uuid.uuid4)()  # uuid7 from Python 3.14


def _farmer_or_404(db: TenantDb, farmer_id: uuid.UUID) -> models.Farmer:
    farmer = db.get(models.Farmer, farmer_id)
    if farmer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Farmer not found.")
    return farmer


@router.get("", response_model=list[schemas.FarmerOut])
def list_farmers(
    user: AnyStaff,
    db: TenantDb,
    q: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[schemas.FarmerOut]:
    query = select(models.Farmer).order_by(models.Farmer.full_name, models.Farmer.id)
    if q:
        query = query.where(
            or_(
                models.Farmer.full_name.icontains(q, autoescape=True),
                models.Farmer.phone_e164.contains(q, autoescape=True),
                models.Farmer.maaif_registration_no.icontains(q, autoescape=True),
            )
        )
    return [farmer_out(f) for f in db.scalars(query.limit(limit).offset(offset)).all()]


# Declared before "/{farmer_id}" so "plots" is not read as a farmer id.
@router.get("/plots/review", response_model=list[schemas.PlotReviewOut])
def plots_for_review(
    user: Reviewer,
    db: TenantDb,
    risk_status: Annotated[schemas.RiskStatus, Query(alias="status")] = "needs_review",
) -> list[schemas.PlotReviewOut]:
    """Plots waiting for a person's decision, with batched screening evidence (no N+1)."""
    rows = db.execute(
        select(models.FarmPlot, models.Farmer.full_name)
        .join(models.Farmer, models.Farmer.id == models.FarmPlot.farmer_id)
        .where(models.FarmPlot.eudr_risk_status == risk_status)
        .order_by(models.FarmPlot.synced_at)
        .limit(200)
    ).all()
    if not rows:
        return []
    plot_ids = [plot.id for plot, _ in rows]
    checks_by_plot: dict[uuid.UUID, list[models.PlotDeforestationCheck]] = defaultdict(list)
    all_checks = db.scalars(
        select(models.PlotDeforestationCheck)
        .where(models.PlotDeforestationCheck.plot_id.in_(plot_ids))
        .order_by(models.PlotDeforestationCheck.checked_at.desc())
    ).all()
    for check in all_checks:
        bucket = checks_by_plot[check.plot_id]
        if len(bucket) < 5:
            bucket.append(check)
    return [
        schemas.PlotReviewOut(
            plot=plot_out(plot),
            farmer_name=farmer_name,
            checks=[schemas.ScreeningCheckOut.model_validate(c) for c in checks_by_plot[plot.id]],
        )
        for plot, farmer_name in rows
    ]


@router.post("/plots/{plot_id}/risk-review", response_model=schemas.PlotOut)
def review_plot(
    plot_id: uuid.UUID, body: schemas.RiskReviewIn, user: Reviewer, db: TenantDb
) -> schemas.PlotOut:
    """An exporter user resolves `needs_review`, with a note. The decision is stored as evidence."""
    plot = db.get(models.FarmPlot, plot_id, with_for_update=True)
    if plot is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plot not found.")
    refusal = check_risk_review(plot.eudr_risk_status, body.decision, body.note)
    if refusal:
        raise HTTPException(status.HTTP_409_CONFLICT, refusal)
    plot.eudr_risk_status = body.decision
    plot.risk_reviewed_by = user.id
    plot.risk_review_note = body.note.strip()
    db.add(
        models.PlotDeforestationCheck(
            org_id=user.org_id,
            plot_id=plot.id,
            provider="manual",
            result=body.decision,
            payload={"reviewed_by": str(user.id), "note": body.note.strip()},
        )
    )
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="plot.risk_review",
        entity="farm_plot",
        entity_id=plot.id,
        detail={"decision": body.decision},
    )
    db.commit()
    return plot_out(plot)


@router.post("/plots/{plot_id}/screen", status_code=status.HTTP_202_ACCEPTED)
def rescreen_plot(
    plot_id: uuid.UUID, background: BackgroundTasks, user: Reviewer, db: TenantDb
) -> dict[str, Literal["queued"]]:
    """Run screening again, for example after a provider error."""
    if db.get(models.FarmPlot, plot_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plot not found.")
    jobs.enqueue(db, user.org_id, "run_screening", plot_id)
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="plot.rescreen",
        entity="farm_plot",
        entity_id=plot_id,
    )
    db.commit()
    background.add_task(jobs.drain_jobs, 5)
    return {"status": "queued"}


@router.post("/import", response_model=schemas.ImportOut)
def import_csv(
    file: UploadFile, background: BackgroundTasks, user: Reviewer, db: TenantDb
) -> schemas.ImportOut:
    """Import an existing farmer list (P8). Synchronous `def` so FastAPI runs it in the
    worker threadpool instead of blocking the asyncio event loop.

    Each row needs a granted consent. Farmers already present are skipped.
    """
    raw = file.file.read(MAX_CSV_BYTES + 1)
    if len(raw) > MAX_CSV_BYTES:
        raise HTTPException(413, "The file is too large.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(422, "The file must be UTF-8 CSV.") from exc
    parsed = parse_farmer_csv(text)
    errors = list(parsed.errors)
    created = skipped = queued_plots = 0
    now = datetime.now(UTC)
    for row in parsed.rows:
        # Match existing farmer by MAAIF registration number OR (name + phone) when phone is known.
        match_clauses = []
        if row.maaif_registration_no:
            match_clauses.append(models.Farmer.maaif_registration_no == row.maaif_registration_no)
        if row.phone_e164:
            match_clauses.append(
                and_(
                    func.lower(models.Farmer.full_name) == row.full_name.lower(),
                    models.Farmer.phone_e164 == row.phone_e164,
                )
            )
        if not match_clauses:
            match_clauses.append(
                and_(
                    func.lower(models.Farmer.full_name) == row.full_name.lower(),
                    models.Farmer.phone_e164.is_(None),
                )
            )
        if db.scalar(select(models.Farmer.id).where(or_(*match_clauses)).limit(1)) is not None:
            skipped += 1
            continue
        try:
            with db.begin_nested():
                farmer = models.Farmer(
                    id=_new_id(),
                    org_id=user.org_id,
                    full_name=row.full_name,
                    phone_e164=row.phone_e164,
                    preferred_lang=row.preferred_lang,
                    maaif_registration_no=row.maaif_registration_no,
                    land_tenure=row.land_tenure,
                    labour_declaration=row.labour_declaration,
                    created_by=user.id,
                    recorded_offline_at=now,
                )
                db.add(farmer)
                db.flush()
                db.add(
                    models.ConsentRecord(
                        id=_new_id(),
                        org_id=user.org_id,
                        farmer_id=farmer.id,
                        consent_text_version=row.consent_text_version,
                        language=row.preferred_lang,
                        granted=True,
                        method=row.consent_method,
                        recorded_by=user.id,
                        recorded_offline_at=row.consent_recorded_at,
                    )
                )
                if row.plot:
                    plot = models.FarmPlot(
                        id=_new_id(),
                        org_id=user.org_id,
                        farmer_id=farmer.id,
                        plot_name=row.plot["plot_name"],
                        coffee_variety=row.plot["coffee_variety"],
                        area_hectares=row.plot["area_hectares"],
                        geom=geojson_to_geom(row.plot["geometry"]),
                        capture_method="imported",
                        recorded_offline_at=now,
                    )
                    db.add(plot)
                    db.flush()
                    flag_overlaps(db, plot, row.plot["geometry"])
                    jobs.enqueue(db, user.org_id, "run_screening", plot.id)
                    queued_plots += 1
                db.flush()
        except IntegrityError:
            errors.append({"line": row.line, "error": "This row conflicts with a record already saved."})
            continue
        created += 1
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="farmer.import",
        entity="farmer",
        detail={"created": created, "skipped": skipped, "errors": len(errors)},
    )
    db.commit()
    if queued_plots > 0:
        background.add_task(jobs.drain_jobs, min(50, queued_plots))
    return schemas.ImportOut(created=created, skipped=skipped, errors=errors)


@router.get("/{farmer_id}", response_model=schemas.FarmerDetailOut)
def get_farmer(farmer_id: uuid.UUID, user: AnyStaff, db: TenantDb) -> schemas.FarmerDetailOut:
    """The farmer's full profile. This is also the copy a farmer may ask for (C4)."""
    farmer = _farmer_or_404(db, farmer_id)
    plots = db.scalars(select(models.FarmPlot).where(models.FarmPlot.farmer_id == farmer_id)).all()
    consents = db.scalars(
        select(models.ConsentRecord)
        .where(models.ConsentRecord.farmer_id == farmer_id)
        .order_by(models.ConsentRecord.recorded_offline_at.desc())
    ).all()
    return schemas.FarmerDetailOut(
        **farmer_out(farmer).model_dump(),
        plots=[plot_out(p) for p in plots],
        consents=[schemas.ConsentOut.model_validate(c) for c in consents],
    )


@router.get("/{farmer_id}/plots", response_model=list[schemas.PlotOut])
def list_plots(farmer_id: uuid.UUID, user: AnyStaff, db: TenantDb) -> list[schemas.PlotOut]:
    _farmer_or_404(db, farmer_id)
    plots = db.scalars(select(models.FarmPlot).where(models.FarmPlot.farmer_id == farmer_id)).all()
    return [plot_out(p) for p in plots]


@router.post("/{farmer_id}/consent", response_model=schemas.ConsentOut, status_code=status.HTTP_201_CREATED)
def record_consent(
    farmer_id: uuid.UUID, body: schemas.ConsentCreateIn, user: AnyStaff, db: TenantDb
) -> schemas.ConsentOut:
    """Record a new consent answer, or withdraw the current one (`withdraw: true`).
    From then on the farmer's deliveries go to the conventional stream."""
    farmer = _farmer_or_404(db, farmer_id)
    now = datetime.now(UTC)
    record = models.ConsentRecord(
        id=body.id or _new_id(),
        org_id=user.org_id,
        farmer_id=farmer_id,
        consent_text_version=body.consent_text_version,
        language=body.language,
        granted=body.granted and not body.withdraw,
        method=body.method,
        recorded_by=user.id,
        recorded_offline_at=now,
        withdrawn_at=now if body.withdraw else None,
    )
    db.add(record)
    farmer.updated_at = now
    try:
        db.flush()
    except IntegrityError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, "This consent record already exists.") from exc
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="consent.withdraw" if body.withdraw else "consent.record",
        entity="consent_record",
        entity_id=record.id,
        detail={"farmer_id": farmer_id, "granted": record.granted},
    )
    db.commit()
    return schemas.ConsentOut.model_validate(record)
