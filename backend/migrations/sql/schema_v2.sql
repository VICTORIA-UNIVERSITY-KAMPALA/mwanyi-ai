CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid() on older Postgres

-- 1. Organizations
CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    org_type TEXT NOT NULL CHECK (org_type IN ('exporter', 'cooperative', 'washing_station', 'dry_mill')),
    country_code CHAR(2) NOT NULL DEFAULT 'UG',
    maaif_license_no TEXT,
    maaif_license_expires_on DATE,
    sponsor_org_id UUID REFERENCES organizations(id),   -- exporter paying for a supplier
    plan TEXT NOT NULL DEFAULT 'pilot' CHECK (plan IN ('pilot', 'starter', 'growth', 'enterprise')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users (staff of an organization)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id),
    phone_e164 TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('org_admin', 'exporter_manager', 'mill_manager', 'buying_agent', 'agronomist')),
    preferred_lang TEXT NOT NULL DEFAULT 'en',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Farmers. IDs are client-generated UUIDv7 (created offline).
CREATE TABLE farmers (
    id UUID PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES organizations(id),
    full_name TEXT NOT NULL,
    phone_e164 TEXT,                          -- optional, may be shared in a household
    preferred_lang TEXT NOT NULL DEFAULT 'lg',
    maaif_registration_no TEXT,
    national_id_enc TEXT,                     -- application-layer encrypted
    land_tenure TEXT CHECK (land_tenure IN ('owned', 'customary', 'leased', 'family', 'other')),
    labour_declaration BOOLEAN,               -- no forced or child labour, as declared
    created_by UUID REFERENCES users(id),
    recorded_offline_at TIMESTAMPTZ NOT NULL,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_farmers_org ON farmers (org_id);
CREATE INDEX idx_farmers_phone ON farmers (org_id, phone_e164);
CREATE UNIQUE INDEX uq_farmers_maaif ON farmers (org_id, maaif_registration_no)
    WHERE maaif_registration_no IS NOT NULL;

-- 4. Farm plots. IDs are client-generated.
CREATE TABLE farm_plots (
    id UUID PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES organizations(id),
    farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
    plot_name TEXT,
    coffee_variety TEXT CHECK (coffee_variety IN ('robusta', 'arabica', 'mixed')),
    area_hectares NUMERIC(8,4) NOT NULL CHECK (area_hectares > 0),
    geom GEOMETRY(Geometry, 4326) NOT NULL,
    capture_method TEXT NOT NULL CHECK (capture_method IN ('walked_polygon', 'single_point', 'imported')),
    capture_accuracy_m NUMERIC(6,2),
    eudr_risk_status TEXT NOT NULL DEFAULT 'not_screened'
        CHECK (eudr_risk_status IN ('not_screened', 'low_risk', 'needs_review', 'high_risk')),
    risk_reviewed_by UUID REFERENCES users(id),
    risk_review_note TEXT,
    overlap_flag BOOLEAN NOT NULL DEFAULT FALSE,
    estimated_harvest_window TEXT,
    recorded_offline_at TIMESTAMPTZ NOT NULL,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT plot_geom_type CHECK (GeometryType(geom) IN ('POINT', 'POLYGON')),
    CONSTRAINT plot_geom_valid CHECK (ST_IsValid(geom)),
    CONSTRAINT plot_polygon_required_4ha CHECK (GeometryType(geom) = 'POLYGON' OR area_hectares < 4)
);
CREATE INDEX idx_farm_plots_geom ON farm_plots USING GIST (geom);
CREATE INDEX idx_farm_plots_farmer ON farm_plots (farmer_id);

-- 5. Intake receipts. Append-only. IDs are client-generated.
CREATE TABLE intake_receipts (
    id UUID PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES organizations(id),
    receipt_code TEXT NOT NULL,
    agent_id UUID NOT NULL REFERENCES users(id),
    farmer_id UUID NOT NULL REFERENCES farmers(id),
    plot_id UUID REFERENCES farm_plots(id),
    collection_center_id UUID,
    coffee_form TEXT NOT NULL CHECK (coffee_form IN ('red_cherry', 'kiboko', 'parchment', 'green')),
    gross_weight_kg NUMERIC(10,2) NOT NULL CHECK (gross_weight_kg > 0),
    net_weight_kg NUMERIC(10,2) NOT NULL CHECK (net_weight_kg > 0),
    deduction_reason TEXT,
    moisture_pct NUMERIC(4,2) CHECK (moisture_pct BETWEEN 0 AND 80),
    clerk_grade TEXT NOT NULL DEFAULT 'ungraded'
        CHECK (clerk_grade IN ('premium', 'faq', 'substandard', 'ungraded')),   -- grade of record
    ai_defect_pct NUMERIC(5,2),               -- advisory, filled after sync
    ai_defects JSONB,
    ai_confidence NUMERIC(4,3),
    sample_photo_key TEXT,                    -- R2 object key, never a public URL
    unit_price_ugx NUMERIC(12,2),
    total_paid_ugx NUMERIC(14,2),
    eudr_stream TEXT NOT NULL DEFAULT 'conventional'
        CHECK (eudr_stream IN ('eudr_segregated', 'conventional')),             -- set by server at sync
    recorded_offline_at TIMESTAMPTZ NOT NULL,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT net_le_gross CHECK (net_weight_kg <= gross_weight_kg),
    UNIQUE (org_id, receipt_code)
);
CREATE INDEX idx_receipts_org_time ON intake_receipts (org_id, recorded_offline_at DESC);

-- 6. Coffee lots
CREATE TABLE coffee_lots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id),
    lot_code TEXT NOT NULL,
    stage TEXT NOT NULL CHECK (stage IN ('collection_batch', 'washing_lot', 'dry_mill_lot', 'export_container')),
    coffee_form TEXT NOT NULL CHECK (coffee_form IN ('red_cherry', 'kiboko', 'parchment', 'green')),
    eudr_stream TEXT NOT NULL CHECK (eudr_stream IN ('eudr_segregated', 'conventional')),
    input_weight_kg NUMERIC(12,2) NOT NULL DEFAULT 0,    -- sum of allocations in
    output_weight_kg NUMERIC(12,2),                      -- weighed after processing
    avg_moisture_pct NUMERIC(4,2),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'shipped')),
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (org_id, lot_code),
    CONSTRAINT output_le_input CHECK (output_weight_kg IS NULL OR output_weight_kg <= input_weight_kg)
);

