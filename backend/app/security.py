"""OTP, device sessions, roles and national-ID encryption (S1, T5).

OTP: 6 digits, stored hashed (domain-separated HMAC-SHA256), 5-minute expiry,
5 attempts, limits per phone and per IP (request + verify).

Store selection (`OTP_STORE=auto`):
- RedisStore when REDIS_URL is set (atomic Lua scripts)
- PostgresStore when DATABASE_URL is set (UNLOGGED kv_store table — no Redis needed)
- InMemoryStore fallback for local unit tests without a database
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
import threading
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Annotated, Any, Protocol

import jwt
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db, set_tenant, system_session_scope

log = logging.getLogger(__name__)

ROLES = ("org_admin", "exporter_manager", "mill_manager", "buying_agent", "agronomist")
JWT_ALGORITHM = "HS256"

# --- Key-value store --------------------------------------------------------


class KeyValueStore(Protocol):
    def get(self, key: str) -> str | None: ...

    def set(self, key: str, value: str, ttl_seconds: int) -> None: ...

    def delete(self, key: str) -> None: ...

    def incr(self, key: str, ttl_seconds: int) -> int:
        """Add one to a counter and return it. The TTL starts with the first increment."""
        ...


class InMemoryStore:
    """Development/test fallback. One process only: do not use behind several workers."""

    def __init__(self, clock: Callable[[], float] = time.monotonic, max_keys: int = 10_000) -> None:
        self._clock = clock
        self._max_keys = max_keys
        self._data: dict[str, tuple[str, float]] = {}
        self._lock = threading.Lock()

    def _sweep_locked(self) -> None:
        now = self._clock()
        expired = [k for k, (_, exp) in self._data.items() if exp <= now]
        for k in expired:
            del self._data[k]
        if len(self._data) >= self._max_keys:
            # Drop the earliest-expiring quarter to bound memory under spray attacks.
            oldest = sorted(self._data.items(), key=lambda kv: kv[1][1])[: max(1, self._max_keys // 4)]
            for k, _ in oldest:
                self._data.pop(k, None)

    def _live(self, key: str) -> str | None:
        item = self._data.get(key)
        if item is None:
            return None
        if item[1] <= self._clock():
            del self._data[key]
            return None
        return item[0]

    def get(self, key: str) -> str | None:
        with self._lock:
            return self._live(key)

    def set(self, key: str, value: str, ttl_seconds: int) -> None:
        with self._lock:
            if key not in self._data and len(self._data) >= self._max_keys:
                self._sweep_locked()
            self._data[key] = (value, self._clock() + ttl_seconds)

    def delete(self, key: str) -> None:
        with self._lock:
            self._data.pop(key, None)

    def incr(self, key: str, ttl_seconds: int) -> int:
        with self._lock:
            current = self._live(key)
            if current is None:
                if len(self._data) >= self._max_keys:
                    self._sweep_locked()
                self._data[key] = ("1", self._clock() + ttl_seconds)
                return 1
            value = int(current) + 1
            self._data[key] = (str(value), self._data[key][1])
            return value

    def consume_if_match(self, key: str, expected: str) -> bool:
        """Atomically delete `key` iff its live value matches `expected`."""
        with self._lock:
            current = self._live(key)
            if current is None or not hmac.compare_digest(current, expected):
                return False
            del self._data[key]
            return True


_REDIS_INCR_LUA = """
local current = redis.call('INCR', KEYS[1])
if current == 1 or redis.call('TTL', KEYS[1]) == -1 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return current
"""

_REDIS_CONSUME_LUA = """
local current = redis.call('GET', KEYS[1])
if current and current == ARGV[1] then
    redis.call('DEL', KEYS[1])
    return 1
