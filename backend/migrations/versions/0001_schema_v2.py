"""Schema v2: 17 tables, row-level security, append-only guards, template seed.

Revision ID: 0001_schema_v2
Revises:
Create Date: 2026-11-30

The table DDL in sql/schema_v2.sql is copied line for line from
docs/TECH_STACK.md ("Core PostgreSQL + PostGIS Schema (v2)"). From here on this
directory is the schema's source of truth and the doc is the copy.

ROLES. Run migrations as the owner role (MIGRATION_DATABASE_URL). Run the API
as a different role that is neither superuser nor BYPASSRLS (DATABASE_URL):
superusers skip row-level security entirely. If a role named `mwanyi_app`
exists when this migration runs, it is granted what the API needs. Create it
first, for example:  CREATE ROLE mwanyi_app LOGIN PASSWORD '...';

RLS SETTINGS read by the policies (set per transaction by app/db.py):
  app.org_id            the signed-in user's organization
  app.auth_phone        login only: exposes the one users row with that phone
  app.share_token_hash  public share link only: exposes the one matching pack
"""

from __future__ import annotations

from pathlib import Path

import sqlalchemy as sa
from alembic import op

from app.services.templates import load_templates_file
from app.sqlsplit import split_sql

revision = "0001_schema_v2"
down_revision = None
branch_labels = None
depends_on = None

APP_ROLE = "mwanyi_app"
SCHEMA_SQL = (Path(__file__).resolve().parents[1] / "sql" / "schema_v2.sql").read_text(encoding="utf-8")

# Tables with a NOT NULL org_id: the standard policy.
TENANT_TABLES = (
    "users",
    "farmers",
    "farm_plots",
    "intake_receipts",
    "coffee_lots",
    "lot_lineage",
    "planting_ai_sessions",
    "collection_centers",
    "sell_ready_pings",
    "consent_records",
    "plot_deforestation_checks",
    "eudr_evidence_packs",
    # org_id is nullable here. Under the standard policy a row with a NULL org_id
    # can be neither read nor written by the API role, which is the intent: the
    # API always knows the org of a message it sends.
    "sms_messages",
)
# Every table that gets ENABLE + FORCE. price_board and message_templates are
# public reference data with no org_id and stay outside RLS.
RLS_TABLES = ("organizations", *TENANT_TABLES, "audit_log")

# TECH_STACK.md writes the predicate as current_setting('app.org_id', true)::uuid.
# NULLIF is added because a custom setting that was once SET LOCAL on a pooled
# connection reads back as '' afterwards, and ''::uuid raises instead of
# matching nothing.
ORG_SETTING = "NULLIF(current_setting('app.org_id', true), '')::uuid"


