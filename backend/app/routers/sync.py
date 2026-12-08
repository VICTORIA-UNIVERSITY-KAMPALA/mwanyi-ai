"""Sync protocol (T5).

POST /v1/sync/push takes a batch of typed operations, each with its client UUID.
The server upserts by id and answers per item. Replays are harmless: receipts
are append-only, farmer and plot edits are last-write-wins with an audit entry.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException, status
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import jobs, models, schemas
from app.config import get_settings
from app.deps import (
    center_out,
    farmer_out,
    geojson_to_geom,
    geom_to_geojson,
    get_storage,
    load_catalogue,
    plot_out,
)
from app.security import AnyStaff, CurrentUser, TenantDb, encrypt_national_id
from app.services import audit
from app.services.geo import plots_overlap, validate_plot
from app.services.lots import (
    ConsentFacts,
    FarmerFacts,
    PlotFacts,
    effective_consent,
    next_free_code,
    receipt_stream,
    stream_blockers,
)
from app.services.sms import ReceiptFacts, plan_receipt_sms
from app.services.storage import key_belongs_to_org
from app.services.templates import Catalogue

log = logging.getLogger(__name__)
router = APIRouter(prefix="/sync", tags=["sync"])

OP_ADAPTER: TypeAdapter[Any] = TypeAdapter(schemas.SyncOp)
# Parents before children, whatever order the outbox sent them in.
OP_ORDER = [
    "farmer",
    "consent",
    "plot",
    "intake_receipt",
    "intake_photo",
    "planting_session",
    "sell_ready_ping",
]
INTAKE_ROLES = ("mill_manager", "buying_agent", "agronomist")
OP_ROLES: dict[str, tuple[str, ...]] = {
    "intake_receipt": INTAKE_ROLES,
    "intake_photo": INTAKE_ROLES,
    "planting_session": ("buying_agent", "agronomist"),
}


class OpRejected(Exception):
    def __init__(self, *errors: str) -> None:
        super().__init__("; ".join(errors))
        self.errors = list(errors)


@dataclass
class Outcome:
    status: str
    warnings: list[str] = field(default_factory=list)
    data: dict[str, Any] = field(default_factory=dict)


@dataclass
class Context:
    db: Session
    user: CurrentUser
    jobs: list[tuple[Callable[..., None], uuid.UUID]] = field(default_factory=list)
    _catalogue: Catalogue | None = None

    @property
    def catalogue(self) -> Catalogue:
        if self._catalogue is None:
            self._catalogue = load_catalogue(self.db)
        return self._catalogue


def _now() -> datetime:
    return datetime.now(UTC)


def _add_consent(ctx: Context, farmer_id: uuid.UUID, c: schemas.ConsentIn) -> bool:
    if ctx.db.get(models.ConsentRecord, c.id) is not None:
        return False
    ctx.db.add(
        models.ConsentRecord(
            id=c.id,
            org_id=ctx.user.org_id,
            farmer_id=farmer_id,
            consent_text_version=c.consent_text_version,
            language=c.language,
            granted=c.granted,
            method=c.method,
            recorded_by=ctx.user.id,
            recorded_offline_at=c.recorded_offline_at,
            withdrawn_at=c.withdrawn_at,
        )
    )
    ctx.db.flush()
    audit.record(
        ctx.db,
        org_id=ctx.user.org_id,
        actor_user_id=ctx.user.id,
        action="consent.record",
        entity="consent_record",
        entity_id=c.id,
        detail={"farmer_id": farmer_id, "granted": c.granted, "version": c.consent_text_version},
    )
    return True


_FARMER_FIELDS = (
    "full_name", "phone_e164", "preferred_lang", "maaif_registration_no", "land_tenure", "labour_declaration",
)  # fmt: skip


def handle_farmer(ctx: Context, op: schemas.FarmerOp) -> Outcome:
    db, user = ctx.db, ctx.user
    national_id_enc = (
        encrypt_national_id(op.national_id, get_settings().require("encryption_key"))
        if op.national_id
        else None
    )
    farmer = db.get(models.Farmer, op.id)
    if farmer is None:
        if op.consent is None or not op.consent.granted or op.consent.withdrawn_at is not None:
            raise OpRejected("No consent, no record. Record the farmer's consent before saving.")
        farmer = models.Farmer(
            id=op.id,
            org_id=user.org_id,
            national_id_enc=national_id_enc,
            created_by=user.id,
            recorded_offline_at=op.recorded_offline_at,
            **{name: getattr(op, name) for name in _FARMER_FIELDS},
        )
        db.add(farmer)
        db.flush()
        _add_consent(ctx, farmer.id, op.consent)
        audit.record(
            db,
            org_id=user.org_id,
            actor_user_id=user.id,
            action="farmer.create",
            entity="farmer",
            entity_id=op.id,
        )
        return Outcome("created")

    changed = [name for name in _FARMER_FIELDS if getattr(farmer, name) != getattr(op, name)]
    for name in changed:
        setattr(farmer, name, getattr(op, name))
    if national_id_enc is not None:
        farmer.national_id_enc = national_id_enc
        changed.append("national_id")
    consent_added = op.consent is not None and _add_consent(ctx, farmer.id, op.consent)
    if not changed:
        return Outcome("updated" if consent_added else "duplicate")
    farmer.updated_at = _now()
    db.flush()
    # Last write wins. The log names the fields that changed, never their values.
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="farmer.update",
        entity="farmer",
        entity_id=op.id,
        detail={"fields": changed},
    )
    return Outcome("updated")


def handle_consent(ctx: Context, op: schemas.ConsentOp) -> Outcome:
    db = ctx.db
    farmer = db.get(models.Farmer, op.farmer_id)
    if farmer is None:
        raise OpRejected("Farmer not found. Sync the farmer first.")
    existing = db.get(models.ConsentRecord, op.id)
    if existing is None:
        _add_consent(ctx, op.farmer_id, op)
        farmer.updated_at = _now()
        return Outcome("created")
    if op.withdrawn_at is not None and existing.withdrawn_at is None:
        existing.withdrawn_at = op.withdrawn_at
        farmer.updated_at = _now()
        db.flush()
        audit.record(
            db,
            org_id=ctx.user.org_id,
            actor_user_id=ctx.user.id,
            action="consent.withdraw",
            entity="consent_record",
            entity_id=op.id,
        )
        return Outcome("updated")
    return Outcome("duplicate")


def flag_overlaps(db: Session, plot: models.FarmPlot, geometry: dict[str, Any]) -> list[uuid.UUID]:
    """Set overlap_flag on this plot and on the plots it overlaps. Returns their ids."""
    candidates = db.scalars(
        select(models.FarmPlot).where(
            models.FarmPlot.id != plot.id,
            func.ST_Intersects(models.FarmPlot.geom, geojson_to_geom(geometry)),
        )
    ).all()
    hits = [other for other in candidates if plots_overlap(geometry, geom_to_geojson(other.geom))]
    for other in hits:
        other.overlap_flag = True
    plot.overlap_flag = bool(hits)
    return [other.id for other in hits]


def handle_plot(ctx: Context, op: schemas.PlotOp) -> Outcome:
    db, user = ctx.db, ctx.user
    if db.get(models.Farmer, op.farmer_id) is None:
        raise OpRejected("Farmer not found. Sync the farmer first.")
    check = validate_plot(op.geometry, op.declared_area_hectares, op.capture_accuracy_m)
    if not check.ok or check.geometry is None:
        raise OpRejected(*check.errors)
    if op.capture_method == "single_point" and check.geom_type != "Point":
        raise OpRejected("capture_method 'single_point' needs a Point geometry.")
    if op.capture_method == "walked_polygon" and check.geom_type != "Polygon":
        raise OpRejected("capture_method 'walked_polygon' needs a Polygon geometry.")

    values = {
        "plot_name": op.plot_name,
        "coffee_variety": op.coffee_variety,
        "area_hectares": check.area_hectares,
        "capture_method": op.capture_method,
        "capture_accuracy_m": op.capture_accuracy_m,
        "estimated_harvest_window": op.estimated_harvest_window,
    }
    plot = db.get(models.FarmPlot, op.id)
    if plot is None:
        plot = models.FarmPlot(
            id=op.id,
            org_id=user.org_id,
            farmer_id=op.farmer_id,
            geom=geojson_to_geom(check.geometry),
            recorded_offline_at=op.recorded_offline_at,
            **values,
        )
        db.add(plot)
        db.flush()
        outcome = Outcome("created", warnings=list(check.warnings))
        action = "plot.create"
        rescreen = True
    else:
        if plot.farmer_id != op.farmer_id:
            raise OpRejected("This plot belongs to another farmer.")
        rescreen = geom_to_geojson(plot.geom) != check.geometry
        for name, value in values.items():
            setattr(plot, name, value)
        plot.synced_at = _now()
        if rescreen:
            # A new boundary is a new plot as far as screening goes.
            plot.geom = geojson_to_geom(check.geometry)
            plot.eudr_risk_status = "not_screened"
            plot.risk_reviewed_by = None
            plot.risk_review_note = None
        outcome = Outcome("updated", warnings=list(check.warnings))
        action = "plot.update"

    overlaps = flag_overlaps(db, plot, check.geometry)
    if overlaps:
        outcome.warnings.append("This plot overlaps another plot. A manager will review it.")
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action=action,
        entity="farm_plot",
        entity_id=op.id,
        detail={"repaired": check.repaired, "overlaps": overlaps, "geometry_changed": rescreen},
    )
    if rescreen:
        ctx.jobs.append((jobs.run_screening, op.id))
    outcome.data = {
        "area_hectares": check.area_hectares,
        "eudr_risk_status": plot.eudr_risk_status,
        "overlap_flag": plot.overlap_flag,
    }
    return outcome


def _usable_key(key: str | None, org_id: uuid.UUID, warnings: list[str]) -> str | None:
    if key and not key_belongs_to_org(key, org_id):
        warnings.append("The photo key does not belong to this organization and was ignored.")
        return None
    return key


def handle_receipt(ctx: Context, op: schemas.ReceiptOp) -> Outcome:
    db, user = ctx.db, ctx.user
    existing = db.get(models.IntakeReceipt, op.id)
    if existing is not None:  # append-only: a replay changes nothing and sends nothing
        return Outcome(
            "duplicate", data={"receipt_code": existing.receipt_code, "eudr_stream": existing.eudr_stream}
        )
    farmer = db.get(models.Farmer, op.farmer_id)
    if farmer is None:
        raise OpRejected("Farmer not found. Sync the farmer first.")
    if op.net_weight_kg > op.gross_weight_kg:
        raise OpRejected("Net weight cannot be more than gross weight.")

    warnings: list[str] = []
    if op.net_weight_kg != op.gross_weight_kg and not op.deduction_reason:
        warnings.append("Net and gross weight differ but no deduction reason was given.")
    plot = db.get(models.FarmPlot, op.plot_id) if op.plot_id else None
    if op.plot_id and plot is None:
        # Buying is never blocked: keep the receipt, without the plot, as conventional.
        warnings.append("The plot is not on the server. The receipt was saved without it.")
    consents = db.scalars(
        select(models.ConsentRecord).where(models.ConsentRecord.farmer_id == farmer.id)
    ).all()
    consent = effective_consent(
        ConsentFacts(c.granted, c.withdrawn_at, c.recorded_offline_at) for c in consents
    )
    plot_facts = PlotFacts(plot.farmer_id, plot.eudr_risk_status) if plot else None
    stream = receipt_stream(
        plot_facts, consent, FarmerFacts(farmer.id)
    )  # set by the server, never the client

    taken = db.scalars(
        select(models.IntakeReceipt.receipt_code).where(
            or_(
                models.IntakeReceipt.receipt_code == op.receipt_code,
                models.IntakeReceipt.receipt_code.startswith(op.receipt_code + "-", autoescape=True),
            )
        )
    ).all()
    code = next_free_code(op.receipt_code, taken)
    if code != op.receipt_code:
        warnings.append(f"Receipt code {op.receipt_code} was already used. This receipt is now {code}.")

    receipt = models.IntakeReceipt(
        id=op.id,
        org_id=user.org_id,
        receipt_code=code,
        agent_id=user.id,
        farmer_id=farmer.id,
        plot_id=plot.id if plot else None,
        collection_center_id=op.collection_center_id,
        coffee_form=op.coffee_form,
        gross_weight_kg=op.gross_weight_kg,
        net_weight_kg=op.net_weight_kg,
        deduction_reason=op.deduction_reason,
        moisture_pct=op.moisture_pct,
        clerk_grade=op.clerk_grade,
        sample_photo_key=_usable_key(op.sample_photo_key, user.org_id, warnings),
        unit_price_ugx=op.unit_price_ugx,
        total_paid_ugx=op.total_paid_ugx,
        eudr_stream=stream,
        recorded_offline_at=op.recorded_offline_at,
    )
    db.add(receipt)
    db.flush()
    audit.record(
        db,
        org_id=user.org_id,
        actor_user_id=user.id,
        action="intake.create",
        entity="intake_receipt",
        entity_id=op.id,
        detail={"receipt_code": code, "eudr_stream": stream},
    )

    # First insert only: queue the SMS receipt and the advisory scan.
    already = db.scalar(
        select(models.SmsMessage.id).where(
            models.SmsMessage.related_receipt_id == op.id, models.SmsMessage.template_key.like("receipt%")
        )
    )
    message = plan_receipt_sms(
        ReceiptFacts(code, op.net_weight_kg, op.coffee_form, op.clerk_grade, op.total_paid_ugx),
        farmer.phone_e164,
        farmer.preferred_lang,
        ctx.catalogue,
        already_queued=already is not None,
    )
    if message is not None and farmer.phone_e164:
        sms_row = models.SmsMessage(
            id=uuid.uuid4(),
            org_id=user.org_id,
            to_phone_e164=farmer.phone_e164,
            template_key=message.key,
            body=message.body,
            related_receipt_id=op.id,
            provider=get_settings().sms_provider,
            status="queued",
        )
        db.add(sms_row)
        db.flush()
        ctx.jobs.append((jobs.send_sms, sms_row.id))
    if receipt.sample_photo_key:
        ctx.jobs.append((jobs.run_defect_scan, op.id))
    return Outcome(
        "created",
        warnings=warnings,
        data={
            "receipt_code": code,
            "eudr_stream": stream,
            "stream_reasons": stream_blockers(plot_facts, consent, FarmerFacts(farmer.id)),
        },
    )


def handle_receipt_photo(ctx: Context, op: schemas.ReceiptPhotoOp) -> Outcome:
    receipt = ctx.db.get(models.IntakeReceipt, op.id)
    if receipt is None:
        raise OpRejected("Receipt not found. Sync the receipt first.")
    if receipt.sample_photo_key:
        return Outcome("duplicate")
    if not key_belongs_to_org(op.sample_photo_key, ctx.user.org_id):
        raise OpRejected("The photo key does not belong to this organization.")
    receipt.sample_photo_key = op.sample_photo_key
    ctx.db.flush()
    ctx.jobs.append((jobs.run_defect_scan, op.id))
    return Outcome("updated")


def handle_planting(ctx: Context, op: schemas.PlantingOp) -> Outcome:
    db, user = ctx.db, ctx.user
    warnings: list[str] = []
    image_key = _usable_key(op.image_key, user.org_id, warnings)
    session = db.get(models.PlantingAiSession, op.id)
    if session is not None:
        if image_key and not session.image_key:
            session.image_key = image_key
            db.flush()
            ctx.jobs.append((jobs.run_plant_diagnosis, op.id))
            return Outcome("updated", warnings=warnings)
        return Outcome("duplicate", warnings=warnings)
    farmer_id = op.farmer_id if op.farmer_id and db.get(models.Farmer, op.farmer_id) else None
    plot_id = op.plot_id if op.plot_id and db.get(models.FarmPlot, op.plot_id) else None
    if (op.farmer_id and not farmer_id) or (op.plot_id and not plot_id):
        warnings.append("The farmer or plot is not on the server. The session was saved without it.")
    db.add(
        models.PlantingAiSession(
            id=op.id,
            org_id=user.org_id,
            farmer_id=farmer_id,
            plot_id=plot_id,
            submitted_by=user.id,
            channel="pwa",
            feature_type=op.feature_type,
            image_key=image_key,
            user_prompt=op.user_prompt,
            language=op.language,
            recorded_offline_at=op.recorded_offline_at,
        )
    )
    db.flush()
    if image_key and op.feature_type == "disease_pest_scan":
        ctx.jobs.append((jobs.run_plant_diagnosis, op.id))
    return Outcome("created", warnings=warnings)


def handle_ping(ctx: Context, op: schemas.PingOp) -> Outcome:
    db, user = ctx.db, ctx.user
    if db.get(models.SellReadyPing, op.id) is not None:
        return Outcome("duplicate")
    if db.get(models.Farmer, op.farmer_id) is None:
        raise OpRejected("Farmer not found. Sync the farmer first.")
    plot_id = op.plot_id if op.plot_id and db.get(models.FarmPlot, op.plot_id) else None
    db.add(
        models.SellReadyPing(
            id=op.id,
            org_id=user.org_id,
            farmer_id=op.farmer_id,
            plot_id=plot_id,
            raised_by=user.id,
            coffee_form=op.coffee_form,
            estimated_kg=op.estimated_kg,
        )
    )
    db.flush()
    return Outcome("created")


HANDLERS: dict[str, Callable[[Context, Any], Outcome]] = {
    "farmer": handle_farmer,
    "consent": handle_consent,
    "plot": handle_plot,
    "intake_receipt": handle_receipt,
    "intake_photo": handle_receipt_photo,
    "planting_session": handle_planting,
    "sell_ready_ping": handle_ping,
}


def _validation_errors(exc: ValidationError) -> list[str]:
    return [f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors()[:10]]


@router.post("/push", response_model=schemas.SyncPushOut)
def push(
    body: schemas.SyncPushIn, background: BackgroundTasks, user: AnyStaff, db: TenantDb
) -> schemas.SyncPushOut:
    results: dict[int, schemas.SyncResult] = {}
    parsed: list[tuple[int, Any]] = []
    for index, raw in enumerate(body.ops):
        try:
            parsed.append((index, OP_ADAPTER.validate_python(raw)))
        except ValidationError as exc:
            results[index] = schemas.SyncResult(
                index=index,
                id=str(raw.get("id")) if raw.get("id") is not None else None,
                type=str(raw.get("type")) if raw.get("type") is not None else None,
                status="rejected",
                errors=_validation_errors(exc),
            )

    ctx = Context(db=db, user=user)
    for index, op in sorted(parsed, key=lambda item: OP_ORDER.index(item[1].type)):
        result = schemas.SyncResult(index=index, id=str(op.id), type=op.type, status="rejected")
        allowed = OP_ROLES.get(op.type)
        if allowed is not None and user.role not in allowed:
            result.errors = ["Your role cannot do this."]
        else:
            jobs_before = len(ctx.jobs)
            try:
                with db.begin_nested():  # one bad record must not undo the others
                    outcome = HANDLERS[op.type](ctx, op)
                result.status = outcome.status  # type: ignore[assignment]
                result.warnings, result.data = outcome.warnings, outcome.data
            except OpRejected as exc:
                del ctx.jobs[jobs_before:]
                result.errors = exc.errors
            except IntegrityError:
                del ctx.jobs[jobs_before:]
                log.warning("Sync op %s %s hit a constraint", op.type, op.id)
                result.errors = ["This record conflicts with one already saved. Check it and send it again."]
        results[index] = result
    db.commit()
    for job, entity_id in ctx.jobs:  # only after the commit: the jobs open their own sessions
        background.add_task(job, user.org_id, entity_id)
    return schemas.SyncPushOut(results=[results[i] for i in sorted(results)])


@router.get("/op-schema")
def op_schema(user: AnyStaff) -> dict[str, Any]:
    """JSON Schema of one push operation (the items of `ops`)."""
    return OP_ADAPTER.json_schema()


@router.get("/pull", response_model=schemas.SyncPullOut)
def pull(user: AnyStaff, db: TenantDb, since: datetime | None = None) -> schemas.SyncPullOut:
    """Farmers, plots, consents, centers and prices changed since the cursor.
    Omit `since` for a full download. Not paginated: sized for the pilot."""
    cursor = db.scalar(select(func.now()))
    start = since or datetime(1970, 1, 1, tzinfo=UTC)
    if start.tzinfo is None:
        start = start.replace(tzinfo=UTC)
    farmers = db.scalars(select(models.Farmer).where(models.Farmer.updated_at > start)).all()
    plots = db.scalars(select(models.FarmPlot).where(models.FarmPlot.synced_at > start)).all()
    consents = db.scalars(
        select(models.ConsentRecord)
        .join(models.Farmer, models.Farmer.id == models.ConsentRecord.farmer_id)
        .where(models.Farmer.updated_at > start)
    ).all()
    centers = db.scalars(
        select(models.CollectionCenter).where(models.CollectionCenter.updated_at > start)
    ).all()
    prices = db.scalars(
        select(models.PriceBoard)
        .where(models.PriceBoard.created_at > start)
        .order_by(models.PriceBoard.valid_date.desc())
        .limit(500)
    ).all()
    return schemas.SyncPullOut(
        cursor=cursor,
        farmers=[farmer_out(f) for f in farmers],
        plots=[plot_out(p) for p in plots],
        consents=[schemas.ConsentOut.model_validate(c) for c in consents],
        centers=[center_out(c) for c in centers],
        prices=[schemas.PriceOut.model_validate(p) for p in prices],
    )


@router.post("/upload-url", response_model=schemas.UploadUrlOut)
def upload_url(body: schemas.UploadUrlIn, user: AnyStaff) -> schemas.UploadUrlOut:
    """A short-lived signed URL for one photo. The client PUTs the JPEG there,
    then patches the returned key onto its record with a sync op."""
    key = f"{user.org_id}/{body.kind}/{uuid.uuid4()}.jpg"
    expires = 600
    url = get_storage().signed_put_url(key, body.content_type, expires)
    if url is None:
        raise HTTPException(
            status.HTTP_501_NOT_IMPLEMENTED, "Photo upload needs object storage. Set the S3_* variables."
        )
    return schemas.UploadUrlOut(key=key, url=url, expires_in_seconds=expires)
