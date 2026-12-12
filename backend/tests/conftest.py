"""Test settings. No database, Redis or network is needed for the default run."""

from __future__ import annotations

import os

from cryptography.fernet import Fernet

# Set before any app module reads its settings.
os.environ["APP_ENV"] = "development"
os.environ["DATABASE_URL"] = ""
os.environ["JWT_SECRET"] = "test-secret-not-for-production-0123456789"
os.environ["ENCRYPTION_KEY"] = Fernet.generate_key().decode()
os.environ["ALLOWED_ORIGINS"] = "http://localhost:3000"
os.environ["REDIS_URL"] = ""
os.environ["SMS_PROVIDER"] = "log"
os.environ["SCREENING_PROVIDER"] = "stub"
os.environ["GEMINI_API_KEY"] = ""
os.environ["S3_ENDPOINT"] = ""
os.environ["PLATFORM_ORG_ID"] = ""
os.environ["INTERNAL_CRON_TOKEN"] = ""
os.environ["SMS_CALLBACK_TOKEN"] = ""
