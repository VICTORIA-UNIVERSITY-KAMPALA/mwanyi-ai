"""Builds the app and exercises it with no database: get_db is overridden."""

from __future__ import annotations

import uuid
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.db import get_db
from app.main import app, create_app
from app.security import (
    CurrentUser,
    InMemoryStore,
    OtpService,
    create_session_token,
    get_current_user,
    get_otp_service,
)

ORG = uuid.uuid4()


class FakeDb:
    """Stands in for a Session where a route must not reach the database."""

    def __init__(self) -> None:
        self.info: dict = {}

    def in_transaction(self) -> bool:
        return False

    def scalar(self, *args, **kwargs):
        return None  # no such user

    def get(self, *args, **kwargs):
        return None


def fake_db() -> Iterator[FakeDb]:
    yield FakeDb()


def as_role(role: str):
    return lambda: CurrentUser(id=uuid.uuid4(), org_id=ORG, role=role, full_name="Test User")


@pytest.fixture
def client() -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = fake_db
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_healthz(client):
    response = client.get("/healthz")
    assert response.status_code == 200 and response.json() == {"status": "ok"}
    assert response.headers.get("x-content-type-options") == "nosniff"
    assert response.headers.get("x-frame-options") == "DENY"
    assert response.headers.get("referrer-policy") == "no-referrer"


def test_readyz_without_db_is_503(client):
    response = client.get("/readyz")
    assert response.status_code == 503


def test_openapi_schema_generates(client):
    schema = client.get("/openapi.json").json()
    paths = schema["paths"]
    for path in (
        "/v1/auth/otp/request", "/v1/auth/otp/verify", "/v1/auth/me", "/v1/auth/logout",
        "/v1/sync/push", "/v1/sync/pull",
        "/v1/farmers", "/v1/farmers/{farmer_id}", "/v1/farmers/{farmer_id}/plots",
        "/v1/farmers/{farmer_id}/consent", "/v1/farmers/import", "/v1/farmers/plots/{plot_id}/risk-review",
        "/v1/intake", "/v1/intake/{receipt_id}",
        "/v1/lots", "/v1/lots/{lot_id}/allocations", "/v1/lots/{lot_id}/close", "/v1/lots/{lot_id}/ship",
        "/v1/lots/{lot_id}/lineage", "/v1/lots/{lot_id}/evidence-pack", "/v1/lots/packs/{pack_id}/share",
        "/v1/share/{token}",
        "/v1/planting/sessions", "/v1/planting/sessions/{session_id}/analyse",
        "/v1/market/prices", "/v1/market/centers", "/v1/market/pings",
        "/v1/admin/users", "/v1/admin/centers", "/v1/admin/centers/{center_id}/prices", "/v1/admin/price-board",
        "/v1/internal/jobs/drain", "/v1/webhooks/sms/delivery",
    ):  # fmt: skip
        assert path in paths, path
    assert "patch" in paths["/v1/auth/me"]
    assert all(p in {"/healthz", "/readyz"} or p.startswith("/v1/") for p in paths)
    assert "ReceiptOut" in schema["components"]["schemas"]


def test_public_and_protected_routes_in_openapi(client):
    paths = client.get("/openapi.json").json()["paths"]
    public = {"/healthz", "/readyz", "/v1/auth/otp/request", "/v1/auth/otp/verify", "/v1/market/prices",
              "/v1/share/{token}", "/v1/share/{token}/download"}  # fmt: skip
    for path, methods in paths.items():
        for method, operation in methods.items():
            secured = bool(operation.get("security"))
            assert secured == (path not in public), f"{method.upper()} {path}"


def test_public_price_schema_has_no_organization_fields(client):
    schema = client.get("/openapi.json").json()["components"]["schemas"]["PriceOut"]
    assert not [name for name in schema["properties"] if "org" in name.lower() or name == "id"]


def test_farmer_schema_never_exposes_the_national_id(client):
    schemas = client.get("/openapi.json").json()["components"]["schemas"]
    for name in ("FarmerOut", "FarmerDetailOut"):
        props = schemas[name]["properties"]
        assert "has_national_id" in props
        assert "national_id" not in props and "national_id_enc" not in props


