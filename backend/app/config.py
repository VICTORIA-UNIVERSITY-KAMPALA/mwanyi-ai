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
    migration_database_url: str = ""  # owner role for Alembic. Falls back to DATABASE_URL.
    platform_org_id: str = ""  # if set, only this org's admins may write the public price board
    ai_confidence_threshold: float = 0.6
    outturn_ranges: str = ""  # JSON overrides, e.g. {"kiboko>green": [0.5, 0.6]}
    local_storage_dir: str = ".storage"  # used when S3_ENDPOINT is empty
    session_days: int = 30
    otp_phone_limit: int = 3  # OTP requests per phone per 15 minutes
    otp_ip_limit: int = 20  # OTP requests per IP per hour

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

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
