from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from cryptography.fernet import Fernet
from fastapi import HTTPException

from app.security import (
    ROLES,
    CurrentUser,
    InMemoryStore,
    OtpError,
    OtpService,
    create_session_token,
    decode_session_token,
    decrypt_national_id,
    encrypt_national_id,
    hash_token,
    require_roles,
)

PHONE = "+256700000001"
OTHER = "+256700000002"
SECRET = "unit-test-secret-0123456789abcdef"


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def store(clock) -> InMemoryStore:
    return InMemoryStore(clock=clock)


@pytest.fixture
def otp(store) -> OtpService:
    return OtpService(store, SECRET)


def reason(call) -> str:
    with pytest.raises(OtpError) as info:
        call()
    return info.value.reason


def wrong(code: str) -> str:
    return f"{(int(code) + 1) % 1_000_000:06d}"


# --- in-memory store --------------------------------------------------------


def test_store_expires_values(store, clock):
    store.set("k", "v", 10)
    assert store.get("k") == "v"
    clock.advance(9.9)
    assert store.get("k") == "v"
    clock.advance(0.2)
    assert store.get("k") is None


def test_store_counter_window_starts_at_first_increment(store, clock):
    assert [store.incr("c", 60) for _ in range(3)] == [1, 2, 3]
    clock.advance(59)
    assert store.incr("c", 60) == 4  # a later increment does not extend the window
    clock.advance(2)
    assert store.incr("c", 60) == 1


def test_store_delete(store):
    store.set("k", "v", 10)
    store.delete("k")
    store.delete("missing")
    assert store.get("k") is None


# --- OTP lifecycle ----------------------------------------------------------


def test_code_is_six_digits(otp):
    codes = {OtpService(InMemoryStore(), SECRET).request(PHONE, f"ip{i}") for i in range(30)}
    assert all(len(c) == 6 and c.isdigit() for c in codes)
    assert len(codes) > 20


def test_code_is_stored_hashed(otp, store):
    code = otp.request(PHONE, "1.1.1.1")
    stored = store.get(f"otp:code:{PHONE}")
    assert stored is not None and len(stored) == 64
    assert code not in stored
    assert stored != hashlib.sha256(code.encode()).hexdigest()  # keyed, and bound to the phone
    assert all(code not in value for value, _ in store._data.values())


def test_right_code_verifies_once(otp):
    code = otp.request(PHONE, "1.1.1.1")
    assert otp.verify(PHONE, code) is True
    assert reason(lambda: otp.verify(PHONE, code)) == "expired"  # spent


def test_wrong_code_is_invalid_and_code_survives(otp):
    code = otp.request(PHONE, "1.1.1.1")
    assert reason(lambda: otp.verify(PHONE, wrong(code))) == "invalid"
    assert otp.verify(PHONE, code) is True


def test_code_is_bound_to_its_phone(otp):
    code = otp.request(PHONE, "1.1.1.1")
    assert reason(lambda: otp.verify(OTHER, code)) == "expired"
    other_code = otp.request(OTHER, "1.1.1.1")
    if other_code != code:
        assert reason(lambda: otp.verify(PHONE, other_code)) == "invalid"


def test_code_expires_after_five_minutes(otp, clock):
    code = otp.request(PHONE, "1.1.1.1")
    clock.advance(299)
    assert otp.verify(PHONE, code) is True
    code = otp.request(PHONE, "1.1.1.1")
    clock.advance(301)
    assert reason(lambda: otp.verify(PHONE, code)) == "expired"


def test_no_challenge_is_expired(otp):
    assert reason(lambda: otp.verify(PHONE, "123456")) == "expired"


def test_fifth_attempt_may_still_succeed(otp):
    code = otp.request(PHONE, "1.1.1.1")
    for _ in range(4):
        assert reason(lambda: otp.verify(PHONE, wrong(code))) == "invalid"
    assert otp.verify(PHONE, code) is True


