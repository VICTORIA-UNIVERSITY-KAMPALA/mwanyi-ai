"""Mwanyi Ai API. Routers live under /v1. OpenAPI is the contract for frontend (T10)."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import get_settings
from app.db import dispose_engine, get_engine, verify_rls_enforced
from app.deps import close_providers
from app.routers import admin, auth, farmers, intake, internal, lots, market, planting, sync

log = logging.getLogger(__name__)


class _SecurityHeadersMiddleware:
    """Attach baseline defensive HTTP headers without buffering streaming responses."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("X-Content-Type-Options", "nosniff")
                headers.setdefault("X-Frame-Options", "DENY")
                headers.setdefault("Referrer-Policy", "no-referrer")
            await send(message)

        await self.app(scope, receive, send_with_headers)


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if settings.database_url:
        try:
            verify_rls_enforced(strict=settings.is_production)
        except RuntimeError:
            raise
        except Exception:
            if settings.is_production:
                raise
            log.warning("Could not verify DB RLS status at startup", exc_info=True)
    try:
        yield
    finally:
        close_providers()
        dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Mwanyi Ai API",
        version="0.1.0",
        description=(
            "Segregated lot tracking, plot mapping and EUDR evidence packs for coffee supply chains."
        ),
        lifespan=_lifespan,
    )
    app.add_middleware(_SecurityHeadersMiddleware)
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,  # explicit origins only, never "*"
            allow_credentials=False,  # sessions travel in the Authorization header
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
            allow_headers=["Authorization", "Content-Type"],
        )

    v1 = APIRouter(prefix="/v1")
    for module in (auth, sync, farmers, intake, lots, planting, market, admin, internal):
        v1.include_router(module.router)
    v1.include_router(lots.public_router)
    app.include_router(v1)

    @app.get("/healthz", tags=["health"])
    def healthz() -> dict[str, str]:
        """Liveness only. It does not touch the database."""
        return {"status": "ok"}

    @app.get("/readyz", tags=["health"])
    def readyz() -> JSONResponse:
        """Readiness check: verifies PostgreSQL is reachable."""
        if not get_settings().database_url:
            return JSONResponse(
                {"status": "not_configured"}, status_code=status.HTTP_503_SERVICE_UNAVAILABLE
            )
        try:
            with get_engine().connect() as conn:
                conn.execute(text("SELECT 1"))
        except Exception:
            log.exception("Readiness check failed")
            return JSONResponse({"status": "unhealthy"}, status_code=status.HTTP_503_SERVICE_UNAVAILABLE)
        return JSONResponse({"status": "ok"})

    return app


app = create_app()
