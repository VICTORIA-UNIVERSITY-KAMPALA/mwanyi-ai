"""Static checks on the migration (it cannot run without PostGIS) and the CSV parser."""

from __future__ import annotations

import importlib.util
import re
from pathlib import Path

import pytest

from app.models import Base
from app.services.csv_import import parse_farmer_csv
from app.sqlsplit import split_sql

API_ROOT = Path(__file__).resolve().parents[1]


def load_migration():
    path = API_ROOT / "migrations" / "versions" / "0001_schema_v2.py"
    spec = importlib.util.spec_from_file_location("migration_0001", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


MIGRATION = load_migration()
STATEMENTS = MIGRATION.upgrade_statements()
ALL_SQL = "\n".join(STATEMENTS)

# --- splitter ---------------------------------------------------------------


def test_split_handles_comments_strings_and_dollar_quotes():
    script = """
    -- a comment; with a semicolon
    CREATE TABLE a (x TEXT DEFAULT 'semi;colon', y TEXT DEFAULT 'it''s');  -- trailing; comment
    CREATE FUNCTION f() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        RAISE EXCEPTION 'no; way';
    END;
    $$;
    CREATE TABLE "odd;name" (x INT)
    """
    parts = split_sql(script)
    assert len(parts) == 3
    assert parts[0].startswith("CREATE TABLE a") and "'semi;colon'" in parts[0] and "'it''s'" in parts[0]
    assert parts[1].endswith("$$") and "END;" in parts[1]
    assert parts[2] == 'CREATE TABLE "odd;name" (x INT)'
    assert "comment" not in "".join(parts)
    assert split_sql("  ;; \n -- nothing\n") == []
    with pytest.raises(ValueError):
        split_sql("DO $$ BEGIN")


# --- schema -----------------------------------------------------------------

EXPECTED_TABLES = {
    "organizations", "users", "farmers", "farm_plots", "intake_receipts", "coffee_lots", "lot_lineage",
    "planting_ai_sessions", "collection_centers", "sell_ready_pings", "price_board", "consent_records",
    "plot_deforestation_checks", "eudr_evidence_packs", "message_templates", "sms_messages", "audit_log",
}  # fmt: skip


def created_tables() -> dict[str, str]:
    return {m.group(1): s for s in STATEMENTS if (m := re.match(r"CREATE TABLE (\w+)", s))}


def test_migration_creates_the_17_tables():
    assert set(created_tables()) == EXPECTED_TABLES
    assert len(EXPECTED_TABLES) == 17


def test_models_cover_the_same_tables_and_columns():
    assert set(Base.metadata.tables) == EXPECTED_TABLES
    for name, ddl in created_tables().items():
        body = ddl[ddl.index("(") + 1 :]
        ddl_columns = set()
        for line in body.splitlines():
            first = line.strip().split(" ")[0] if line.strip() else ""
            if first and first.islower() and not first.startswith(")"):
                ddl_columns.add(first)
        assert ddl_columns == set(Base.metadata.tables[name].columns.keys()), name


def test_schema_sql_is_the_copy_from_the_docs():
    doc = API_ROOT.parents[0] / "docs" / "TECH_STACK.md"
    if not doc.is_file():
        pytest.skip("docs/TECH_STACK.md not present")
    text = doc.read_text(encoding="utf-8").replace("\r\n", "\n")
    block = text.split("```sql\n", 1)[1].split("```", 1)[0]
    # Compare statement by statement: comments and whitespace are not schema.
    doc_statements = split_sql(block)
    assert split_sql(MIGRATION.SCHEMA_SQL.replace("\r\n", "\n")) == doc_statements
    assert len(doc_statements) == 29


def test_statements_are_safe_to_send_without_parameters():
    assert len(STATEMENTS) > 80
    for statement in STATEMENTS:
        # Either of these would be read as a placeholder on the way to the server.
        assert "%" not in statement, statement[:80]
        assert not re.search(r"(?<!:):[A-Za-z_]", statement), statement[:80]
        assert statement.strip() and not statement.rstrip().endswith(";")
    for function in (s for s in STATEMENTS if s.startswith(("CREATE FUNCTION", "DO"))):
        assert function.count("$$") == 2


# --- row-level security -----------------------------------------------------


def tables_with_org_id() -> set[str]:
    return {name for name, ddl in created_tables().items() if re.search(r"^\s*org_id UUID", ddl, re.M)}


def test_every_table_with_org_id_has_forced_rls():
    with_org = tables_with_org_id()
    assert len(with_org) == 14
    for table in with_org | {"organizations"}:
        assert f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY" in STATEMENTS, table
        assert f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY" in STATEMENTS, table
    assert set(MIGRATION.RLS_TABLES) == with_org | {"organizations"}


def test_public_tables_are_outside_rls():
    for table in ("price_board", "message_templates"):
        assert f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY" not in STATEMENTS


def policies() -> dict[tuple[str, str], str]:
    return {
        (m.group(2), m.group(1)): s for s in STATEMENTS if (m := re.match(r"CREATE POLICY (\w+) ON (\w+)", s))
    }


def test_tenant_isolation_policy_on_every_tenant_table():
    found = policies()
    setting = "NULLIF(current_setting('app.org_id', true), '')::uuid"
    for table in tables_with_org_id() - {"audit_log"}:
        policy = found[(table, "tenant_isolation")]
        assert f"USING (org_id = {setting})" in policy, table
        assert f"WITH CHECK (org_id = {setting})" in policy, table
        assert " FOR " not in policy  # all commands
    assert f"USING (id = {setting})" in found[("organizations", "tenant_isolation")]


def test_every_rls_table_has_at_least_one_policy():
    with_policy = {table for table, _ in policies()}
    assert with_policy == set(MIGRATION.RLS_TABLES)  # RLS with no policy would lock a table completely


def test_audit_log_is_insert_and_select_only():
    found = policies()
    audit = {name: sql for (table, name), sql in found.items() if table == "audit_log"}
    assert set(audit) == {"audit_select", "audit_insert"}
    assert "FOR SELECT" in audit["audit_select"] and "FOR INSERT" in audit["audit_insert"]
    assert "BEFORE UPDATE OR DELETE ON audit_log" in ALL_SQL
    grant = next(s for s in STATEMENTS if s.startswith("DO"))
    assert "GRANT SELECT, INSERT ON audit_log TO mwanyi_app" in grant


def test_pre_tenant_lookups_are_read_only_and_narrow():
    found = policies()
    auth = found[("users", "auth_lookup")]
    assert "FOR SELECT" in auth and "app.auth_phone" in auth
    share = found[("eudr_evidence_packs", "share_lookup")]
    assert "FOR SELECT" in share and "share_token_hash IS NOT NULL" in share


def test_append_only_and_immutability_triggers_exist():
    for trigger, table in (
        ("audit_log_no_change", "audit_log"),
        ("evidence_pack_no_change", "eudr_evidence_packs"),
        ("intake_receipt_no_change", "intake_receipts"),
    ):
        assert f"CREATE TRIGGER {trigger} BEFORE UPDATE OR DELETE ON {table}" in ALL_SQL


def test_trigger_column_lists_name_real_columns():
    for function, table in (
        ("evidence_pack_immutable", "eudr_evidence_packs"),
        ("intake_receipt_append_only", "intake_receipts"),
    ):
        body = next(s for s in STATEMENTS if s.startswith(f"CREATE FUNCTION {function}"))
        new, old = set(re.findall(r"NEW\.(\w+)", body)), set(re.findall(r"OLD\.(\w+)", body))
        columns = set(Base.metadata.tables[table].columns.keys())
        assert new == old and new <= columns
    receipt_free = set(Base.metadata.tables["intake_receipts"].columns.keys()) - new
    assert receipt_free == {"ai_defect_pct", "ai_defects", "ai_confidence", "sample_photo_key"}


def test_template_seed_rows_come_from_the_data_file():
    rows = MIGRATION.template_seed_rows()
    keys = {(r["key"], r["language"]): r for r in rows}
    assert {("receipt", "en"), ("receipt", "lg"), ("otp", "en"), ("otp", "lg")} <= set(keys)
    assert keys[("receipt", "en")]["reviewed_by_native_speaker"] is True
    assert keys[("receipt", "lg")]["reviewed_by_native_speaker"] is False
    assert all(set(r) == {"key", "language", "body", "reviewed_by_native_speaker"} for r in rows)


def test_downgrade_drops_every_table():
    dropped = " ".join(split_sql(MIGRATION.DOWNGRADE_SQL))
    for table in EXPECTED_TABLES:
        assert re.search(rf"\b{table}\b", dropped), table


# --- models and queries compile for PostgreSQL ------------------------------


def test_models_map_and_compile_for_postgresql():
    from sqlalchemy import insert, select
    from sqlalchemy.dialects import postgresql
    from sqlalchemy.orm import configure_mappers

    configure_mappers()
    dialect = postgresql.dialect()
    for mapper in Base.registry.mappers:
        assert str(select(mapper.class_).compile(dialect=dialect)).startswith("SELECT")
        assert str(insert(mapper.class_).compile(dialect=dialect)).startswith("INSERT")


def test_receipt_list_query_compiles():
    from sqlalchemy import select
    from sqlalchemy.dialects import postgresql

    from app import models
    from app.routers.intake import _allocated

    query = select(models.IntakeReceipt, _allocated).where(_allocated < models.IntakeReceipt.net_weight_kg)
    sql = str(query.compile(dialect=postgresql.dialect()))
    assert "lot_lineage.source_receipt_id = intake_receipts.id" in sql
    assert sql.count("FROM lot_lineage") == 2 and "FROM intake_receipts" in sql


# --- CSV import -------------------------------------------------------------

HEADER = (
    "full_name,phone_e164,preferred_lang,maaif_registration_no,land_tenure,labour_declaration,"
    "consent_granted,consent_text_version,consent_method,consent_date,plot_name,latitude,longitude,"
    "area_hectares,coffee_variety\n"
)


def parse(*lines: str):
    return parse_farmer_csv(HEADER + "\n".join(lines) + "\n")


def test_csv_good_rows():
    result = parse(
        "Nambozo Grace,+256700000001,lg,MAAIF-1,customary,yes,yes,v1,paper,2026-11-01,Hill,1.05,34.2,1.5,arabica",
        "Wamala John,,,,,,YES,v1,,2026-11-02,,,,,",
    )
    assert result.errors == []
    first, second = result.rows
    assert (
        first.full_name == "Nambozo Grace" and first.land_tenure == "customary" and first.labour_declaration
    )
    assert first.plot["geometry"] == {"type": "Point", "coordinates": [34.2, 1.05]}
    assert first.plot["area_hectares"] == 1.5 and first.plot["coffee_variety"] == "arabica"
    assert first.consent_recorded_at.tzinfo is not None
    assert second.phone_e164 is None and second.plot is None
    assert second.preferred_lang == "lg" and second.consent_method == "paper"
    assert (first.line, second.line) == (2, 3)


@pytest.mark.parametrize(
    ("line", "message"),
    [
        ("A,,,,,,no,v1,paper,2026-11-01,,,,,", "no consent, no record"),
        ("A,,,,,,,v1,paper,2026-11-01,,,,,", "no consent, no record"),
        ("A,,,,,,yes,,paper,2026-11-01,,,,,", "consent_text_version"),
        ("A,,,,,,yes,v1,paper,soon,,,,,", "consent_date"),
        ("A,,,,,,yes,v1,phone_call,2026-11-01,,,,,", "consent_method"),
        (",,,,,,yes,v1,paper,2026-11-01,,,,,", "full_name"),
        ("A,0700000001,,,,,yes,v1,paper,2026-11-01,,,,,", "phone_e164"),
        ("A,,,,squatter,,yes,v1,paper,2026-11-01,,,,,", "land_tenure"),
        ("A,,,,,,yes,v1,paper,2026-11-01,,1.05,34.2,4.5,", "only below 4 ha"),
        ("A,,,,,,yes,v1,paper,2026-11-01,,-1.29,36.82,1,", "outside Uganda"),
        ("A,,,,,,yes,v1,paper,2026-11-01,,1.05,,1,", "must all be numbers"),
        ("A,,,,,,yes,v1,paper,2026-11-01,,1.05,34.2,1,tea", "coffee_variety"),
    ],
)
def test_csv_bad_rows_are_reported_with_their_line(line, message):
    result = parse("Good Row,,,,,,yes,v1,paper,2026-11-01,,,,,", line)
    assert len(result.rows) == 1
    assert len(result.errors) == 1 and result.errors[0]["line"] == 3
    assert message in result.errors[0]["error"]


def test_csv_missing_columns_and_blank_lines():
    result = parse_farmer_csv("full_name,phone_e164\nA,\n")
    assert result.rows == [] and "consent_granted" in result.errors[0]["error"]
    assert parse_farmer_csv("").errors[0]["line"] == 1
    assert len(parse("A,,,,,,yes,v1,paper,2026-11-01,,,,,", ",,,,,,,,,,,,,,").rows) == 1


def test_csv_tolerates_a_byte_order_mark_and_header_case():
    text = "﻿" + HEADER.upper() + "A,,,,,,yes,v1,paper,2026-11-01,,,,,\n"
    assert len(parse_farmer_csv(text).rows) == 1
