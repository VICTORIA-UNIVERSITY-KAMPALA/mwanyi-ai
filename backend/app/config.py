"""Settings from environment variables (docs/TECH_STACK.md, "Environment Variables").

Secrets have no defaults in code. `.env.example` at the repo root has dev values.
"""

from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    # --- from TECH_STACK.md ---
    database_url: str = ""
    redis_url: str = ""
    jwt_secret: str = ""
    encryption_key: str = ""  # a Fernet key. See .env.example for how to generate one.
    allowed_origins: str = ""  # comma-separated

    gemini_api_key: str = ""
    gemini_model_vision: str = ""
    gemini_model_text: str = ""
    claude_api_key: str = ""
    claude_model: str = ""

    sms_provider: str = "log"  # log | africastalking
    africastalking_api_key: str = ""
    africastalking_username: str = ""
    africastalking_sender_id: str = ""
    sms_callback_token: str = ""

    screening_provider: str = "stub"  # stub | whisp
    whisp_api_key: str = ""

    s3_endpoint: str = ""
    s3_bucket: str = ""
    s3_access_key: str = ""
    s3_secret_key: str = ""

    # --- additions, all optional (see .env.example) ---
    app_env: str = "development"  # development | production
    migration_database_url: str = ""  # owner role for Alembic. Falls back to DATABASE_URL.
    platform_org_id: str = ""  # required for writing the public price board (fails closed when unset)
    internal_cron_token: str = ""  # Bearer token for POST /v1/internal/jobs/drain
    # The Google project that sends sign-in codes. Empty keeps the app's own code flow.
    google_auth_project_id: str = ""
    allow_stub_packs: bool = False  # never issue stub-screened EUDR packs unless explicitly enabled
    otp_store: str = "auto"  # auto | postgres | redis | memory
    max_photo_bytes: int = 5_000_000  # 5 MB upper bound on photo reads into memory
    allowed_sms_prefixes: str = ""  # optional comma-separated E.164 prefixes, e.g. "+256"
    ai_confidence_threshold: float = 0.6
    outturn_ranges: str = ""  # JSON overrides, e.g. {"kiboko>green": [0.5, 0.6]}
    local_storage_dir: str = ".storage"  # used when S3_ENDPOINT is empty
    session_days: int = 30
    otp_phone_limit: int = 3  # OTP requests per phone per 15 minutes
    otp_ip_limit: int = 20  # OTP requests per IP per hour
    otp_verify_ip_limit: int = 30  # OTP verify attempts per IP per 15 minutes

    @property
    def is_production(self) -> bool:
        return self.app_env.strip().lower() == "production"

    @property
    def cors_origins(self) -> list[str]:
        origins = [o.strip() for o in self.allowed_origins.split(",") if o.strip()]
        if "*" in origins:
            raise RuntimeError("ALLOWED_ORIGINS must list explicit origins, never '*'")
        return origins

    @property
    def sms_prefixes(self) -> tuple[str, ...]:
        return tuple(p.strip() for p in self.allowed_sms_prefixes.split(",") if p.strip())

    @property
    def sqlalchemy_url(self) -> str:
        return normalise_db_url(self.database_url)

    @property
    def sqlalchemy_migration_url(self) -> str:
        return normalise_db_url(self.migration_database_url or self.database_url)

    def require(self, name: str) -> str:
        value = getattr(self, name)
        if not value:
            raise RuntimeError(f"{name.upper()} is not set")
        return value


def normalise_db_url(url: str) -> str:
    """Managed Postgres hands out postgres:// URLs. SQLAlchemy needs the psycopg 3 driver name."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix) :]
    return url


@lru_cache
def get_settings() -> Settings:
    return Settings()
