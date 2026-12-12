"""Checking Google's sign-in proof.

The web app signs a staff member in with Google (Firebase Authentication). Google
then hands the web app an ID token: a signed statement that a phone number was
verified. This module checks that statement and returns the phone number. Nothing
here takes the web app's word for it.
"""

from __future__ import annotations

import re
import time
from datetime import UTC, datetime

import httpx
import jwt
from cryptography import x509
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey

# Google's public certificates for ID tokens, as a JSON object from key id to PEM certificate.
CERTS_URL = (
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
)
_PHONE = re.compile(r"^\+[1-9]\d{7,14}$")
_TIMEOUT = httpx.Timeout(5.0)
# Google rotates these keys every few days and says to cache them. One hour keeps sign-in off Google's
# certificate service for nearly every request; an unknown key id fetches again at once.
_CACHE_SECONDS = 3600
_cache: tuple[float, dict[str, str]] | None = None


def _signing_key(pem: str) -> RSAPublicKey | str:
    """Google publishes its signing keys as certificates. A bare public key is accepted too."""
    if "BEGIN CERTIFICATE" in pem:
        return x509.load_pem_x509_certificate(pem.encode()).public_key()
    return pem


class GoogleAuthError(Exception):
    """The proof was not accepted.

    `unavailable` is True only when Google's certificate service could not be reached.
    The proof itself is never part of the message.
    """

    def __init__(self, reason: str, *, unavailable: bool = False) -> None:
        super().__init__(reason)
        self.reason = reason
        self.unavailable = unavailable


def load_public_certs(client: httpx.Client | None = None) -> dict[str, str]:
    """Fetch Google's current public certificates, as key id to PEM certificate."""
    owned = client is None
    client = client or httpx.Client(timeout=_TIMEOUT)
    try:
        response = client.get(CERTS_URL)
        response.raise_for_status()
        certs = response.json()
    except httpx.HTTPError as exc:
        raise GoogleAuthError("certificates unreachable", unavailable=True) from exc
    except ValueError as exc:
        raise GoogleAuthError("certificates unreadable") from exc
    finally:
        if owned:
            client.close()
    if not isinstance(certs, dict) or not all(
        isinstance(key_id, str) and isinstance(pem, str) for key_id, pem in certs.items()
    ):
        raise GoogleAuthError("certificates unreadable")
    return certs


def cached_public_certs(*, refresh: bool = False) -> dict[str, str]:
    """Google's certificates, fetched at most once an hour unless `refresh` asks for them again."""
    global _cache
    if not refresh and _cache is not None and time.monotonic() - _cache[0] < _CACHE_SECONDS:
        return _cache[1]
    certs = load_public_certs()
    _cache = (time.monotonic(), certs)
    return certs


def verify_google_id_token(
    token: str,
    project_id: str,
    *,
    now: float | None = None,
    certs: dict[str, str] | None = None,
) -> str:
    """Return the phone number (E.164) that Google confirmed, or raise GoogleAuthError."""
    if not project_id:
        raise GoogleAuthError("no project configured")
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise GoogleAuthError("not a token") from exc
    key_id = header.get("kid")
    if header.get("alg") != "RS256" or not isinstance(key_id, str):
        raise GoogleAuthError("unsupported algorithm")
    certificates = certs if certs is not None else cached_public_certs()
    certificate = certificates.get(key_id)
    if certificate is None and certs is None:
        # Google may have rotated its keys since the cache was filled.
        certificate = cached_public_certs(refresh=True).get(key_id)
    if certificate is None:
        raise GoogleAuthError("unknown signing key")
    try:
        claims = jwt.decode(
            token,
            _signing_key(certificate),
            algorithms=["RS256"],
            audience=project_id,
            issuer=f"https://securetoken.google.com/{project_id}",
            options={
                # The expiry is checked below against `now`, so a test can pick the time.
                "verify_exp": False,
                "require": ["exp", "iat", "aud", "iss", "phone_number"],
            },
        )
    except jwt.PyJWTError as exc:
        raise GoogleAuthError(f"refused: {type(exc).__name__}") from exc
    moment = datetime.now(UTC).timestamp() if now is None else now
    expires = claims.get("exp")
    if not isinstance(expires, (int, float)) or expires <= moment:
        raise GoogleAuthError("expired")
    firebase = claims.get("firebase")
    provider = firebase.get("sign_in_provider") if isinstance(firebase, dict) else None
    if provider != "phone":
        raise GoogleAuthError("not a phone sign-in")
    phone = claims.get("phone_number")
    if not isinstance(phone, str) or not _PHONE.match(phone):
        raise GoogleAuthError("no phone number")
    return phone