def test_locked_after_five_wrong_attempts(otp):
    code = otp.request(PHONE, "1.1.1.1")
    for _ in range(5):
        assert reason(lambda: otp.verify(PHONE, wrong(code))) == "invalid"
    assert reason(lambda: otp.verify(PHONE, code)) == "locked"  # even the right code
    assert reason(lambda: otp.verify(PHONE, code)) == "expired"  # the challenge is gone


def test_new_code_replaces_the_old_and_resets_attempts(otp):
    first = otp.request(PHONE, "1.1.1.1")
    for _ in range(4):
        reason(lambda: otp.verify(PHONE, wrong(first)))
    second = otp.request(PHONE, "1.1.1.1")
    if second != first:
        assert reason(lambda: otp.verify(PHONE, first)) == "invalid"
    for _ in range(3):
        reason(lambda: otp.verify(PHONE, wrong(second)))
    assert otp.verify(PHONE, second) is True


def test_service_needs_a_secret(store):
    with pytest.raises(RuntimeError):
        OtpService(store, "")


# --- OTP rate limits --------------------------------------------------------


def test_rate_limit_per_phone(otp, clock):
    for i in range(3):
        otp.request(PHONE, f"10.0.0.{i}")
    assert reason(lambda: otp.request(PHONE, "10.0.0.9")) == "rate_limited_phone"
    otp.request(OTHER, "10.0.0.9")  # another phone is unaffected
    clock.advance(901)
    otp.request(PHONE, "10.0.0.9")


def test_rate_limited_request_issues_no_new_code(otp):
    codes = [otp.request(PHONE, f"10.0.0.{i}") for i in range(3)]
    reason(lambda: otp.request(PHONE, "10.0.0.9"))
    assert otp.verify(PHONE, codes[-1]) is True  # the last issued code still stands


def test_rate_limit_per_ip(store, clock):
    otp = OtpService(store, SECRET, ip_limit=4)
    for i in range(4):
        otp.request(f"+2567000001{i:02d}", "9.9.9.9")
    assert reason(lambda: otp.request("+256700000999", "9.9.9.9")) == "rate_limited_ip"
    otp.request("+256700000999", "8.8.8.8")  # another address is unaffected
    clock.advance(3601)
    otp.request("+256700000998", "9.9.9.9")


def test_default_limits_match_the_spec(otp):
    assert (otp.ttl_seconds, otp.max_attempts) == (300, 5)
    assert otp.phone_limit >= 1 and otp.ip_limit >= otp.phone_limit


# --- session tokens ---------------------------------------------------------


def test_session_token_round_trip_and_30_day_life():
    user_id, org_id = uuid.uuid4(), uuid.uuid4()
    now = datetime.now(UTC)
    claims = decode_session_token(
        create_session_token(user_id, org_id, "buying_agent", SECRET, now=now), SECRET
    )
    assert claims["sub"] == str(user_id) and claims["org"] == str(org_id) and claims["role"] == "buying_agent"
    assert claims["exp"] - claims["iat"] == 30 * 24 * 3600


def test_expired_token_is_refused():
    old = datetime.now(UTC) - timedelta(days=31)
    token = create_session_token(uuid.uuid4(), uuid.uuid4(), "org_admin", SECRET, now=old)
    with pytest.raises(jwt.ExpiredSignatureError):
        decode_session_token(token, SECRET)
    almost = datetime.now(UTC) - timedelta(days=29)
    assert decode_session_token(
        create_session_token(uuid.uuid4(), uuid.uuid4(), "org_admin", SECRET, now=almost), SECRET
    )


def test_token_with_wrong_secret_or_tampering_is_refused():
    token = create_session_token(uuid.uuid4(), uuid.uuid4(), "org_admin", SECRET)
    with pytest.raises(jwt.InvalidTokenError):
        decode_session_token(token, SECRET + "x")
    with pytest.raises(jwt.InvalidTokenError):
        decode_session_token(token[:-2] + "aa", SECRET)
    with pytest.raises(jwt.InvalidTokenError):
        decode_session_token("not.a.token", SECRET)


