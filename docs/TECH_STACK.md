# Mwanyi Ai — Tech Stack

**Version 1.4.** December 9, 2026: hosting moved to Cloudflare (web app on Workers, API in a Cloudflare Container), database named as Supabase Postgres with PostGIS, monitoring and email rows added, and rows that described unbuilt work marked as planned. Version 1.3 (December 8) added the weather, training data and hardware rows. Version 1.1 was amended after the loophole review. References like (T5) point to [LOOPHOLE_ANALYSIS.md](LOOPHOLE_ANALYSIS.md). The canonical schema is the migration in `backend/migrations/`. The SQL below is a copy for reading.

## Architecture Overview

Monorepo with two apps (root `package.json` scripts delegate to each):
- `frontend`: Next.js PWA, deployed to Cloudflare Workers with the `@opennextjs/cloudflare` adapter
- `backend`: FastAPI, deployed as a Docker image in a Cloudflare Container behind a small Worker

**Hosting is Cloudflare (v1.4).** The web app, the API, file storage (R2), DNS and the CDN sit on one Cloudflare account. Containers need the Workers Paid plan ($5 a month). They scale to zero and are billed per 10 ms of running time.

**Why a Container and not a Python Worker for the API:** Python Workers run FastAPI, but they run Pyodide, not CPython. Pyodide builds of `PyProj` lag behind, and SQLAlchemy with psycopg over a Worker socket is untested for us. A Container runs `backend/Dockerfile` unchanged, with Shapely, PyProj and Alembic. If the geometry checks later move into PostGIS (`ST_IsValid`, `ST_Area(geography)`), the API loses its PyProj dependency and a Worker port becomes possible. (T4)

**Why not Cloudflare D1:** D1 is SQLite. It has no PostGIS and no row-level security, and both carry the plot geometry and the tenant isolation.

**Database: Supabase Postgres, EU region, Pro plan.** Supabase provides PostGIS and row-level security, so the schema below and the `app.org_id` policies carry over unchanged. The API connects with the direct connection string as a non-owner role and does not use the Supabase JavaScript client or Supabase Auth: auth stays in our API (phone OTP). The free plan pauses idle projects and has no backups, so the pilot runs on Pro. Point-in-time recovery is a paid add-on: decide before go-live and test a restore either way. (T2, T4)

**Region:** the API container and the database run as close to each other as possible, with the database in an EU region. Latency from Uganda is acceptable for a sync-based app. The region is named in the data processing agreements, and the transfer out of Uganda is covered in the PDPO registration. (T4)

**Cold starts:** a container that has gone to sleep takes time to wake. Measure it before the pilot. The outbox retries a failed sync, so a slow first request costs time but loses nothing.

## Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| **Frontend** | Next.js 16 (App Router) + React 19 + Tailwind CSS 4 + Motion | "14+" in v1.0. Tailwind 4 keeps design tokens in CSS (`@theme`), not `tailwind.config.ts`. shadcn/ui is not used: form controls are our own (`src/components/ui.tsx`). The signed-in app is client-rendered and works offline. |
| **Web hosting** | Cloudflare Workers via `@opennextjs/cloudflare` | The adapter supports Next.js 16, the App Router, Partial Prerendering and `'use cache'`, so `cacheComponents` stays on. Replaces Vercel. |
| **PWA** | Hand-written service worker (`frontend/public/sw.js`) | Caches the app shell and static files. Chosen during the build because the Next.js 16 scaffold builds with Turbopack and Serwist's Next plugin is webpack-based. Revisit Serwist when precache manifests are needed. `next-pwa` is unmaintained. (T5) |
| **Offline storage** | Dexie.js (IndexedDB) | Local tables plus a **sync outbox**. Client-generated UUIDv7 IDs. |
| **Sync** | Outbox flush on app open, `online` event, timer, and Background Sync where available | Background Sync alone is Chromium-only. (T5) |
| **Plot capture** | Geolocation API, drawn on canvas | No tiles needed in the field. (T6) |
| **Maps (review)** | MapLibre GL + PMTiles basemap (planned, not built) | Replaces Mapbox, which has no web offline mode. PMTiles can be served from R2. Satellite imagery online at HQ only. (T6) |
| **Backend API** | FastAPI + SQLAlchemy 2 + psycopg 3, in a Cloudflare Container | Shapely and PyProj for validation. GeoPandas removed. (T4) |
| **Database** | Supabase Postgres 16+ with PostGIS, EU region, Pro plan | Row-level security for tenant isolation. Point-in-time recovery decided before go-live. A restore is tested before go-live. (T2, T4) |
| **Migrations** | Alembic in `backend` | The only source of schema truth. Run against Supabase from CI or a release step, never from the Supabase dashboard. (T10) |
| **Cache** | Redis (host not chosen) | OTP challenges, rate limits. The API falls back to memory when `REDIS_URL` is empty, which is unsafe once more than one container runs. Pick a managed Redis reachable from the container before scaling past one instance. |
| **File storage** | Cloudflare R2, private bucket | Signed URLs only. (S1) |
| **Auth** | Phone OTP by SMS, 30-day device session, local PIN for offline unlock | (T5) |
| **SMS** | Africa's Talking, behind a provider interface | Sender ID applied for on day 1. (T3) |
| **WhatsApp, inbound SMS, USSD** | Deferred to after the pilot | (T3) |
| **Deforestation screening** | FAO Whisp API, behind a provider interface | Risk screening with stored evidence. (T7) |
| **API contract** | OpenAPI from FastAPI. Generated TypeScript types planned (`openapi-typescript`) | Not built yet: `src/lib/api.ts` is a thin fetch wrapper and `src/lib/sync.ts` maps the wire format by hand. (T10) |
| **Payments** | MTN Mobile Money / Airtel Money (Phase 2+) | Signed, idempotent callbacks when built. |
| **Weather (post-pilot)** | Provider not chosen, behind an interface | UNMA 10-day agromet bulletins and seasonal outlooks, plus a gridded forecast for the plot centroid. Cached on the phone with a timestamp. |
| **Vision training data (post-pilot)** | Public coffee leaf sets (RoCoLe, JMuBEN, a Ugandan smartphone set), then our own agronomist-labelled field photos | Licences checked before use. No farmer name or phone in training data. See [FEATURES.md](FEATURES.md#training-data-for-the-plant--cherry-doctor-v13). |
| **Hardware** | None in the pilot | Bluetooth scales and moisture meters only when a paying customer asks. |
| **Error tracking** | Sentry (planned) | Web and API. Scrub phone numbers, names and national IDs before sending. |
| **Uptime** | UptimeRobot, free plan (planned) | Checks the API health route and the public price board. |
| **Email** | Resend (planned, HQ only) | Evidence packs and HQ notices. Farmers get SMS, never email. |
| **Analytics** | None in the pilot | PostHog or Plausible may come later for the HQ dashboard only. Never in the farmer-facing app, and no farmer PII in events. |
| **CI** | GitHub Actions | Lint, type-check, tests and build for the web app. Ruff, Alembic up and down, and pytest against PostGIS for the API. |

## AI Engine Allocation (T8)

Model IDs are configuration. Check the provider's deprecation page before go-live: the Gemini 2.5 line named in v1.0 has an unclear retirement status as of November 2026.

| Engine | Use Case | Route |
|--------|----------|-------|
| **Gemini Flash class** (`GEMINI_MODEL_VISION`) | Sample defect scan, leaf and berry diagnosis, ripeness | `/intake`, `/planting` |
| **Gemini Pro class** (`GEMINI_MODEL_TEXT`) | Agronomy copilot (P2) | `/planting` |
| **Claude** (`CLAUDE_MODEL`) | Legacy ledger ingestion, audit summaries (P2) | Backend batch jobs |

Rules:
- All AI calls go through one service interface with a deterministic fallback, so the app works with no key set.
- Responses are structured JSON validated against a schema. Invalid output is discarded.
- No farmer name, phone or ID is sent to an AI provider. Photos and plot-free context only.
- SMS receipts are templates, never model output.
- Chemical products come only from an approved list.

## App Route Map

| Route | Purpose | Primary User |
|-------|---------|-------------|
| `/dashboard` | HQ overview: mapping progress, lots by EUDR stream, items needing review | Exporter HQ |
| `/intake` | Offline first-mile buying, clerk grade, receipt | Washing Station / Buying Agent |
| `/lots` | Segregated lot tracking, weight reconciliation, evidence packs | Dry Mill / Exporter |
| `/farmers` | Farmer registry, consent, plot capture | Buying Agent / Exporter |
| `/planting` | AI Plant & Cherry Doctor (P1). Readiness and copilot (P2). | Agronomist / Agent |
| `/market-board` | Public indicative prices. Centers and Sell Ready for signed-in users. | All |
| `/admin` | Users, centers, posted prices | Org Admin |
| `/login` | Phone OTP and PIN | All staff |

## Security and Data Protection (S1, R1)

- Tenant isolation: `org_id` on every tenant table and Postgres row-level security. The API sets `app.org_id` per transaction and connects as a non-owner role.
- National ID encrypted at the application layer with `ENCRYPTION_KEY`. Never logged, never in SMS, never sent to AI.
- Photos in a private R2 bucket, served by short-lived signed URLs.
- OTP: 6 digits, stored hashed, 5-minute expiry, 5 attempts, limits per phone and per IP.
- Callbacks (SMS delivery reports now, payments later): secret path token and allow-list now. Signature verification and idempotency keys for payments.
- Append-only `audit_log` for creates, edits, exports and shares.
- Evidence packs: SHA-256 manifest, immutable once issued, retained five years.
- Consent recorded per farmer with text version.
- Secrets in environment variables. `.env.example` is committed, `.env` is not.

## Core PostgreSQL + PostGIS Schema (v2)

The 11 locked tables are kept and amended. Six supporting tables are added. (T2, C1, C2, R1)

```sql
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

-- Tenant isolation: every tenant table gets this policy.
-- ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE <t> FORCE ROW LEVEL SECURITY;
-- CREATE POLICY tenant_isolation ON <t>
--     USING (org_id = current_setting('app.org_id', true)::uuid)
--     WITH CHECK (org_id = current_setting('app.org_id', true)::uuid);
```

### Rules the database cannot express, enforced in the API

- **Segregation guard:** an `eudr_segregated` lot accepts only segregated receipts and segregated parent lots. (C1)
- **Remaining weight:** total allocated from a receipt or lot cannot exceed its net or output weight. Checked under row lock.
- **Receipt stream:** `eudr_segregated` only if the plot is a mapped plot of that farmer, `low_risk`, with consent granted and not withdrawn.
- **Out-turn bounds:** output over input per form change is compared to configurable ranges and flagged outside them.

## Sync Protocol (T5)

- `POST /v1/sync/push` takes a batch of typed operations, each with its client UUIDv7. The server upserts by ID and returns a per-item result. Replays are harmless.
- `GET /v1/sync/pull?since=` returns farmers, plots and prices changed since the cursor.
- Records sync without waiting for their photo. The photo is its own outbox op: it uploads to a signed URL, then an `intake_photo` op (or the planting session sent again) attaches the object key. A failed upload stays queued on the phone and is retried on each sync. After 20 failed tries it is marked refused with the reason, and the photo is still kept on the phone.
- The push response carries `warnings` (for example a receipt code the server had to change because of a collision). The app shows them to the agent.
- Server-side effects on first insert of a receipt: set `eudr_stream`, queue the SMS, queue the AI scan.

## Environment Variables

```
# web
NEXT_PUBLIC_API_URL=

# api
DATABASE_URL=
REDIS_URL=
JWT_SECRET=
ENCRYPTION_KEY=
ALLOWED_ORIGINS=

GEMINI_API_KEY=
GEMINI_MODEL_VISION=
GEMINI_MODEL_TEXT=
CLAUDE_API_KEY=
CLAUDE_MODEL=

SMS_PROVIDER=log            # log | africastalking
AFRICASTALKING_API_KEY=
AFRICASTALKING_USERNAME=
AFRICASTALKING_SENDER_ID=
SMS_CALLBACK_TOKEN=

SCREENING_PROVIDER=stub     # stub | whisp
WHISP_API_KEY=

S3_ENDPOINT=                # https://<account_id>.r2.cloudflarestorage.com
S3_BUCKET=
S3_ACCESS_KEY=
S3_SECRET_KEY=

SENTRY_DSN=                 # planned
RESEND_API_KEY=             # planned
```

`DATABASE_URL` is the Supabase direct connection string for the API's non-owner role. Secrets live in the Cloudflare dashboard (Worker secrets and container environment), never in `wrangler` config files in the repository.

## Third-Party Integrations

| Service | Purpose | Pilot status |
|---------|---------|--------------|
| Africa's Talking | SMS: OTP, receipts | P0. Sender ID lead time two to three weeks. |
| FAO Whisp | Deforestation risk screening | P0 |
| Gemini | Vision and text | P0 for defect scan, P1 for Plant Doctor |
| Cloudflare Workers and Containers | Web app and API hosting, DNS, CDN | P0 |
| Cloudflare R2 | Photos and evidence packs | P0. `S3Storage` is not yet tested against R2. |
| Supabase | Postgres with PostGIS | P0 |
| Sentry | Error tracking | P0 |
| UptimeRobot | Uptime checks | P0 |
| Resend | HQ email | P2 |
| MAAIF | Indicative prices (manual entry), registration numbers | P1 |
| Claude | Ledger ingestion | P2 |
| WhatsApp (Meta Cloud API or reseller) | Farmer messaging | P2 |
| Mobile money | Disbursement | Phase 2 |

## Pilot cost drivers (P9)

The v1.0 figure of $460 a month was not itemized and is an estimate. The lines that move it: the Cloudflare Workers Paid plan and container time, Supabase Pro and point-in-time recovery if chosen, SMS volume (about two messages per delivery plus OTPs), the sender ID fee per network, AI calls per photo, and R2 storage. Measure in Week 2 and replace the estimate.
