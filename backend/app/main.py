"""Mwanyi Ai API. Routers live under /v1. OpenAPI is the contract for frontend (T10)."""

from __future__ import annotations

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import admin, auth, farmers, intake, lots, market, planting, sync


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Mwanyi Ai API",
        version="0.1.0",
        description="Segregated lot tracking, plot mapping and EUDR evidence packs for coffee supply chains.",
    )
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,  # explicit origins only, never "*"
            allow_credentials=False,  # sessions travel in the Authorization header
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
            allow_headers=["Authorization", "Content-Type"],
        )

    v1 = APIRouter(prefix="/v1")
    for module in (auth, sync, farmers, intake, lots, planting, market, admin):
        v1.include_router(module.router)
    v1.include_router(lots.public_router)
    app.include_router(v1)

    @app.get("/healthz", tags=["health"])
    def healthz() -> dict[str, str]:
        """Liveness only. It does not touch the database."""
        return {"status": "ok"}

    return app


app = create_app()