def test_unsigned_and_incomplete_tokens_are_refused():
    claims = {"sub": "x", "org": "y", "exp": 9999999999}
    with pytest.raises(jwt.InvalidTokenError):
        decode_session_token(jwt.encode(claims, None, algorithm="none"), SECRET)
    with pytest.raises(jwt.InvalidTokenError):
        decode_session_token(jwt.encode({"sub": "x", "exp": 9999999999}, SECRET, algorithm="HS256"), SECRET)
    with pytest.raises(jwt.InvalidTokenError):
        decode_session_token(jwt.encode({"sub": "x", "org": "y"}, SECRET, algorithm="HS256"), SECRET)


# --- national ID encryption -------------------------------------------------


def test_fernet_round_trip():
    key = Fernet.generate_key().decode()
    token = encrypt_national_id("CM90012345ABCD", key)
    assert "CM90012345ABCD" not in token
    assert decrypt_national_id(token, key) == "CM90012345ABCD"
    assert encrypt_national_id("CM90012345ABCD", key) != token  # fresh IV each time
    assert decrypt_national_id(encrypt_national_id("  CM9 \n", key), key) == "CM9"


def test_fernet_wrong_key_or_tampering_fails():
    key, other = Fernet.generate_key().decode(), Fernet.generate_key().decode()
    token = encrypt_national_id("CM90012345ABCD", key)
    with pytest.raises(ValueError):
        decrypt_national_id(token, other)
    with pytest.raises(ValueError):
        decrypt_national_id(token[:-4] + "AAAA", key)
    with pytest.raises(ValueError):
        encrypt_national_id("CM90012345ABCD", "not-a-fernet-key")


def test_share_token_hash():
    assert hash_token("abc") == hashlib.sha256(b"abc").hexdigest()
    assert hash_token("abc") != hash_token("abd")


# --- roles ------------------------------------------------------------------


def user(role: str) -> CurrentUser:
    return CurrentUser(id=uuid.uuid4(), org_id=uuid.uuid4(), role=role)


def test_role_dependency_allows_listed_roles():
    check = require_roles("org_admin", "exporter_manager")
    admin = user("org_admin")
    assert check(admin) is admin
    assert check(user("exporter_manager")).role == "exporter_manager"


@pytest.mark.parametrize("role", ["mill_manager", "buying_agent", "agronomist", "farmer", ""])
def test_role_dependency_refuses_other_roles(role):
    with pytest.raises(HTTPException) as info:
        require_roles("org_admin", "exporter_manager")(user(role))
    assert info.value.status_code == 403


def test_role_dependency_rejects_typos_at_import_time():
    with pytest.raises(ValueError):
        require_roles("org_admn")
    with pytest.raises(ValueError):
        require_roles()


def test_roles_match_the_schema():
    assert ROLES == ("org_admin", "exporter_manager", "mill_manager", "buying_agent", "agronomist")


def test_in_memory_store_bounds_capacity_and_consumes_atomically(clock):
    small = InMemoryStore(clock=clock, max_keys=4)
    for i in range(6):
        small.set(f"k{i}", str(i), 60 + i)
    assert len(small._data) <= 4
    small.set("tok", "expected", 60)
    assert small.consume_if_match("tok", "wrong") is False
    assert small.get("tok") == "expected"
    assert small.consume_if_match("tok", "expected") is True
    assert small.consume_if_match("tok", "expected") is False


def test_verify_ip_rate_limit(store, clock):
    service = OtpService(store, SECRET, verify_ip_limit=2)
    service.check_verify_rate("1.2.3.4")
    service.check_verify_rate("1.2.3.4")
    assert reason(lambda: service.check_verify_rate("1.2.3.4")) == "rate_limited_ip"
    clock.advance(901)
    service.check_verify_rate("1.2.3.4")
