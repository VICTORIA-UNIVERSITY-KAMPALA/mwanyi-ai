"""Engine, session and tenant context.

Tenant isolation is Postgres row-level security keyed on the `app.org_id`
setting. The setting is transaction-local (the SET LOCAL behaviour), so it is
re-applied at the start of every transaction a session opens: a commit in the
middle of a request cannot drop the tenant context.

The API must connect as a role that is neither superuser nor BYPASSRLS, or the
policies do nothing. See migrations/versions/0001_schema_v2.py.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from functools import lru_cache
from typing import Any

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings

log = logging.getLogger(__name__)

_GUCS_KEY = "tenant_gucs"
# Settings the RLS policies read. Nothing else may be set through this module.
ALLOWED_GUCS = (
    "app.org_id",
    "app.auth_phone",
    "app.share_token_hash",
    "app.job_worker",
    "app.sms_provider_id",
)


class TenantSession(Session):
    """A Session that applies its tenant settings to each transaction it begins."""


@event.listens_for(TenantSession, "after_begin")
def _apply_tenant_settings(session: Session, transaction: Any, connection: Any) -> None:
    for name, value in session.info.get(_GUCS_KEY, {}).items():
        # set_config(name, value, is_local => true) is SET LOCAL with bind parameters.
        connection.execute(text("SELECT set_config(:name, :value, true)"), {"name": name, "value": value})


def _set_guc(session: Session, name: str, value: str) -> None:
    if name not in ALLOWED_GUCS:
        raise ValueError(f"{name} is not a tenant setting")
    session.info.setdefault(_GUCS_KEY, {})[name] = value
    if session.in_transaction():
        session.execute(text("SELECT set_config(:name, :value, true)"), {"name": name, "value": value})


def set_tenant(session: Session, org_id: uuid.UUID | str) -> None:
    """Scope this session to one organization, for this and every later transaction."""
    _set_guc(session, "app.org_id", str(uuid.UUID(str(org_id))))


def set_auth_phone(session: Session, phone_e164: str) -> None:
    """Let the login flow read the one `users` row with this phone, before any tenant is known."""
    _set_guc(session, "app.auth_phone", phone_e164)


def set_share_token_hash(session: Session, token_hash: str) -> None:
    """Let the public share endpoint read the one evidence pack with this token hash."""
    _set_guc(session, "app.share_token_hash", token_hash)


def set_job_worker(session: Session) -> None:
    """Let the background worker claim due rows from background_jobs across organizations."""
    _set_guc(session, "app.job_worker", "1")


def set_sms_provider_id(session: Session, provider_message_id: str) -> None:
    """Let the delivery webhook update the single sms_messages row matching this provider id."""
    _set_guc(session, "app.sms_provider_id", provider_message_id)


@lru_cache
def get_engine() -> Engine:
    settings = get_settings()
    return create_engine(
        settings.require("database_url") and settings.sqlalchemy_url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        pool_recycle=300,
    )


def dispose_engine() -> None:
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
    _session_factory.cache_clear()


def verify_rls_enforced(*, strict: bool = False) -> tuple[str, bool, bool]:
    """Check whether the connected DB role is subject to Postgres RLS.

    Returns (rolname, rolsuper, rolbypassrls). Raises RuntimeError in strict
    mode when the role bypasses RLS (superuser or BYPASSRLS).
    """
    with get_engine().connect() as conn:
        row = conn.execute(
            text("SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")
        ).one()
    role, is_super, bypass_rls = str(row[0]), bool(row[1]), bool(row[2])
    if is_super or bypass_rls:
        msg = (
            f"Database role '{role}' bypasses Row-Level Security "
            f"(rolsuper={is_super}, rolbypassrls={bypass_rls}). Connect as mwanyi_app."
        )
        if strict:
            raise RuntimeError(msg)
        log.warning(msg)
    return role, is_super, bypass_rls


@lru_cache
def _session_factory() -> sessionmaker[TenantSession]:
    return sessionmaker(bind=get_engine(), class_=TenantSession, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """FastAPI dependency. No tenant is set here: an unauthenticated session sees
    no tenant rows. `app.security.get_current_user` sets the tenant from the
    session token. Routes commit explicitly; anything uncommitted is rolled back."""
    session = _session_factory()()
    try:
        yield session
    finally:
        session.rollback()
        session.close()


@contextmanager
def session_scope(org_id: uuid.UUID | str) -> Iterator[Session]:
    """A tenant-scoped session for background work. Commits on success."""
    session = _session_factory()()
    set_tenant(session, org_id)
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


@contextmanager
def system_session_scope(*, job_worker: bool = False) -> Iterator[Session]:
    """Non-tenant session for infrastructure tables (`kv_store`, `background_jobs` claim)."""
    session = _session_factory()()
    if job_worker:
        set_job_worker(session)
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
