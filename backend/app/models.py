"""SQLAlchemy models for the 17 tables of schema v2.

The Alembic migration is the only source of schema truth (T10). These models
mirror it for queries. CHECK constraints, partial indexes, RLS policies and
triggers live in the migration and are not repeated here.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from geoalchemy2 import Geometry, WKBElement
from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Identity,
    Integer,
    Numeric,
    Text,
    Uuid,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, CHAR, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


def _uuid_pk(server_generated: bool) -> Mapped[uuid.UUID]:
    if server_generated:
        return mapped_column(
            Uuid, primary_key=True, default=uuid.uuid4, server_default=func.gen_random_uuid()
        )
    return mapped_column(Uuid, primary_key=True)  # client-generated UUIDv7


def _org_fk(nullable: bool = False) -> Mapped[Any]:
    return mapped_column(Uuid, ForeignKey("organizations.id"), nullable=nullable)


def _now() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class Organization(Base):
    __tablename__ = "organizations"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    org_type: Mapped[str] = mapped_column(Text, nullable=False)
    country_code: Mapped[str] = mapped_column(CHAR(2), nullable=False, server_default="UG")
    maaif_license_no: Mapped[str | None] = mapped_column(Text)
    maaif_license_expires_on: Mapped[date | None] = mapped_column(Date)
    sponsor_org_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("organizations.id"))
    plan: Mapped[str] = mapped_column(Text, nullable=False, server_default="pilot")
    created_at: Mapped[datetime] = _now()


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    org_id: Mapped[uuid.UUID] = _org_fk()
    phone_e164: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(Text, nullable=False)
    role: Mapped[str] = mapped_column(Text, nullable=False)
    preferred_lang: Mapped[str] = mapped_column(Text, nullable=False, server_default="en")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")
    tokens_valid_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _now()


class Farmer(Base):
    __tablename__ = "farmers"
    id: Mapped[uuid.UUID] = _uuid_pk(False)
    org_id: Mapped[uuid.UUID] = _org_fk()
    full_name: Mapped[str] = mapped_column(Text, nullable=False)
    phone_e164: Mapped[str | None] = mapped_column(Text)
    preferred_lang: Mapped[str] = mapped_column(Text, nullable=False, server_default="lg")
    maaif_registration_no: Mapped[str | None] = mapped_column(Text)
    national_id_enc: Mapped[str | None] = mapped_column(Text)
    land_tenure: Mapped[str | None] = mapped_column(Text)
    labour_declaration: Mapped[bool | None] = mapped_column(Boolean)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    recorded_offline_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    synced_at: Mapped[datetime] = _now()
    updated_at: Mapped[datetime] = _now()


class FarmPlot(Base):
    __tablename__ = "farm_plots"
    id: Mapped[uuid.UUID] = _uuid_pk(False)
    org_id: Mapped[uuid.UUID] = _org_fk()
    farmer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("farmers.id", ondelete="CASCADE"), nullable=False
    )
    plot_name: Mapped[str | None] = mapped_column(Text)
    coffee_variety: Mapped[str | None] = mapped_column(Text)
    area_hectares: Mapped[Decimal] = mapped_column(Numeric(8, 4), nullable=False)
    geom: Mapped[WKBElement] = mapped_column(
        Geometry("GEOMETRY", srid=4326, spatial_index=False), nullable=False
    )
    capture_method: Mapped[str] = mapped_column(Text, nullable=False)
    capture_accuracy_m: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))
    eudr_risk_status: Mapped[str] = mapped_column(Text, nullable=False, server_default="not_screened")
    risk_reviewed_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    risk_review_note: Mapped[str | None] = mapped_column(Text)
    overlap_flag: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    estimated_harvest_window: Mapped[str | None] = mapped_column(Text)
    recorded_offline_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    synced_at: Mapped[datetime] = _now()
    updated_at: Mapped[datetime] = _now()


class IntakeReceipt(Base):
    __tablename__ = "intake_receipts"
    id: Mapped[uuid.UUID] = _uuid_pk(False)
    org_id: Mapped[uuid.UUID] = _org_fk()
    receipt_code: Mapped[str] = mapped_column(Text, nullable=False)
    agent_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), nullable=False)
    farmer_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("farmers.id"), nullable=False)
    plot_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("farm_plots.id"))
    collection_center_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("collection_centers.id"))
    coffee_form: Mapped[str] = mapped_column(Text, nullable=False)
    gross_weight_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    net_weight_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    deduction_reason: Mapped[str | None] = mapped_column(Text)
    moisture_pct: Mapped[Decimal | None] = mapped_column(Numeric(4, 2))
    clerk_grade: Mapped[str] = mapped_column(Text, nullable=False, server_default="ungraded")
    ai_defect_pct: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    ai_defects: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    ai_confidence: Mapped[Decimal | None] = mapped_column(Numeric(4, 3))
    sample_photo_key: Mapped[str | None] = mapped_column(Text)
    unit_price_ugx: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    total_paid_ugx: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    eudr_stream: Mapped[str] = mapped_column(Text, nullable=False, server_default="conventional")
    recorded_offline_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    synced_at: Mapped[datetime] = _now()


class CoffeeLot(Base):
    __tablename__ = "coffee_lots"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    org_id: Mapped[uuid.UUID] = _org_fk()
    lot_code: Mapped[str] = mapped_column(Text, nullable=False)
    stage: Mapped[str] = mapped_column(Text, nullable=False)
    coffee_form: Mapped[str] = mapped_column(Text, nullable=False)
    eudr_stream: Mapped[str] = mapped_column(Text, nullable=False)
    input_weight_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, server_default="0")
    output_weight_kg: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    avg_moisture_pct: Mapped[Decimal | None] = mapped_column(Numeric(4, 2))
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="open")
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    created_at: Mapped[datetime] = _now()


class LotLineage(Base):
    __tablename__ = "lot_lineage"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    org_id: Mapped[uuid.UUID] = _org_fk()
    child_lot_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("coffee_lots.id"), nullable=False)
    parent_lot_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("coffee_lots.id"))
    source_receipt_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("intake_receipts.id"))
    allocated_weight_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    created_at: Mapped[datetime] = _now()


class PlantingAiSession(Base):
    __tablename__ = "planting_ai_sessions"
    id: Mapped[uuid.UUID] = _uuid_pk(False)
    org_id: Mapped[uuid.UUID] = _org_fk()
    farmer_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("farmers.id"))
    plot_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("farm_plots.id"))
    submitted_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    channel: Mapped[str] = mapped_column(Text, nullable=False, server_default="pwa")
    feature_type: Mapped[str] = mapped_column(Text, nullable=False)
    image_key: Mapped[str | None] = mapped_column(Text)
    detected_condition: Mapped[str | None] = mapped_column(Text)
    severity_level: Mapped[str | None] = mapped_column(Text)
    confidence: Mapped[Decimal | None] = mapped_column(Numeric(4, 3))
    user_prompt: Mapped[str | None] = mapped_column(Text)
    ai_recommendation: Mapped[str | None] = mapped_column(Text)
    ai_model: Mapped[str | None] = mapped_column(Text)
    language: Mapped[str] = mapped_column(Text, nullable=False, server_default="en")
    recorded_offline_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    synced_at: Mapped[datetime] = _now()


class CollectionCenter(Base):
    __tablename__ = "collection_centers"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    org_id: Mapped[uuid.UUID] = _org_fk()
    name: Mapped[str] = mapped_column(Text, nullable=False)
    district: Mapped[str] = mapped_column(Text, nullable=False)
    location: Mapped[WKBElement] = mapped_column(
        Geometry("POINT", srid=4326, spatial_index=False), nullable=False
    )
    buying_days: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    accepted_forms: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    posted_price_ugx: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    scale_verified_on: Mapped[date | None] = mapped_column(Date)
    updated_at: Mapped[datetime] = _now()


class SellReadyPing(Base):
    __tablename__ = "sell_ready_pings"
    id: Mapped[uuid.UUID] = _uuid_pk(False)
    org_id: Mapped[uuid.UUID] = _org_fk()
    farmer_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("farmers.id"), nullable=False)
    plot_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("farm_plots.id"))
    raised_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    coffee_form: Mapped[str] = mapped_column(Text, nullable=False)
    estimated_kg: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="open")
    created_at: Mapped[datetime] = _now()


class PriceBoard(Base):
    """Public, not tenant-scoped. Holds no organization reference by design (C5)."""

    __tablename__ = "price_board"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    district: Mapped[str | None] = mapped_column(Text)
    coffee_type: Mapped[str] = mapped_column(Text, nullable=False)
    price_min_ugx_per_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    price_max_ugx_per_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False, server_default="MAAIF")
    valid_date: Mapped[date] = mapped_column(Date, nullable=False, server_default=func.current_date())
    created_at: Mapped[datetime] = _now()


class ConsentRecord(Base):
    __tablename__ = "consent_records"
    id: Mapped[uuid.UUID] = _uuid_pk(False)
    org_id: Mapped[uuid.UUID] = _org_fk()
    farmer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("farmers.id", ondelete="CASCADE"), nullable=False
    )
    consent_text_version: Mapped[str] = mapped_column(Text, nullable=False)
    language: Mapped[str] = mapped_column(Text, nullable=False)
    granted: Mapped[bool] = mapped_column(Boolean, nullable=False)
    method: Mapped[str] = mapped_column(Text, nullable=False)
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    recorded_offline_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    withdrawn_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = _now()


class PlotDeforestationCheck(Base):
    __tablename__ = "plot_deforestation_checks"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    org_id: Mapped[uuid.UUID] = _org_fk()
    plot_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("farm_plots.id", ondelete="CASCADE"), nullable=False
    )
    provider: Mapped[str] = mapped_column(Text, nullable=False)
    dataset_version: Mapped[str | None] = mapped_column(Text)
    result: Mapped[str] = mapped_column(Text, nullable=False)
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    checked_at: Mapped[datetime] = _now()


class EudrEvidencePack(Base):
    __tablename__ = "eudr_evidence_packs"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    org_id: Mapped[uuid.UUID] = _org_fk()
    lot_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("coffee_lots.id"), nullable=False)
    plot_count: Mapped[int] = mapped_column(Integer, nullable=False)
    total_weight_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    storage_key: Mapped[str] = mapped_column(Text, nullable=False)
    manifest_sha256: Mapped[str] = mapped_column(Text, nullable=False)
    share_token_hash: Mapped[str | None] = mapped_column(Text)
    share_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    issued_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    issued_at: Mapped[datetime] = _now()


class MessageTemplate(Base):
    __tablename__ = "message_templates"
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    language: Mapped[str] = mapped_column(Text, primary_key=True)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    reviewed_by_native_speaker: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")


class SmsMessage(Base):
    __tablename__ = "sms_messages"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    org_id: Mapped[uuid.UUID | None] = _org_fk(nullable=True)
    to_phone_e164: Mapped[str] = mapped_column(Text, nullable=False)
    template_key: Mapped[str | None] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    related_receipt_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("intake_receipts.id"))
    provider: Mapped[str] = mapped_column(Text, nullable=False)
    provider_message_id: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="queued")
    cost: Mapped[str | None] = mapped_column(Text)
    last_error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _now()


class AuditLog(Base):
    """Append-only. Written through app.services.audit, never updated or deleted."""

    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    org_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    entity: Mapped[str] = mapped_column(Text, nullable=False)
    entity_id: Mapped[str | None] = mapped_column(Text)
    detail: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    at: Mapped[datetime] = _now()


class BackgroundJob(Base):
    """Durable Postgres job queue (migration 0002). Survives container restarts and scale-to-zero."""

    __tablename__ = "background_jobs"
    id: Mapped[uuid.UUID] = _uuid_pk(True)
    org_id: Mapped[uuid.UUID] = _org_fk()
    job_type: Mapped[str] = mapped_column(Text, nullable=False)
    entity_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="queued")
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="5")
    run_after: Mapped[datetime] = _now()
    last_error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _now()
    updated_at: Mapped[datetime] = _now()


class KvEntry(Base):
    """UNLOGGED Postgres key-value store for OTP challenges and rate limits (no Redis required)."""

    __tablename__ = "kv_store"
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    value: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