end
return 0
"""


class RedisStore:
    def __init__(self, url: str) -> None:
        import redis

        self._redis = redis.Redis.from_url(url, decode_responses=True)
        self._incr_script = self._redis.register_script(_REDIS_INCR_LUA)
        self._consume_script = self._redis.register_script(_REDIS_CONSUME_LUA)

    def get(self, key: str) -> str | None:
        return self._redis.get(key)  # type: ignore[return-value]

    def set(self, key: str, value: str, ttl_seconds: int) -> None:
        self._redis.set(key, value, ex=ttl_seconds)

    def delete(self, key: str) -> None:
        self._redis.delete(key)

    def incr(self, key: str, ttl_seconds: int) -> int:
        return int(self._incr_script(keys=[key], args=[ttl_seconds]))

    def consume_if_match(self, key: str, expected: str) -> bool:
        return bool(int(self._consume_script(keys=[key], args=[expected])))


class PostgresStore:
    """Atomic key-value store backed by PostgreSQL UNLOGGED `kv_store` (migration 0002).

    Eliminates mandatory Redis hosting while remaining safe across multiple API replicas.
    """

    def get(self, key: str) -> str | None:
        with system_session_scope() as db:
            row = db.execute(
                text("SELECT value FROM kv_store WHERE key = :k AND expires_at > NOW()"),
                {"k": key},
            ).first()
            return str(row[0]) if row else None

    def set(self, key: str, value: str, ttl_seconds: int) -> None:
        with system_session_scope() as db:
            db.execute(
                text(
                    "INSERT INTO kv_store (key, value, expires_at) "
                    "VALUES (:k, :v, NOW() + make_interval(secs => :ttl)) "
                    "ON CONFLICT (key) DO UPDATE "
                    "SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at"
                ),
                {"k": key, "v": value, "ttl": int(ttl_seconds)},
            )

    def delete(self, key: str) -> None:
        with system_session_scope() as db:
            db.execute(text("DELETE FROM kv_store WHERE key = :k"), {"k": key})

    def incr(self, key: str, ttl_seconds: int) -> int:
        with system_session_scope() as db:
            value = db.scalar(
                text(
                    "INSERT INTO kv_store (key, value, expires_at) "
                    "VALUES (:k, '1', NOW() + make_interval(secs => :ttl)) "
                    "ON CONFLICT (key) DO UPDATE SET "
                    "value = CASE WHEN kv_store.expires_at <= NOW() THEN '1' "
                    "             ELSE (kv_store.value::bigint + 1)::text END, "
                    "expires_at = CASE WHEN kv_store.expires_at <= NOW() "
                    "                  THEN NOW() + make_interval(secs => :ttl) "
                    "                  ELSE kv_store.expires_at END "
                    "RETURNING value::bigint"
                ),
                {"k": key, "ttl": int(ttl_seconds)},
            )
            return int(value or 1)

    def consume_if_match(self, key: str, expected: str) -> bool:
        with system_session_scope() as db:
            row = db.execute(
                text(
                    "DELETE FROM kv_store "
                    "WHERE key = :k AND value = :v AND expires_at > NOW() "
                    "RETURNING 1"
                ),
                {"k": key, "v": expected},
            ).first()
            return row is not None

    def prune_expired(self) -> int:
        with system_session_scope() as db:
            res = db.execute(text("DELETE FROM kv_store WHERE expires_at <= NOW()"))
            return int(res.rowcount or 0)


# --- OTP --------------------------------------------------------------------


class OtpError(Exception):
    """`reason` is one of: rate_limited_phone, rate_limited_ip, expired, locked, invalid."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


