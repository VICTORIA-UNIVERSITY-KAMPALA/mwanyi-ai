"""Append-only audit log (S1): creates, edits, exports and shares."""

from __future__ import annotations

import json
import uuid
from collections.abc import Mapping
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

# Values under these keys never go into the log, at any depth.
SENSITIVE_KEYS = frozenset(
    {
        "national_id",
        "national_id_enc",
        "otp",
        "code",
        "token",
        "access_token",
        "share_token",
        "share_token_hash",
        "password",
        "secret",
        "secret_key",
        "jwt_secret",
        "api_key",
        "authorization",
        "phone_e164",
    }
)
_REDACTED = "[redacted]"


def scrub_detail(detail: Any) -> Any:
    if isinstance(detail, Mapping):
        return {
            str(k): (_REDACTED if str(k).lower() in SENSITIVE_KEYS else scrub_detail(v))
            for k, v in detail.items()
        }
    if isinstance(detail, (list, tuple, set, frozenset)):
        return [scrub_detail(v) for v in detail]
    return detail


def record(
    db: Session,
    *,
    org_id: uuid.UUID | None,
    actor_user_id: uuid.UUID | None,
    action: str,
    entity: str,
    entity_id: Any = None,
    detail: Mapping[str, Any] | None = None,
) -> None:
    """Append one audit row in the caller's transaction.

    Plain INSERT without RETURNING: the table's row-level security lets the API
    role insert and read its own org's rows, and nothing else.
    """
    db.execute(
        text(
            "INSERT INTO audit_log (org_id, actor_user_id, action, entity, entity_id, detail) "
            "VALUES (:org_id, :actor, :action, :entity, :entity_id, CAST(:detail AS JSONB))"
        ),
        {
            "org_id": org_id,
            "actor": actor_user_id,
            "action": action,
            "entity": entity,
            "entity_id": None if entity_id is None else str(entity_id),
            "detail": None if detail is None else json.dumps(scrub_detail(detail), default=str),
        },
    )