def rls_sql() -> str:
    parts: list[str] = []
    for table in RLS_TABLES:
        parts.append(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;")
        parts.append(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY;")
    for table in TENANT_TABLES:
        parts.append(
            f"CREATE POLICY tenant_isolation ON {table}\n"
            f"    USING (org_id = {ORG_SETTING})\n"
            f"    WITH CHECK (org_id = {ORG_SETTING});"
        )
    parts.append(
        # An organization sees only its own row, so org names cannot leak across
        # tenants (C5). Enrolling a new organization: set app.org_id to the new id
        # in the same transaction as the INSERT, or do it as a superuser.
        "CREATE POLICY tenant_isolation ON organizations\n"
        f"    USING (id = {ORG_SETTING})\n"
        f"    WITH CHECK (id = {ORG_SETTING});"
    )
    parts.append(
        # Login happens before a tenant is known. Read-only, one phone at a time.
        "CREATE POLICY auth_lookup ON users FOR SELECT\n"
        "    USING (phone_e164 = NULLIF(current_setting('app.auth_phone', true), ''));"
    )
    parts.append(
        # Importer share link (P6): read-only, by the SHA-256 of the token.
        "CREATE POLICY share_lookup ON eudr_evidence_packs FOR SELECT\n"
        "    USING (share_token_hash IS NOT NULL\n"
        "           AND share_token_hash = NULLIF(current_setting('app.share_token_hash', true), ''));"
    )
    # audit_log: read your own org, insert for your own org or with no org
    # (events before sign-in). No UPDATE or DELETE policy exists, so both are denied.
    parts.append(f"CREATE POLICY audit_select ON audit_log FOR SELECT\n    USING (org_id = {ORG_SETTING});")
    parts.append(
        "CREATE POLICY audit_insert ON audit_log FOR INSERT\n"
        f"    WITH CHECK (org_id IS NULL OR org_id = {ORG_SETTING});"
    )
    return "\n".join(parts)


# Rules that hold even for the table owner. Keep this SQL free of percent signs
# and of single-colon words (":name"): the statements are sent without
# parameters, and either would be read as a placeholder.
GUARDS_SQL = """
CREATE FUNCTION audit_log_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_log is append-only';
END;
$$;

CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

-- Evidence packs are immutable once issued and retained five years (S1).
-- Only the share-link columns may change.
CREATE FUNCTION evidence_pack_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'issued evidence packs cannot be deleted';
    END IF;
    IF (NEW.id, NEW.org_id, NEW.lot_id, NEW.plot_count, NEW.total_weight_kg,
        NEW.storage_key, NEW.manifest_sha256, NEW.issued_by, NEW.issued_at)
       IS DISTINCT FROM
       (OLD.id, OLD.org_id, OLD.lot_id, OLD.plot_count, OLD.total_weight_kg,
        OLD.storage_key, OLD.manifest_sha256, OLD.issued_by, OLD.issued_at) THEN
        RAISE EXCEPTION 'issued evidence packs are immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER evidence_pack_no_change BEFORE UPDATE OR DELETE ON eudr_evidence_packs
    FOR EACH ROW EXECUTE FUNCTION evidence_pack_immutable();

-- Intake receipts are append-only (T5). After insert only the advisory AI
-- fields and the photo key may be filled in.
CREATE FUNCTION intake_receipt_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'intake receipts cannot be deleted';
    END IF;
    IF (NEW.id, NEW.org_id, NEW.receipt_code, NEW.agent_id, NEW.farmer_id, NEW.plot_id,
        NEW.collection_center_id, NEW.coffee_form, NEW.gross_weight_kg, NEW.net_weight_kg,
        NEW.deduction_reason, NEW.moisture_pct, NEW.clerk_grade, NEW.unit_price_ugx,
        NEW.total_paid_ugx, NEW.eudr_stream, NEW.recorded_offline_at, NEW.synced_at)
       IS DISTINCT FROM
       (OLD.id, OLD.org_id, OLD.receipt_code, OLD.agent_id, OLD.farmer_id, OLD.plot_id,
        OLD.collection_center_id, OLD.coffee_form, OLD.gross_weight_kg, OLD.net_weight_kg,
        OLD.deduction_reason, OLD.moisture_pct, OLD.clerk_grade, OLD.unit_price_ugx,
        OLD.total_paid_ugx, OLD.eudr_stream, OLD.recorded_offline_at, OLD.synced_at) THEN
        RAISE EXCEPTION 'intake receipts are append-only';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER intake_receipt_no_change BEFORE UPDATE OR DELETE ON intake_receipts
    FOR EACH ROW EXECUTE FUNCTION intake_receipt_append_only();
"""

GRANTS_SQL = f"""
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{APP_ROLE}') THEN
        GRANT USAGE ON SCHEMA public TO {APP_ROLE};
        GRANT SELECT, INSERT, UPDATE, DELETE ON
            organizations, users, farmers, farm_plots, intake_receipts, coffee_lots, lot_lineage,
            planting_ai_sessions, collection_centers, sell_ready_pings, price_board, consent_records,
            plot_deforestation_checks, eudr_evidence_packs, sms_messages
            TO {APP_ROLE};
        GRANT SELECT ON message_templates TO {APP_ROLE};
        GRANT SELECT, INSERT ON audit_log TO {APP_ROLE};
    ELSE
        RAISE NOTICE 'Role {APP_ROLE} does not exist. Create it and grant privileges by hand.';
    END IF;
END;
$$;
"""

DOWNGRADE_SQL = """
DROP TABLE IF EXISTS audit_log, sms_messages, message_templates, eudr_evidence_packs,
    plot_deforestation_checks, consent_records, price_board, sell_ready_pings, collection_centers,
    planting_ai_sessions, lot_lineage, coffee_lots, intake_receipts, farm_plots, farmers, users,
    organizations CASCADE;
DROP FUNCTION IF EXISTS audit_log_append_only();
DROP FUNCTION IF EXISTS evidence_pack_immutable();
DROP FUNCTION IF EXISTS intake_receipt_append_only();
"""


def upgrade_statements() -> list[str]:
    """Every statement the upgrade runs, in order, apart from the template seed."""
    return [*split_sql(SCHEMA_SQL), *split_sql(rls_sql()), *split_sql(GUARDS_SQL), *split_sql(GRANTS_SQL)]


def template_seed_rows() -> list[dict[str, object]]:
    data = load_templates_file()
    return [
        {
            "key": t["key"],
            "language": t["language"],
            "body": t["body"],
            "reviewed_by_native_speaker": bool(t.get("reviewed_by_native_speaker", False)),
        }
        for t in data["templates"]
    ]


def upgrade() -> None:
    for statement in upgrade_statements():
        op.execute(statement)

    message_templates = sa.table(
        "message_templates",
        sa.column("key", sa.Text),
        sa.column("language", sa.Text),
        sa.column("body", sa.Text),
        sa.column("reviewed_by_native_speaker", sa.Boolean),
    )
    op.bulk_insert(message_templates, template_seed_rows())


def downgrade() -> None:
    for statement in split_sql(DOWNGRADE_SQL):
        op.execute(statement)
