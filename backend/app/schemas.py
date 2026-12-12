"""Pydantic request and response models. The OpenAPI built from these is the
contract the web client's types are generated from (T10)."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints


def _empty_to_none(value: Any) -> Any:
    if isinstance(value, str) and not value.strip():
        return None
    return value


def _check_object_key(value: str) -> str:
    if ".." in value or "//" in value:
        raise ValueError("Object key must not contain '..' or '//'.")
    return value


Phone = Annotated[str, StringConstraints(pattern=r"^\+[1-9][0-9]{7,14}$")]
Role = Literal["org_admin", "exporter_manager", "mill_manager", "buying_agent", "agronomist"]
CoffeeForm = Literal["red_cherry", "kiboko", "parchment", "green"]
Stream = Literal["eudr_segregated", "conventional"]
Stage = Literal["collection_batch", "washing_lot", "dry_mill_lot", "export_container"]
Grade = Literal["premium", "faq", "substandard", "ungraded"]
RiskStatus = Literal["not_screened", "low_risk", "needs_review", "high_risk"]
LandTenure = Literal["owned", "customary", "leased", "family", "other"]
ConsentMethod = Literal["read_aloud", "self_read", "paper"]
PingStatus = Literal["open", "scheduled", "collected", "cancelled"]
Weight = Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=2)]
UnitPrice = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
Money = Annotated[Decimal, Field(ge=0, max_digits=14, decimal_places=2)]
ObjectKey = Annotated[
    str,
    StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,500}$"),
    AfterValidator(_check_object_key),
]
OptionalText50 = Annotated[str | None, BeforeValidator(_empty_to_none), Field(default=None, max_length=50)]
OptionalText100 = Annotated[str | None, BeforeValidator(_empty_to_none), Field(default=None, max_length=100)]
OptionalText200 = Annotated[str | None, BeforeValidator(_empty_to_none), Field(default=None, max_length=200)]


class Orm(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- auth -------------------------------------------------------------------


class OtpRequestIn(BaseModel):
    phone_e164: Phone


class OtpRequestOut(BaseModel):
    sent: bool = True
    expires_in_seconds: int


class OtpVerifyIn(BaseModel):
    phone_e164: Phone
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


class GoogleSignInIn(BaseModel):
    id_token: Annotated[str, StringConstraints(min_length=10, max_length=4096)]


class UserOut(Orm):
    id: uuid.UUID
    org_id: uuid.UUID
    full_name: str
    phone_e164: str
    role: Role
    preferred_lang: str
    is_active: bool = True


class MeOut(UserOut):
    org_name: str
    receipt_prefix: str


class MeUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    preferred_lang: str | None = Field(default=None, min_length=2, max_length=10)


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in_days: int
    user: UserOut


# --- sync operations (typed, each with a client-generated id) ---------------


class ConsentIn(BaseModel):
    id: uuid.UUID
    consent_text_version: str = Field(min_length=1, max_length=50)
    language: str = Field(min_length=2, max_length=10)
    granted: bool
    method: ConsentMethod
    recorded_offline_at: datetime
    withdrawn_at: datetime | None = None


class FarmerOp(BaseModel):
    type: Literal["farmer"]
    id: uuid.UUID
    full_name: str = Field(min_length=1, max_length=200)
    phone_e164: Phone | None = None
    preferred_lang: str = Field(default="lg", min_length=2, max_length=10)
    maaif_registration_no: OptionalText50 = None
    national_id: OptionalText50 = None  # encrypted before storage, never returned
    land_tenure: LandTenure | None = None
    labour_declaration: bool | None = None
    recorded_offline_at: datetime
    consent: ConsentIn | None = None  # required when the farmer is new


class ConsentOp(ConsentIn):
    type: Literal["consent"]
    farmer_id: uuid.UUID


class PlotOp(BaseModel):
    type: Literal["plot"]
    id: uuid.UUID
    farmer_id: uuid.UUID
    plot_name: OptionalText100 = None
    coffee_variety: Literal["robusta", "arabica", "mixed"] | None = None
    geometry: dict[str, Any]  # GeoJSON Point or Polygon, WGS-84
    declared_area_hectares: float | None = Field(default=None, gt=0)
    capture_method: Literal["walked_polygon", "single_point", "imported"]
    capture_accuracy_m: float | None = Field(default=None, ge=0)
    estimated_harvest_window: str | None = Field(default=None, max_length=100)
    recorded_offline_at: datetime


class ReceiptOp(BaseModel):
    type: Literal["intake_receipt"]
    id: uuid.UUID
    receipt_code: Annotated[str, StringConstraints(pattern=r"^[A-Z0-9-]{4,20}$")]
    farmer_id: uuid.UUID
    plot_id: uuid.UUID | None = None
    collection_center_id: uuid.UUID | None = None
    coffee_form: CoffeeForm
    gross_weight_kg: Weight
    net_weight_kg: Weight
    deduction_reason: OptionalText200 = None
    moisture_pct: Annotated[Decimal, Field(ge=0, le=80, max_digits=4, decimal_places=2)] | None = None
    clerk_grade: Grade = "ungraded"
    sample_photo_key: ObjectKey | None = None
    unit_price_ugx: UnitPrice | None = None
    total_paid_ugx: Money | None = None
    recorded_offline_at: datetime


class ReceiptPhotoOp(BaseModel):
    """Photos upload separately. This patches the object key onto the receipt."""

    type: Literal["intake_photo"]
    id: uuid.UUID  # the receipt id
    sample_photo_key: ObjectKey


class PlantingOp(BaseModel):
    type: Literal["planting_session"]
    id: uuid.UUID
    farmer_id: uuid.UUID | None = None
    plot_id: uuid.UUID | None = None
    feature_type: Literal["disease_pest_scan", "harvest_readiness", "agronomy_copilot"] = "disease_pest_scan"
    image_key: ObjectKey | None = None
    user_prompt: str | None = Field(default=None, max_length=2000)
    language: str = Field(default="en", min_length=2, max_length=10)
    recorded_offline_at: datetime


class PingOp(BaseModel):
    type: Literal["sell_ready_ping"]
    id: uuid.UUID
    farmer_id: uuid.UUID
    plot_id: uuid.UUID | None = None
    coffee_form: CoffeeForm
    estimated_kg: Weight


SyncOp = Annotated[
    FarmerOp | ConsentOp | PlotOp | ReceiptOp | ReceiptPhotoOp | PlantingOp | PingOp,
    Field(discriminator="type"),
]


class SyncPushIn(BaseModel):
    """Each item is validated on its own against `SyncOp`, so one bad record
    cannot hold back the rest of an outbox. GET /v1/sync/op-schema has the schema."""

    ops: list[dict[str, Any]] = Field(max_length=200)


class SyncResult(BaseModel):
    index: int
    id: str | None = None
    type: str | None = None
    status: Literal["created", "updated", "duplicate", "rejected"]
    errors: list[str] = []
    warnings: list[str] = []
    data: dict[str, Any] = {}


class SyncPushOut(BaseModel):
    results: list[SyncResult]


class UploadUrlIn(BaseModel):
    kind: Literal["sample", "planting"]
    content_type: Literal["image/jpeg"] = "image/jpeg"


class UploadUrlOut(BaseModel):
    key: str
    url: str
    expires_in_seconds: int


# --- farmers and plots ------------------------------------------------------


class ConsentOut(Orm):
    id: uuid.UUID
    farmer_id: uuid.UUID
    consent_text_version: str
    language: str
    granted: bool
    method: str
    recorded_offline_at: datetime
    withdrawn_at: datetime | None


class PlotOut(BaseModel):
    id: uuid.UUID
    farmer_id: uuid.UUID
    plot_name: str | None
    coffee_variety: str | None
    area_hectares: Decimal
    geometry: dict[str, Any]
    capture_method: str
    capture_accuracy_m: Decimal | None
    eudr_risk_status: RiskStatus
    risk_review_note: str | None
    overlap_flag: bool
    estimated_harvest_window: str | None
    recorded_offline_at: datetime
    synced_at: datetime


class FarmerOut(BaseModel):
    id: uuid.UUID
    full_name: str
    phone_e164: str | None
    preferred_lang: str
    maaif_registration_no: str | None
    has_national_id: bool  # the ID itself is never returned
    land_tenure: str | None
    labour_declaration: bool | None
    recorded_offline_at: datetime
    updated_at: datetime


class FarmerDetailOut(FarmerOut):
    plots: list[PlotOut]
    consents: list[ConsentOut]


class ConsentCreateIn(BaseModel):
    id: uuid.UUID | None = None
    consent_text_version: str = Field(min_length=1, max_length=50)
    language: str = Field(min_length=2, max_length=10)
    granted: bool
    method: ConsentMethod
    withdraw: bool = False  # true: mark the farmer's current consent withdrawn


class RiskReviewIn(BaseModel):
    decision: Literal["low_risk", "high_risk"]
    note: str = Field(min_length=10, max_length=2000)


class ScreeningCheckOut(Orm):
    id: uuid.UUID
    plot_id: uuid.UUID
    provider: str
    dataset_version: str | None
    result: str
    payload: dict[str, Any] | None
    checked_at: datetime


class PlotReviewOut(BaseModel):
    plot: PlotOut
    farmer_name: str
    checks: list[ScreeningCheckOut]


class ImportOut(BaseModel):
    created: int
    skipped: int
    errors: list[dict[str, Any]]


# --- intake -----------------------------------------------------------------


class ReceiptOut(BaseModel):
    id: uuid.UUID
    receipt_code: str
    agent_id: uuid.UUID
    farmer_id: uuid.UUID
    plot_id: uuid.UUID | None
    collection_center_id: uuid.UUID | None
    coffee_form: CoffeeForm
    gross_weight_kg: Decimal
    net_weight_kg: Decimal
    deduction_reason: str | None
    moisture_pct: Decimal | None
    clerk_grade: Grade  # the grade of record
    ai_defect_pct: Decimal | None  # advisory
    ai_defects: dict[str, Any] | None
    ai_confidence: Decimal | None
    ai_disagreement: bool
    has_photo: bool
    unit_price_ugx: Decimal | None
    total_paid_ugx: Decimal | None
    eudr_stream: Stream
    allocated_kg: Decimal
    recorded_offline_at: datetime
    synced_at: datetime


# --- lots -------------------------------------------------------------------


class LotCreateIn(BaseModel):
    lot_code: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$")] | None = None
    stage: Stage
    coffee_form: CoffeeForm  # the form of what this lot holds once processed
    eudr_stream: Stream


class OutturnOut(BaseModel):
    flagged: bool
    ratio: Decimal | None
    expected_min_kg: Decimal | None
    expected_max_kg: Decimal | None
    reasons: list[str]


class LotOut(Orm):
    id: uuid.UUID
    lot_code: str
    stage: Stage
    coffee_form: CoffeeForm
    eudr_stream: Stream
    input_weight_kg: Decimal
    output_weight_kg: Decimal | None
    avg_moisture_pct: Decimal | None
    status: Literal["open", "closed", "shipped"]
    created_at: datetime


class LotDetailOut(LotOut):
    outturn: OutturnOut | None = None


class AllocationIn(BaseModel):
    source_receipt_id: uuid.UUID | None = None
    parent_lot_id: uuid.UUID | None = None
    weight_kg: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]


class AllocationOut(BaseModel):
    id: uuid.UUID
    lot: LotOut
    source_remaining_kg: Decimal


class LotCloseIn(BaseModel):
    output_weight_kg: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
    avg_moisture_pct: Annotated[Decimal, Field(ge=0, le=80, max_digits=4, decimal_places=2)] | None = None


class LineageInput(BaseModel):
    allocated_weight_kg: Decimal
    receipt: ReceiptOut | None = None
    lot: LineageNode | None = None


class LineageNode(BaseModel):
    lot: LotOut
    inputs: list[LineageInput]


class PackOut(Orm):
    id: uuid.UUID
    lot_id: uuid.UUID
    plot_count: int
    total_weight_kg: Decimal
    manifest_sha256: str
    share_expires_at: datetime | None
    issued_at: datetime


class ShareCreateIn(BaseModel):
    expires_in_days: int = Field(default=14, ge=1, le=90)


class ShareOut(BaseModel):
    token: str  # shown once. Only its hash is stored.
    path: str
    expires_at: datetime


class SharedPackOut(BaseModel):
    lot_code: str
    stage: str
    coffee_form: str
    plot_count: int
    total_weight_kg: Decimal
    manifest_sha256: str
    issued_at: datetime
    expires_at: datetime
    screening_summary: dict[str, int]
    warnings: list[str]
    files: list[dict[str, Any]]


# --- planting ---------------------------------------------------------------


class PlantingSessionOut(Orm):
    id: uuid.UUID
    farmer_id: uuid.UUID | None
    plot_id: uuid.UUID | None
    feature_type: str
    detected_condition: str | None
    severity_level: str | None
    confidence: Decimal | None
    ai_recommendation: str | None  # advisory
    ai_model: str | None
    language: str
    recorded_offline_at: datetime
    synced_at: datetime


# --- market -----------------------------------------------------------------


class PriceOut(Orm):
    """Public. Carries no organization name or id (C5)."""

    district: str | None
    coffee_type: str
    price_min_ugx_per_kg: Decimal
    price_max_ugx_per_kg: Decimal
    source: str
    valid_date: date


class PriceIn(BaseModel):
    district: OptionalText100 = None
    coffee_type: Literal["kiboko", "faq", "arabica_parchment", "drugar"]
    price_min_ugx_per_kg: UnitPrice
    price_max_ugx_per_kg: UnitPrice
    source: str = Field(default="MAAIF", min_length=1, max_length=100)
    valid_date: date | None = None


class CenterOut(BaseModel):
    id: uuid.UUID
    name: str
    district: str
    longitude: float
    latitude: float
    buying_days: list[str]
    accepted_forms: list[str]
    posted_price_ugx: dict[str, Any]
    scale_verified_on: date | None
    updated_at: datetime


Day = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


class CenterIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    district: str = Field(min_length=1, max_length=100)
    longitude: float = Field(ge=29.5, le=35.1)
    latitude: float = Field(ge=-1.5, le=4.3)
    buying_days: list[Day] = Field(min_length=1)
    accepted_forms: list[CoffeeForm] = Field(min_length=1)
    scale_verified_on: date | None = None


class PostedPricesIn(BaseModel):
    prices: dict[CoffeeForm, UnitPrice]  # UGX per kg, per coffee form


class PingIn(BaseModel):
    id: uuid.UUID | None = None
    farmer_id: uuid.UUID
    plot_id: uuid.UUID | None = None
    coffee_form: CoffeeForm
    estimated_kg: Weight


class PingStatusIn(BaseModel):
    status: PingStatus


class PingOut(Orm):
    id: uuid.UUID
    farmer_id: uuid.UUID
    plot_id: uuid.UUID | None
    coffee_form: str
    estimated_kg: Decimal
    status: PingStatus
    created_at: datetime


# --- admin ------------------------------------------------------------------


class UserCreateIn(BaseModel):
    phone_e164: Phone
    full_name: str = Field(min_length=1, max_length=200)
    role: Role
    preferred_lang: str = Field(default="en", min_length=2, max_length=10)


class UserUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    phone_e164: Phone | None = None
    role: Role | None = None
    preferred_lang: str | None = Field(default=None, min_length=2, max_length=10)
    is_active: bool | None = None


class JobDrainOut(BaseModel):
    processed: int
    succeeded: int
    failed: int


# --- sync pull --------------------------------------------------------------


class SyncPullOut(BaseModel):
    cursor: datetime  # pass back as `since` next time
    farmers: list[FarmerOut]
    plots: list[PlotOut]
    consents: list[ConsentOut]
    centers: list[CenterOut]
    prices: list[PriceOut]


LineageInput.model_rebuild()
