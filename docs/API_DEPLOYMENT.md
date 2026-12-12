# API deployment

How the Mwanyi API runs, as set up on 2026-12-12, and how to release a new version.

## Where each piece runs

| Piece | Where it runs | Address |
| --- | --- | --- |
| Public API | Cloud Run service `mwanyi-api`, Google Cloud project `mwanyi-ai`, region `us-east1` | https://mwanyi-api-316709197838.us-east1.run.app |
| Private staging API | Container `mwanyi-neon-api` on the VM `mwanyi-vps` | `127.0.0.1:8000` on that machine, reached through SSH |
| Database | Neon project `noisy-credit-01991410` | Branch `main` serves the public API, branch `staging` serves staging |
| Photos and evidence packs | Cloudflare R2 buckets `mwanyi-ai` and `mwanyi-ai-staging` | Private. The browser uploads through signed URLs |
| Web app | Cloudflare Worker `app` | https://app.mwanyi.workers.dev |

The API runs on Cloud Run because the free Compute Engine machine has no IPv4
address and no public web address. Whisp and Africa's Talking accept connections
over IPv4 only, so that machine cannot reach them. It keeps running the private
staging API, which uses test providers.

## Settings

The service runs as the service account
`mwanyi-api-runner@mwanyi-ai.iam.gserviceaccount.com`. That account can read the
secrets below and nothing else.

| Variable | Stored as | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Secret Manager `mwanyi-database-url` | Neon `main` branch, pooled connection, role `mwanyi_app` |
| `JWT_SECRET` | Secret Manager `mwanyi-jwt-secret` | Signs sign-in tokens |
| `ENCRYPTION_KEY` | Secret Manager `mwanyi-encryption-key` | Encrypts national ID numbers |
| `INTERNAL_CRON_TOKEN` | Secret Manager `mwanyi-internal-cron-token` | Protects `POST /v1/internal/jobs/drain` |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Not stored yet | R2 access token |
| `WHISP_API_KEY` | Not stored yet | Deforestation screening |
| `AFRICASTALKING_API_KEY` | Not stored yet | Farmer receipts by SMS. Google sends the staff sign-in codes |

Plain values set on the service: `APP_ENV=production`, `OTP_STORE=postgres`,
`ALLOWED_ORIGINS=https://app.mwanyi.workers.dev` (set on 2026-12-12, when the web app moved
there), `S3_ENDPOINT` and `S3_BUCKET=mwanyi-ai`, `SMS_PROVIDER=africastalking`,
`AFRICASTALKING_USERNAME=sandbox` and `SCREENING_PROVIDER=whisp`.

`GOOGLE_AUTH_PROJECT_ID=mwanyi-ai` makes Google send the staff sign-in codes.
With it set, the API's own two code routes answer 404, and the web app needs its
four Firebase build settings (see `frontend/README.md`).

In production the API refuses to start a feature that is missing its credential,
so photo upload, screening and receipt SMS fail until the three secrets above are
stored. Staff sign-in needs none of them, because Google sends the code.

## Release a new version

1. Build the image from the repository root. The upload includes the whole
   repository, about 25 MB:

   ```sh
   gcloud builds submit --project=mwanyi-ai --config=deploy/api.cloudbuild.yaml \
     --substitutions=_IMAGE=us-east1-docker.pkg.dev/mwanyi-ai/mwanyi/api:$(git rev-parse --short HEAD),_REVISION=$(git rev-parse HEAD) .
   ```

2. If the release adds a database migration, run `alembic upgrade head` with
   `MIGRATION_DATABASE_URL` set to the `mwanyi_owner` connection of the `main`
   branch before the new revision serves traffic. Branch `main` is at
   `0002_pilot_hardening`. The owner connection is not stored in Cloud Run or
   Secret Manager. It is kept on `mwanyi-vps`; ask Eden for where.

3. Deploy the new image. Settings already on the service stay as they are:

   ```sh
   gcloud run deploy mwanyi-api --project=mwanyi-ai --region=us-east1 \
     --image=us-east1-docker.pkg.dev/mwanyi-ai/mwanyi/api:$(git rev-parse --short HEAD) \
     --service-account=mwanyi-api-runner@mwanyi-ai.iam.gserviceaccount.com
   ```

4. Check `/readyz`. It answers `{"status":"ok"}` when the database is reachable.
   Use `/readyz`, not `/healthz`: on Cloud Run, Google's front end answers
   `/healthz` itself with a 404.

## Who can call the API

At the time of writing the service is private. Only Google Cloud identities with
the Cloud Run invoker role on the service can call it. Unauthenticated calls get
a 403.

## Retrying background work

Jobs are stored in Postgres and retried with a delay. The staging API processes
them on a timer on its machine. Cloud Run gives a container processor time only
while it answers a request, so the public API needs a scheduled caller for
`POST /v1/internal/jobs/drain` that sends `Authorization: Bearer <INTERNAL_CRON_TOKEN>`.
That caller is not set up yet. It does not have to wait for the service to
accept unauthenticated calls: Cloud Run also reads the Google ID token from the
`X-Serverless-Authorization` header, removes it, and passes `Authorization`
through to the app untouched. So a caller sends the Google token (from an
account with the invoker role) in `X-Serverless-Authorization` and the app token
in `Authorization`. Cloud Scheduler's own OIDC option always writes the Google
token to `Authorization`, so with Cloud Scheduler alone the job route would have
to read the app token from another header.
Source: https://docs.cloud.google.com/run/docs/authenticating/service-to-service

## Staging

Staging uses the Neon `staging` branch, a test SMS provider that writes messages
to the log, and a test screening provider. A timer on `mwanyi-vps`
(`mwanyi-staging-jobs.timer`) processes due jobs every 30 minutes. The older
local database container is kept for rollback.
