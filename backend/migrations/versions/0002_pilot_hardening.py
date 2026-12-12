"""Pilot hardening: durable Postgres job queue, Postgres KV store (no Redis required),
session revocation, sync updated_at triggers, drugar price type, missing constraints & indexes,
and least-privilege mwanyi_app grants.

Revision ID: 0002_pilot_hardening
Revises: 0001_schema_v2
Create Date: 2026-12-11
"""

from __future__ import annotations

from alembic import op

from app.sqlsplit import split_sql

revision = "0002_pilot_hardening"
down_revision = "0001_schema_v2"
branch_labels = None
depends_on = None

APP_ROLE = "mwanyi_app"
ORG_SETTING = "NULLIF(current_setting('app.org_id', true), '')::uuid"

UPGRADE_SQL = f"""
-- 1. Durable Postgres job queue (survives restarts & scale-to-zero on Cloud Run / Containers)
CREATE TABLE background_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id),
    job_type TEXT NOT NULL CHECK (
        job_type IN ('run_screening', 'send_sms', 'run_defect_scan', 'run_plant_diagnosis',
                     'run_agronomy_copilot')
    ),
    entity_id UUID NOT NULL,
    payload JSONB,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
    run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_jobs_pending ON background_jobs (run_after, id)
    WHERE status = 'queued';
CREATE INDEX idx_jobs_org_status ON background_jobs (org_id, status, created_at DESC);

ALTER TABLE background_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE background_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON background_jobs
    USING (org_id = {ORG_SETTING})
    WITH CHECK (org_id = {ORG_SETTING});
CREATE POLICY worker_claim ON background_jobs
    USING (current_setting('app.job_worker', true) = '1')
    WITH CHECK (current_setting('app.job_worker', true) = '1');
CREATE POLICY sms_delivery_callback ON sms_messages FOR ALL
    USING (provider_message_id IS NOT NULL
           AND provider_message_id = NULLIF(current_setting('app.sms_provider_id', true), ''))
    WITH CHECK (provider_message_id IS NOT NULL
                AND provider_message_id = NULLIF(current_setting('app.sms_provider_id', true), ''));

-- 2. Postgres key-value store for OTP challenges and rate limits (replaces mandatory Redis)
CREATE UNLOGGED TABLE kv_store (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_kv_expires ON kv_store (expires_at);

-- 3. Session revocation, sync pull updated_at columns, and SMS failure reasons
ALTER TABLE users ADD COLUMN tokens_valid_after TIMESTAMPTZ;
ALTER TABLE farm_plots ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE consent_records ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE sms_messages ADD COLUMN last_error TEXT;

UPDATE farm_plots SET updated_at = synced_at;
UPDATE consent_records SET updated_at = recorded_offline_at;

-- 4. Keep updated_at current on every plot/consent/job update so GET /v1/sync/pull never misses changes
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER farm_plots_touch_updated_at BEFORE UPDATE ON farm_plots
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER consent_records_touch_updated_at BEFORE UPDATE ON consent_records
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER background_jobs_touch_updated_at BEFORE UPDATE ON background_jobs
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- 5. Schema constraints & missing FK
ALTER TABLE price_board DROP CONSTRAINT IF EXISTS price_board_coffee_type_check;
ALTER TABLE price_board ADD CONSTRAINT price_board_coffee_type_check
    CHECK (coffee_type IN ('kiboko', 'faq', 'arabica_parchment', 'drugar'));
ALTER TABLE price_board ADD CONSTRAINT price_non_negative
    CHECK (price_min_ugx_per_kg >= 0 AND price_max_ugx_per_kg >= 0);

ALTER TABLE sell_ready_pings ADD CONSTRAINT ping_coffee_form_check
    CHECK (coffee_form IN ('red_cherry', 'kiboko', 'parchment', 'green'));

ALTER TABLE intake_receipts ADD CONSTRAINT fk_receipts_collection_center
    FOREIGN KEY (collection_center_id) REFERENCES collection_centers(id);

ALTER TABLE coffee_lots ADD CONSTRAINT lot_weights_valid
    CHECK (
        input_weight_kg >= 0
        AND (output_weight_kg IS NULL OR output_weight_kg > 0)
        AND (avg_moisture_pct IS NULL OR avg_moisture_pct BETWEEN 0 AND 80)
    );

-- 6. Operational & security indexes
CREATE INDEX idx_users_org ON users (org_id);
CREATE INDEX idx_farm_plots_org_risk ON farm_plots (org_id, eudr_risk_status);
CREATE INDEX idx_farm_plots_updated ON farm_plots (org_id, updated_at);
CREATE INDEX idx_consent_farmer ON consent_records (farmer_id);
CREATE INDEX idx_consent_updated ON consent_records (org_id, updated_at);
CREATE INDEX idx_checks_plot_time ON plot_deforestation_checks (plot_id, checked_at DESC);
CREATE UNIQUE INDEX uq_packs_share_token ON eudr_evidence_packs (share_token_hash)
    WHERE share_token_hash IS NOT NULL;
CREATE INDEX idx_packs_lot_time ON eudr_evidence_packs (lot_id, issued_at DESC);
CREATE INDEX idx_centers_location ON collection_centers USING GIST (location);
CREATE INDEX idx_centers_org ON collection_centers (org_id);
CREATE INDEX idx_price_board_date ON price_board (valid_date DESC, created_at DESC);
CREATE INDEX idx_audit_org_at ON audit_log (org_id, at DESC);
CREATE INDEX idx_receipts_farmer ON intake_receipts (farmer_id);
CREATE INDEX idx_receipts_plot ON intake_receipts (plot_id);

-- 7. Least-privilege grants for mwanyi_app
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{APP_ROLE}') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON background_jobs, kv_store TO {APP_ROLE};
        REVOKE DELETE ON intake_receipts, eudr_evidence_packs, lot_lineage, plot_deforestation_checks
            FROM {APP_ROLE};
        REVOKE INSERT, UPDATE, DELETE ON organizations FROM {APP_ROLE};
    END IF;
END;
$$;
"""