-- 7. Lot lineage. Exactly one source per row.
CREATE TABLE lot_lineage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id),
    child_lot_id UUID NOT NULL REFERENCES coffee_lots(id),
    parent_lot_id UUID REFERENCES coffee_lots(id),
    source_receipt_id UUID REFERENCES intake_receipts(id),
    allocated_weight_kg NUMERIC(12,2) NOT NULL CHECK (allocated_weight_kg > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT one_source CHECK ((parent_lot_id IS NULL) <> (source_receipt_id IS NULL)),
    CONSTRAINT no_self_parent CHECK (parent_lot_id IS NULL OR parent_lot_id <> child_lot_id)
);
CREATE INDEX idx_lineage_child ON lot_lineage (child_lot_id);
CREATE INDEX idx_lineage_parent ON lot_lineage (parent_lot_id);
CREATE INDEX idx_lineage_receipt ON lot_lineage (source_receipt_id);

-- 8. Planting hub sessions. IDs are client-generated.
CREATE TABLE planting_ai_sessions (
    id UUID PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES organizations(id),
    farmer_id UUID REFERENCES farmers(id),
    plot_id UUID REFERENCES farm_plots(id),
    submitted_by UUID REFERENCES users(id),
    channel TEXT NOT NULL DEFAULT 'pwa' CHECK (channel IN ('pwa', 'whatsapp')),
    feature_type TEXT NOT NULL CHECK (feature_type IN ('disease_pest_scan', 'harvest_readiness', 'agronomy_copilot')),
    image_key TEXT,
    detected_condition TEXT,
    severity_level TEXT CHECK (severity_level IN ('none', 'low', 'moderate', 'high')),
    confidence NUMERIC(4,3),
    user_prompt TEXT,
    ai_recommendation TEXT,                   -- null until analysed
    ai_model TEXT,
    language TEXT NOT NULL DEFAULT 'en',
    recorded_offline_at TIMESTAMPTZ NOT NULL,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Collection centers
CREATE TABLE collection_centers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id),
    name TEXT NOT NULL,
    district TEXT NOT NULL,
    location GEOMETRY(Point, 4326) NOT NULL,
    buying_days TEXT[] NOT NULL,              -- {'mon','wed','fri'}
    accepted_forms TEXT[] NOT NULL,
    posted_price_ugx JSONB NOT NULL DEFAULT '{}',
    scale_verified_on DATE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Sell Ready pings