class OtpService:
    def __init__(
        self,
        store: KeyValueStore,
        secret: str,
        *,
        ttl_seconds: int = 300,
        max_attempts: int = 5,
        phone_limit: int = 3,
        phone_window_seconds: int = 900,
        ip_limit: int = 20,
        ip_window_seconds: int = 3600,
        verify_ip_limit: int = 30,
        verify_ip_window_seconds: int = 900,
        code_factory: Callable[[], str] | None = None,
    ) -> None:
        if not secret:
            raise RuntimeError("OTP hashing needs a secret (JWT_SECRET)")
        self._store = store
        # Domain-separated subkey so OTP hashes never share raw key material with JWTs.
        self._secret = hashlib.sha256(b"mwanyi:otp:" + secret.encode()).digest()
        self.ttl_seconds = ttl_seconds
        self.max_attempts = max_attempts
        self.phone_limit = phone_limit
        self.phone_window_seconds = phone_window_seconds
        self.ip_limit = ip_limit
        self.ip_window_seconds = ip_window_seconds
        self.verify_ip_limit = verify_ip_limit
        self.verify_ip_window_seconds = verify_ip_window_seconds
        self._code_factory = code_factory or (lambda: f"{secrets.randbelow(1_000_000):06d}")

    def _hash(self, phone: str, code: str) -> str:
        return hmac.new(self._secret, f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()

    def check_rate(self, phone: str, ip: str) -> None:
        """Count one OTP request against the phone and the IP. Raises when over a limit."""
        if self._store.incr(f"otp:rate:ip:{ip}", self.ip_window_seconds) > self.ip_limit:
            raise OtpError("rate_limited_ip")
        if self._store.incr(f"otp:rate:phone:{phone}", self.phone_window_seconds) > self.phone_limit:
            raise OtpError("rate_limited_phone")

    def check_verify_rate(self, ip: str) -> None:
        """Limit OTP verification attempts per IP to prevent brute-force & enumeration."""
        if self._store.incr(f"otp:verify:ip:{ip}", self.verify_ip_window_seconds) > self.verify_ip_limit:
            raise OtpError("rate_limited_ip")

    def issue(self, phone: str) -> str:
        """Create a challenge and return the code for sending. Only its hash is stored.
        A new code replaces any earlier one for the phone."""
        code = self._code_factory()
        self._store.set(f"otp:code:{phone}", self._hash(phone, code), self.ttl_seconds)
        self._store.delete(f"otp:attempts:{phone}")
        return code

    def request(self, phone: str, ip: str) -> str:
        self.check_rate(phone, ip)
        return self.issue(phone)

    def verify(self, phone: str, code: str) -> bool:
        """True on success (atomically spent). Raises OtpError otherwise."""
        code_key = f"otp:code:{phone}"
        stored = self._store.get(code_key)
        if stored is None:
            raise OtpError("expired")
        attempts = self._store.incr(f"otp:attempts:{phone}", self.ttl_seconds)
        if attempts > self.max_attempts:
            self._store.delete(code_key)
            raise OtpError("locked")
        expected = self._hash(phone, str(code))
        consume = getattr(self._store, "consume_if_match", None)
        if callable(consume):
            if not consume(code_key, expected):
                if self._store.get(code_key) is None:
                    raise OtpError("expired")
                raise OtpError("invalid")
        else:
            if not hmac.compare_digest(stored, expected):
                raise OtpError("invalid")
            self._store.delete(code_key)
        self._store.delete(f"otp:attempts:{phone}")
        return True


def _select_kv_store() -> KeyValueStore:
    settings = get_settings()
    mode = settings.otp_store.strip().lower()
    if mode == "redis" or (mode == "auto" and settings.redis_url):
        if not settings.redis_url:
            raise RuntimeError("OTP_STORE=redis needs REDIS_URL")
        return RedisStore(settings.redis_url)
    if mode == "postgres" or (mode == "auto" and settings.database_url):
        if not settings.database_url:
            raise RuntimeError("OTP_STORE=postgres needs DATABASE_URL")
        return PostgresStore()
    if settings.is_production:
        raise RuntimeError("InMemoryStore cannot be used in production. Set DATABASE_URL or REDIS_URL.")
    log.warning("Using single-process InMemoryStore for OTPs (development/tests only).")
    return InMemoryStore()


@lru_cache
def get_otp_service() -> OtpService:
    settings = get_settings()
    return OtpService(
        _select_kv_store(),
        settings.require("jwt_secret"),
        phone_limit=settings.otp_phone_limit,
        ip_limit=settings.otp_ip_limit,
        verify_ip_limit=settings.otp_verify_ip_limit,
    )


# --- Device session tokens --------------------------------------------------


def create_session_token(
    user_id: uuid.UUID | str,
    org_id: uuid.UUID | str,
    role: str,
    secret: str,
    *,
    days: int = 30,
    now: datetime | None = None,
) -> str:
    issued = now or datetime.now(UTC)
    claims = {
        "sub": str(user_id),
        "org": str(org_id),
        "role": role,
        "iat": int(issued.timestamp()),
        "exp": int((issued + timedelta(days=days)).timestamp()),
        "jti": secrets.token_hex(8),
    }
    return jwt.encode(claims, secret, algorithm=JWT_ALGORITHM)


def decode_session_token(token: str, secret: str) -> dict[str, Any]:
    """Raises jwt.InvalidTokenError when the token is bad or expired."""
    return jwt.decode(token, secret, algorithms=[JWT_ALGORITHM], options={"require": ["sub", "org", "exp"]})


# --- National ID encryption -------------------------------------------------


def encrypt_national_id(plain: str, key: str) -> str:
    return Fernet(key.encode()).encrypt(plain.strip().encode()).decode()


def decrypt_national_id(token: str, key: str) -> str:
    try:
        return Fernet(key.encode()).decrypt(token.encode()).decode()
    except InvalidToken as exc:
        raise ValueError("National ID cannot be decrypted with this key") from exc


def hash_token(token: str) -> str:
    """SHA-256 of an opaque random token (share links). The token itself is never stored."""
    return hashlib.sha256(token.encode()).hexdigest()


# --- Current user and roles -------------------------------------------------


@dataclass(frozen=True)
class CurrentUser:
    id: uuid.UUID
    org_id: uuid.UUID
    role: str
    full_name: str = ""
    phone_e164: str = ""
    preferred_lang: str = "en"


_bearer = HTTPBearer(auto_error=False)
_UNAUTHENTICATED = HTTPException(
    status.HTTP_401_UNAUTHORIZED, "Sign in again.", headers={"WWW-Authenticate": "Bearer"}
)


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    db: Annotated[Session, Depends(get_db)],
) -> CurrentUser:
    """Resolve the session token to an active user and scope the DB session to their org."""
    from app.models import User

    if credentials is None:
        raise _UNAUTHENTICATED
    try:
        claims = decode_session_token(credentials.credentials, get_settings().require("jwt_secret"))
        user_id, org_id = uuid.UUID(claims["sub"]), uuid.UUID(claims["org"])
    except (jwt.InvalidTokenError, ValueError, KeyError) as exc:
        raise _UNAUTHENTICATED from exc

    set_tenant(db, org_id)
    user = db.get(User, user_id)
    # Role, active flag and revocation timestamp come from the database, not the token:
    # a deactivated user, changed role, or logged-out device takes effect immediately.
    if user is None or not user.is_active or user.org_id != org_id:
        raise _UNAUTHENTICATED
    valid_after = getattr(user, "tokens_valid_after", None)
    if valid_after is not None:
        iat = claims.get("iat")
        if iat is None:
            raise _UNAUTHENTICATED
        issued_at = datetime.fromtimestamp(int(iat), tz=UTC)
        cutoff = valid_after if valid_after.tzinfo is not None else valid_after.replace(tzinfo=UTC)
        if issued_at < cutoff:
            raise _UNAUTHENTICATED
    return CurrentUser(
        id=user.id,
        org_id=user.org_id,
        role=user.role,
        full_name=user.full_name,
        phone_e164=user.phone_e164,
        preferred_lang=user.preferred_lang,
    )


def require_roles(*roles: str) -> Callable[..., CurrentUser]:
    """Dependency factory: the signed-in user must hold one of `roles`."""
    unknown = set(roles) - set(ROLES)
    if unknown or not roles:
        raise ValueError(f"Unknown roles: {sorted(unknown)}")

    def checker(user: Annotated[CurrentUser, Depends(get_current_user)]) -> CurrentUser:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Your role cannot do this.")
        return user

    return checker


def tenant_db(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> Session:
    """The request's DB session, guaranteed to be scoped to the signed-in user's org."""
    return db


AnyStaff = Annotated[CurrentUser, Depends(get_current_user)]
TenantDb = Annotated[Session, Depends(tenant_db)]