@pytest.mark.parametrize(
    ("method", "path"),
    [("get", "/v1/auth/me"), ("get", "/v1/farmers"), ("post", "/v1/sync/push"), ("get", "/v1/lots"),
     ("get", "/v1/admin/users"), ("get", "/v1/market/centers"), ("get", "/v1/sync/pull")],
)  # fmt: skip
def test_protected_routes_need_a_session(client, method, path):
    assert getattr(client, method)(path).status_code == 401
    bad = getattr(client, method)(path, headers={"Authorization": "Bearer not-a-token"})
    assert bad.status_code == 401


def test_valid_token_for_a_missing_user_is_refused(client):
    import os

    token = create_session_token(uuid.uuid4(), ORG, "org_admin", os.environ["JWT_SECRET"])
    response = client.get("/v1/farmers", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401  # FakeDb has no such user: the token alone is not enough


@pytest.mark.parametrize(
    ("role", "method", "path", "expected"),
    [
        ("buying_agent", "get", "/v1/admin/users", 403),
        ("exporter_manager", "get", "/v1/admin/users", 403),
        ("buying_agent", "get", "/v1/lots", 403),
        ("agronomist", "post", "/v1/lots/00000000-0000-0000-0000-000000000001/evidence-pack", 403),
        ("mill_manager", "post", "/v1/lots/00000000-0000-0000-0000-000000000001/evidence-pack", 403),
        ("org_admin", "get", "/v1/planting/sessions", 403),
        ("mill_manager", "get", "/v1/farmers/plots/review", 403),
        ("buying_agent", "get", "/v1/sync/op-schema", 200),
    ],
)
def test_role_gates(client, role, method, path, expected):
    app.dependency_overrides[get_current_user] = as_role(role)
    assert getattr(client, method)(path).status_code == expected


def test_sync_op_schema_lists_every_op_type(client):
    app.dependency_overrides[get_current_user] = as_role("buying_agent")
    schema = client.get("/v1/sync/op-schema").json()
    assert set(schema["discriminator"]["mapping"]) == {
        "farmer", "consent", "plot", "intake_receipt", "intake_photo", "planting_session", "sell_ready_ping",
    }  # fmt: skip


def test_otp_request_is_rate_limited_and_does_not_reveal_enrolment(client):
    service = OtpService(InMemoryStore(), "smoke-test-secret", phone_limit=3)
    app.dependency_overrides[get_otp_service] = lambda: service
    body = {"phone_e164": "+256700000001"}
    for _ in range(3):
        response = client.post("/v1/auth/otp/request", json=body)
        # Unknown phone: same answer as a known one, and no SMS is sent.
        assert response.status_code == 202 and response.json() == {"sent": True, "expires_in_seconds": 300}
    assert client.post("/v1/auth/otp/request", json=body).status_code == 429


def test_otp_verify_rejects_bad_input_and_wrong_codes(client):
    service = OtpService(InMemoryStore(), "smoke-test-secret")
    app.dependency_overrides[get_otp_service] = lambda: service
    assert client.post("/v1/auth/otp/request", json={"phone_e164": "0700000001"}).status_code == 422
    assert (
        client.post("/v1/auth/otp/verify", json={"phone_e164": "+256700000001", "code": "12345"}).status_code
        == 422
    )
    response = client.post("/v1/auth/otp/verify", json={"phone_e164": "+256700000001", "code": "123456"})
    assert response.status_code == 401


def test_share_link_with_a_malformed_token_is_not_found(client):
    assert client.get("/v1/share/short").status_code == 404


def test_cors_allows_only_configured_origins():
    local = TestClient(create_app())
    allowed = local.options(
        "/healthz", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"}
    )
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
    denied = local.options(
        "/healthz", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"}
    )
    assert "access-control-allow-origin" not in denied.headers


def test_wildcard_cors_origin_is_refused():
    from app.config import Settings

    with pytest.raises(RuntimeError, match="never '\\*'"):
        _ = Settings(allowed_origins="*").cors_origins


def test_internal_endpoints_fail_closed_when_tokens_unset(client):
    assert client.post("/v1/internal/jobs/drain").status_code == 503
    assert (
        client.post(
            "/v1/webhooks/sms/delivery", data={"id": "ATX1", "status": "Success"}
        ).status_code
        == 503
    )


def test_price_board_write_fails_closed_when_platform_org_unset(client):
    app.dependency_overrides[get_current_user] = as_role("org_admin")
    response = client.post(
        "/v1/admin/price-board",
        json={
            "district": "Mbale",
            "coffee_type": "drugar",
            "price_min_ugx_per_kg": 4000,
            "price_max_ugx_per_kg": 4500,
            "source": "MAAIF",
        },
    )
    assert response.status_code == 403
