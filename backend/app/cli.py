"""Operational CLI for pilot setup, cron draining and RLS checks.

Usage:
    python -m app.cli bootstrap-org --name "Victoria Coffee" --org-type exporter \
        --admin-name "Eden Gilbert" --admin-phone +256700000001
    python -m app.cli drain-jobs --limit 50
    python -m app.cli check-rls
"""

from __future__ import annotations

import argparse
import re
import sys
import uuid

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app import jobs, models
from app.config import get_settings
from app.db import set_tenant, verify_rls_enforced
from app.services import audit

_PHONE_RE = re.compile(r"^\+[1-9]\d{7,14}$")
_COUNTRY_RE = re.compile(r"^[A-Z]{2}$")
_ORG_TYPES = ("exporter", "cooperative", "mill")
_PLANS = ("pilot", "coop", "exporter", "enterprise")


def _cmd_bootstrap_org(args: argparse.Namespace) -> int:
    phone = args.admin_phone.strip()
    if not _PHONE_RE.match(phone):
        print(f"error: --admin-phone must be E.164 (e.g. +256700000001), got {phone!r}", file=sys.stderr)
        return 2
    country = args.country.strip().upper()
    if not _COUNTRY_RE.match(country):
        print(f"error: --country must be a 2-letter ISO code (e.g. UG), got {country!r}", file=sys.stderr)
        return 2
    name = args.name.strip()
    admin_name = args.admin_name.strip()
    if not name or not admin_name:
        print("error: --name and --admin-name must be non-empty", file=sys.stderr)
        return 2

    settings = get_settings()
    url = settings.sqlalchemy_migration_url
    if not url:
        print("error: set MIGRATION_DATABASE_URL or DATABASE_URL before bootstrapping", file=sys.stderr)
        return 2

    org_id = uuid.uuid4()
    admin_id = uuid.uuid4()
    engine = create_engine(url, pool_pre_ping=True)
    try:
        with Session(engine) as db:
            # Set app.org_id up front so FORCE ROW LEVEL SECURITY allows the owner role to insert.
            db.execute(text("SELECT set_config('app.org_id', :oid, true)"), {"oid": str(org_id)})
            set_tenant(db, org_id)
            org = models.Organization(
                id=org_id,
                name=name,
                org_type=args.org_type,
                country_code=country,
                maaif_license_no=(args.maaif_license.strip() if args.maaif_license else None),
                plan=args.plan,
            )
            admin = models.User(
                id=admin_id,
                org_id=org_id,
                phone_e164=phone,
                full_name=admin_name,
                role="org_admin",
                preferred_lang=args.admin_lang,
                is_active=True,
            )
            db.add(org)
            db.flush()
            db.add(admin)
            db.flush()
            audit.record(
                db,
                org_id=org_id,
                actor_user_id=admin_id,
                action="org_bootstrapped",
                entity="organization",
                entity_id=org_id,
                detail={"org_type": args.org_type, "plan": args.plan, "country_code": country},
            )
            db.commit()
    finally:
        engine.dispose()

    print(f"org_id={org_id}")
    print(f"admin_user_id={admin_id}")
    print(f"admin_phone={phone}")
    print(f"hint: set PLATFORM_ORG_ID={org_id} if this organization publishes the national price board")
    return 0


def _cmd_drain_jobs(args: argparse.Namespace) -> int:
    limit = max(1, min(int(args.limit), 500))
    processed, succeeded, failed = jobs.drain_jobs(limit=limit)
    print(f"processed={processed} succeeded={succeeded} failed={failed}")
    return 0


def _cmd_check_rls(_args: argparse.Namespace) -> int:
    role, is_super, bypass_rls = verify_rls_enforced(strict=True)
    print(f"ok role={role} rolsuper={is_super} rolbypassrls={bypass_rls}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="Mwanyi Ai operational CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    boot = sub.add_parser("bootstrap-org", help="Create an organization and its first org_admin user.")
    boot.add_argument("--name", required=True, help="Organization legal/display name")
    boot.add_argument("--org-type", required=True, choices=_ORG_TYPES)
    boot.add_argument("--admin-name", required=True, help="Initial org_admin full name")
    boot.add_argument("--admin-phone", required=True, help="Initial org_admin E.164 phone (+256...)")
    boot.add_argument("--admin-lang", default="en", choices=("en", "lg"))
    boot.add_argument("--country", default="UG", help="2-letter ISO country code (default: UG)")
    boot.add_argument("--plan", default="pilot", choices=_PLANS)
    boot.add_argument("--maaif-license", default=None, help="Optional MAAIF license number")
    boot.set_defaults(func=_cmd_bootstrap_org)

    drain = sub.add_parser("drain-jobs", help="Drain due jobs from background_jobs once.")
    drain.add_argument("--limit", type=int, default=50, help="Maximum jobs to run in this batch (1..500)")
    drain.set_defaults(func=_cmd_drain_jobs)

    rls = sub.add_parser("check-rls", help="Fail unless DATABASE_URL connects as a non-bypass RLS role.")
    rls.set_defaults(func=_cmd_check_rls)
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