DOWNGRADE_SQL = f"""
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{APP_ROLE}') THEN
        GRANT DELETE ON intake_receipts, eudr_evidence_packs, lot_lineage, plot_deforestation_checks
            TO {APP_ROLE};
        GRANT INSERT, UPDATE, DELETE ON organizations TO {APP_ROLE};
    END IF;
END;
$$;

DROP INDEX IF EXISTS idx_receipts_plot;
DROP INDEX IF EXISTS idx_receipts_farmer;
DROP INDEX IF EXISTS idx_audit_org_at;
DROP INDEX IF EXISTS idx_price_board_date;
DROP INDEX IF EXISTS idx_centers_org;
DROP INDEX IF EXISTS idx_centers_location;
DROP INDEX IF EXISTS idx_packs_lot_time;
DROP INDEX IF EXISTS uq_packs_share_token;
DROP INDEX IF EXISTS idx_checks_plot_time;
DROP INDEX IF EXISTS idx_consent_updated;
DROP INDEX IF EXISTS idx_consent_farmer;
DROP INDEX IF EXISTS idx_farm_plots_updated;
DROP INDEX IF EXISTS idx_farm_plots_org_risk;
DROP INDEX IF EXISTS idx_users_org;

ALTER TABLE coffee_lots DROP CONSTRAINT IF EXISTS lot_weights_valid;
ALTER TABLE intake_receipts DROP CONSTRAINT IF EXISTS fk_receipts_collection_center;
ALTER TABLE sell_ready_pings DROP CONSTRAINT IF EXISTS ping_coffee_form_check;
ALTER TABLE price_board DROP CONSTRAINT IF EXISTS price_non_negative;
ALTER TABLE price_board DROP CONSTRAINT IF EXISTS price_board_coffee_type_check;
ALTER TABLE price_board ADD CONSTRAINT price_board_coffee_type_check
    CHECK (coffee_type IN ('kiboko', 'faq', 'arabica_parchment'));

DROP TRIGGER IF EXISTS background_jobs_touch_updated_at ON background_jobs;
DROP TRIGGER IF EXISTS consent_records_touch_updated_at ON consent_records;
DROP TRIGGER IF EXISTS farm_plots_touch_updated_at ON farm_plots;
DROP FUNCTION IF EXISTS touch_updated_at();

ALTER TABLE sms_messages DROP COLUMN IF EXISTS last_error;
ALTER TABLE consent_records DROP COLUMN IF EXISTS updated_at;
ALTER TABLE farm_plots DROP COLUMN IF EXISTS updated_at;
ALTER TABLE users DROP COLUMN IF EXISTS tokens_valid_after;

DROP POLICY IF EXISTS sms_delivery_callback ON sms_messages;
DROP TABLE IF EXISTS kv_store CASCADE;
DROP TABLE IF EXISTS background_jobs CASCADE;
"""


def upgrade_statements() -> list[str]:
    return split_sql(UPGRADE_SQL)


def downgrade_statements() -> list[str]:
    return split_sql(DOWNGRADE_SQL)


def upgrade() -> None:
    for statement in upgrade_statements():
        op.execute(statement)


def downgrade() -> None:
    for statement in downgrade_statements():
        op.execute(statement)