CREATE TABLE sell_ready_pings (
    id UUID PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES organizations(id),
    farmer_id UUID NOT NULL REFERENCES farmers(id),
    plot_id UUID REFERENCES farm_plots(id),
    raised_by UUID REFERENCES users(id),
    coffee_form TEXT NOT NULL,
    estimated_kg NUMERIC(10,2) NOT NULL CHECK (estimated_kg > 0),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'scheduled', 'collected', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Price board (public, not tenant-scoped)
CREATE TABLE price_board (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    district TEXT,                            -- null = national
    coffee_type TEXT NOT NULL CHECK (coffee_type IN ('kiboko', 'faq', 'arabica_parchment')),
    price_min_ugx_per_kg NUMERIC(12,2) NOT NULL,
    price_max_ugx_per_kg NUMERIC(12,2) NOT NULL,
    source TEXT NOT NULL DEFAULT 'MAAIF',
    valid_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT price_range CHECK (price_min_ugx_per_kg <= price_max_ugx_per_kg)
);

-- Supporting tables --------------------------------------------------------

-- S1. Consent (R1)
CREATE TABLE consent_records (
    id UUID PRIMARY KEY,
    org_id UUID NOT NULL REFERENCES organizations(id),
    farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE CASCADE,
    consent_text_version TEXT NOT NULL,
    language TEXT NOT NULL,
    granted BOOLEAN NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('read_aloud', 'self_read', 'paper')),
    recorded_by UUID REFERENCES users(id),
    recorded_offline_at TIMESTAMPTZ NOT NULL,
    withdrawn_at TIMESTAMPTZ
);

-- S2. Deforestation screening evidence (T7)
CREATE TABLE plot_deforestation_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id),
    plot_id UUID NOT NULL REFERENCES farm_plots(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,                   -- 'whisp', 'manual', 'stub'
    dataset_version TEXT,
    result TEXT NOT NULL CHECK (result IN ('low_risk', 'needs_review', 'high_risk', 'error')),
    payload JSONB,
    checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- S3. Evidence packs (P2, S1). Immutable once issued.
CREATE TABLE eudr_evidence_packs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES organizations(id),
    lot_id UUID NOT NULL REFERENCES coffee_lots(id),
    plot_count INTEGER NOT NULL,
    total_weight_kg NUMERIC(12,2) NOT NULL,
    storage_key TEXT NOT NULL,
    manifest_sha256 TEXT NOT NULL,
    share_token_hash TEXT,
    share_expires_at TIMESTAMPTZ,
    issued_by UUID REFERENCES users(id),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- S4. Message templates (P3). Receipts are templates, never model output.
CREATE TABLE message_templates (
    key TEXT NOT NULL,
    language TEXT NOT NULL,
    body TEXT NOT NULL,
    reviewed_by_native_speaker BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (key, language)
);

-- S5. Outbound SMS log
CREATE TABLE sms_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES organizations(id),
    to_phone_e164 TEXT NOT NULL,
    template_key TEXT,
    body TEXT NOT NULL,
    related_receipt_id UUID REFERENCES intake_receipts(id),
    provider TEXT NOT NULL,
    provider_message_id TEXT,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'delivered', 'failed')),
    cost TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_sms_receipt ON sms_messages (related_receipt_id, template_key)
    WHERE related_receipt_id IS NOT NULL;     -- one receipt SMS per receipt, even on replay

-- S6. Audit log (S1). Append-only.
CREATE TABLE audit_log (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    org_id UUID,
    actor_user_id UUID,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id TEXT,
    detail JSONB,
    at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
