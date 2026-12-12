"""Google's sign-in proof (a Firebase ID token) is checked without calling Google."""

from __future__ import annotations

import base64
import json
from datetime import UTC, datetime, timedelta

import httpx
import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

from app.services.google_auth import (
    CERTS_URL,
    GoogleAuthError,
    load_public_certs,
    verify_google_id_token,
)

PROJECT = "mwanyi-test"
NOW = 1_700_000_000  # in the past: Google's tokens also carry the time they were issued


def _new_key():
    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_pem = private.public_key().public_bytes(
        encoding=serialization.Encoding.PEM, format=serialization.PublicFormat.SubjectPublicKeyInfo
    ).decode()
    return private, public_pem


def _claims(**overrides) -> dict:
    claims = {
        "iss": f"https://securetoken.google.com/{PROJECT}",
        "aud": PROJECT,
        "iat": NOW,
        "exp": NOW + 3600,
        "phone_number": "+256700000001",
        "firebase": {"sign_in_provider": "phone"},
    }
    claims.update(overrides)
    return claims


def _mint(key, kid: str, **overrides) -> str:
    return jwt.encode(_claims(**overrides), key, algorithm="RS256", headers={"kid": kid})


def _b64(data: dict) -> str:
    return base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b"=").decode()


@pytest.fixture(scope="module")
def signer():
    """One signing key and the certificate list Google would publish for it. Generating a key is slow."""
    key, public_pem = _new_key()
    return key, {"key-1": public_pem}


def check(token: str, certs: dict[str, str], now: float = NOW + 60) -> str:
    return verify_google_id_token(token, PROJECT, now=now, certs=certs)


def test_valid_phone_proof_returns_the_number(signer):
    key, certs = signer
    assert check(_mint(key, "key-1"), certs) == "+256700000001"


@pytest.mark.parametrize(
    "overrides",
    [
        {"aud": "another-project"},
        {"iss": "https://securetoken.google.com/another-project"},
        {"exp": NOW - 1},
        {"firebase": {"sign_in_provider": "anonymous"}},
        {"phone_number": "0700"},
    ],
)  # fmt: skip
def test_proof_that_does_not_prove_this_phone_is_refused(signer, overrides):
    key, certs = signer
    with pytest.raises(GoogleAuthError):
        check(_mint(key, "key-1", **overrides), certs)


def test_proof_without_a_phone_number_is_refused(signer):
    key, certs = signer
    claims = _claims()
    del claims["phone_number"]
    token = jwt.encode(claims, key, algorithm="RS256", headers={"kid": "key-1"})
    with pytest.raises(GoogleAuthError):
        check(token, certs)


def _certificate(key) -> str:
    """A self-signed certificate holding the key, the form Google publishes."""
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "mwanyi-test")])
    moment = datetime.now(UTC)
    return (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(moment - timedelta(days=1))
        .not_valid_after(moment + timedelta(days=1))
        .sign(key, hashes.SHA256())
        .public_bytes(serialization.Encoding.PEM)
        .decode()
    )


def test_certificate_from_google_is_accepted_as_the_signing_key(signer):
    key, _ = signer
    assert check(_mint(key, "key-1"), {"key-1": _certificate(key)}) == "+256700000001"


def test_proof_signed_by_a_key_google_did_not_publish_is_refused(signer):
    other_key, _ = _new_key()
    _, certs = signer
    with pytest.raises(GoogleAuthError):
        check(_mint(other_key, "key-1"), certs)


def test_proof_naming_a_key_google_did_not_publish_is_refused(signer):
    key, certs = signer
    with pytest.raises(GoogleAuthError):
        check(_mint(key, "key-2"), certs)


def test_proof_signed_with_another_algorithm_is_refused(signer):
    key, certs = signer
    shared_secret = jwt.encode(_claims(), "a shared secret", algorithm="HS256", headers={"kid": "key-1"})
    unsigned = _b64({"alg": "none", "kid": "key-1"}) + "." + _b64(_claims()) + "."
    for token in (shared_secret, unsigned):
        with pytest.raises(GoogleAuthError):
            check(token, certs)


def test_proof_that_is_not_a_token_is_refused(signer):
    _, certs = signer
    for token in ("", "not-a-token", "a.b.c"):
        with pytest.raises(GoogleAuthError):
            check(token, certs)


def test_error_never_repeats_the_proof(signer):
    key, certs = signer
    token = _mint(key, "key-2")
    with pytest.raises(GoogleAuthError) as caught:
        check(token, certs)
    assert token[:20] not in str(caught.value)


def test_certificate_address_is_googles_metadata_address_for_id_tokens():
    """The address Google's own admin libraries use. A different path answers 404, which the unit tests
    with stand-in certificates cannot see."""
    assert CERTS_URL == (
        "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
    )


def test_public_certs_come_from_google_as_key_id_to_certificate():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        return httpx.Response(200, json={"key-1": "-----BEGIN CERTIFICATE-----"})

    assert load_public_certs(httpx.Client(transport=httpx.MockTransport(handler))) == {
        "key-1": "-----BEGIN CERTIFICATE-----"
    }
    assert seen["url"] == CERTS_URL


def test_certificate_service_out_of_reach_is_an_error():
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down")

    with pytest.raises(GoogleAuthError) as caught:
        load_public_certs(httpx.Client(transport=httpx.MockTransport(down)))
    assert caught.value.unavailable is True


def test_unusable_certificate_list_is_an_error():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=["not", "a", "mapping"])

    with pytest.raises(GoogleAuthError):
        load_public_certs(httpx.Client(transport=httpx.MockTransport(handler)))


def test_certificates_are_cached_and_fetched_again_for_an_unknown_key(monkeypatch):
    from app.services import google_auth

    fetches: list[int] = []

    def fake_load(client=None):
        fetches.append(1)
        return {"k1": "pem-1"} if len(fetches) == 1 else {"k1": "pem-1", "k2": "pem-2"}

    monkeypatch.setattr(google_auth, "load_public_certs", fake_load)
    monkeypatch.setattr(google_auth, "_cache", None)

    assert google_auth.cached_public_certs() == {"k1": "pem-1"}
    assert google_auth.cached_public_certs() == {"k1": "pem-1"}
    assert len(fetches) == 1
    assert "k2" in google_auth.cached_public_certs(refresh=True)
    assert len(fetches) == 2
