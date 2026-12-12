# Mwanyi Ai API.
#
# Build from the REPOSITORY ROOT, because the image also needs data/ (SMS templates):
#   docker build -f backend/Dockerfile -t mwanyi-api .
# On Railway or Render set the Dockerfile path to backend/Dockerfile and the
# build context (root directory) to the repository root.
FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONPATH=/app \
    TEMPLATES_PATH=/app/data/templates/sms.json

WORKDIR /app

# Dependencies first, so a code change does not reinstall them. A stub package
# satisfies the build, then the project itself is removed again: the real code
# is copied below and imported from /app, never from site-packages.
COPY backend/pyproject.toml ./
RUN mkdir app && touch app/__init__.py \
    && pip install . \
    && pip uninstall -y mwanyi-api \
    && rm -rf app build *.egg-info

COPY backend/app ./app
COPY backend/alembic.ini ./
COPY backend/migrations ./migrations
COPY data ./data

# Non-root. .storage is the local-disk fallback used only when S3_ENDPOINT is unset.
RUN useradd --system --uid 10001 --no-create-home mwanyi \
    && mkdir -p /app/.storage \
    && chown mwanyi /app/.storage
USER mwanyi

EXPOSE 8000

# Migrations are not run here: run `alembic upgrade head` as the owner role
# (MIGRATION_DATABASE_URL) in a release step.
# Behind a reverse proxy or Cloudflare Tunnel set FORWARDED_ALLOW_IPS to the
# proxy's address (default 127.0.0.1), or the per-IP OTP rate limit will count
# the proxy instead of the client.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '8000') + '/healthz', timeout=3).read()"]

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips \"${FORWARDED_ALLOW_IPS:-127.0.0.1}\""]
