"""Row-level security against a real database.

Skipped unless TEST_DATABASE_URL points at a PostGIS database that already has
`alembic upgrade head` applied and is reached as a superuser (CI does this).
Everything runs in one transaction that is rolled back.

NOT RUN LOCALLY when this was written: there was no Postgres on the machine.
"""

from __future__ import annotations

import os
import uuid

import pytest

pytestmark = pytest.mark.db
ROLE = "mwanyi_rls_test"


@pytest.fixture
def conn():
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL is not set")
    import psycopg

    connection = psycopg.connect(url.replace("postgresql+psycopg://", "postgresql://"))
    try:
        yield connection
    finally:
        connection.rollback()
        connection.close()


def set_org(cur, org_id) -> None:
    cur.execute("SELECT set_config('app.org_id', %s, true)", (str(org_id),))


def count(cur, table: str) -> int:
    cur.execute(f"SELECT count(*) FROM {table}")  # noqa: S608 - fixed table names from this file
    return cur.fetchone()[0]


def test_tenant_isolation(conn):
    import psycopg

    cur = conn.cursor()
    org_a, org_b = uuid.uuid4(), uuid.uuid4()
    farmer_a, farmer_b = uuid.uuid4(), uuid.uuid4()
    phone_b = f"+2567{uuid.uuid4().int % 10**8:08d}"

    # Arrange as the superuser, which bypasses RLS.
    cur.execute(f"CREATE ROLE {ROLE} NOLOGIN")
    cur.execute(f"GRANT USAGE ON SCHEMA public TO {ROLE}")
    cur.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {ROLE}")
    for org, name in ((org_a, "Org A"), (org_b, "Org B")):
        cur.execute("INSERT INTO organizations (id, name, org_type) VALUES (%s, %s, 'exporter')", (org, name))
    for farmer, org in ((farmer_a, org_a), (farmer_b, org_b)):
        cur.execute(
            "INSERT INTO farmers (id, org_id, full_name, recorded_offline_at) VALUES (%s, %s, 'F', now())",
            (farmer, org),
        )
    cur.execute(
        "INSERT INTO users (org_id, phone_e164, full_name, role) VALUES (%s, %s, 'U', 'org_admin')",
        (org_b, phone_b),
    )
    cur.execute("INSERT INTO audit_log (org_id, action, entity) VALUES (%s, 'test', 'farmer')", (org_a,))

    # Act as a plain role, like the API.
    cur.execute(f"SET LOCAL ROLE {ROLE}")

    # No tenant set: nothing is visible, and nothing errors.
    assert count(cur, "farmers") == 0
    assert count(cur, "organizations") == 0
    assert count(cur, "users") == 0

    # Tenant A sees only tenant A.
    set_org(cur, org_a)
    cur.execute("SELECT id FROM farmers")
    assert [row[0] for row in cur.fetchall()] == [farmer_a]
    cur.execute("SELECT name FROM organizations")
    assert [row[0] for row in cur.fetchall()] == ["Org A"]
    assert count(cur, "users") == 0

    # Tenant A cannot write into tenant B, or move a row there.
    with pytest.raises(psycopg.errors.InsufficientPrivilege), conn.transaction():
        cur.execute(
            "INSERT INTO farmers (id, org_id, full_name, recorded_offline_at) VALUES (%s, %s, 'X', now())",
            (uuid.uuid4(), org_b),
        )
    with pytest.raises(psycopg.errors.InsufficientPrivilege), conn.transaction():
        cur.execute("UPDATE farmers SET org_id = %s WHERE id = %s", (org_b, farmer_a))
    cur.execute("UPDATE farmers SET full_name = 'hacked' WHERE id = %s", (farmer_b,))
    assert cur.rowcount == 0
    cur.execute("DELETE FROM farmers WHERE id = %s", (farmer_b,))
    assert cur.rowcount == 0

    # The login lookup exposes exactly one user row, by phone.
    cur.execute("SELECT set_config('app.auth_phone', %s, true)", (phone_b,))
    cur.execute("SELECT phone_e164 FROM users")
    assert [row[0] for row in cur.fetchall()] == [phone_b]
    cur.execute("SELECT set_config('app.auth_phone', '', true)")
    assert count(cur, "users") == 0

    # Audit log: insert and read your own org. No update, no delete.
    cur.execute("INSERT INTO audit_log (org_id, action, entity) VALUES (%s, 'test2', 'farmer')", (org_a,))
    assert count(cur, "audit_log") == 2
    cur.execute("UPDATE audit_log SET action = 'changed'")
    assert cur.rowcount == 0
    cur.execute("DELETE FROM audit_log")
    assert cur.rowcount == 0
    with pytest.raises(psycopg.errors.InsufficientPrivilege), conn.transaction():
        cur.execute("INSERT INTO audit_log (org_id, action, entity) VALUES (%s, 'x', 'farmer')", (org_b,))

    # An empty setting (what a pooled connection has after SET LOCAL) matches nothing.
    cur.execute("SELECT set_config('app.org_id', '', true)")
    assert count(cur, "farmers") == 0

    # Public reference data stays readable.
    assert count(cur, "message_templates") >= 6
    count(cur, "price_board")

    # Background jobs: tenant isolation + cross-tenant worker claim policy (migration 0002).
    set_org(cur, org_a)
    cur.execute(
        "INSERT INTO background_jobs (org_id, job_type, entity_id) VALUES (%s, 'run_screening', %s)",
        (org_a, uuid.uuid4()),
    )
    assert count(cur, "background_jobs") == 1
    set_org(cur, org_b)
    assert count(cur, "background_jobs") == 0
    cur.execute("SELECT set_config('app.org_id', '', true)")
    assert count(cur, "background_jobs") == 0
    cur.execute("SELECT set_config('app.job_worker', '1', true)")
    assert count(cur, "background_jobs") == 1
    cur.execute("SELECT set_config('app.job_worker', '', true)")

    # Even the superuser cannot rewrite the audit log: the trigger stops it.
    cur.execute("RESET ROLE")
    with pytest.raises(psycopg.errors.RaiseException), conn.transaction():
        cur.execute("UPDATE audit_log SET action = 'changed' WHERE org_id = %s", (org_a,))
