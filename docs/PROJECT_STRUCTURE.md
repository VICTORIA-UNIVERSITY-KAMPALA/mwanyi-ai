# Mwanyi Ai: Project Structure

**Version 1.4.** December 9, 2026: hosting moved to Cloudflare, and the tree now matches the repository. Version 1.1 was amended after the loophole review (T10 in [LOOPHOLE_ANALYSIS.md](LOOPHOLE_ANALYSIS.md)).

```
mwanyi-ai/
├── README.md
├── package.json                   # root scripts that delegate to each app
├── docker-compose.yml             # local PostGIS + Redis + API
├── .env.example
├── .github/
│   ├── workflows/ci.yml           # lint, type-check, test for web and api
│   └── CODEOWNERS                 # mirrors the team split
├── docs/
│   ├── PRODUCT_PLAN.md
│   ├── FEATURES.md
│   ├── TECH_STACK.md
│   ├── ROADMAP.md
│   ├── USER_FLOWS.md
│   ├── LOOPHOLE_ANALYSIS.md       # review that produced v1.1 of the docs
│   ├── SUMMARY_REPORT.md          # findings, fixes, build status
│   ├── AUDIT_2026-12-08.md        # Uganda research and docs audit behind v1.3
│   ├── NAME_CHECK.md
│   ├── PROJECT_STRUCTURE.md       # this file
│   └── design_base.md
├── frontend/                      # Next.js PWA (Cloudflare Workers)  owner: Noah
│   ├── DESIGN.md                  # design rules: palette, the branch layout, motion
│   ├── public/                    # icon.svg, sw.js (service worker)
│   └── src/
│       ├── app/
│       │   ├── page.tsx           # public landing page
│       │   ├── landing.css        # styles for the landing page only
│       │   ├── opengraph-image.tsx # picture shown when a link is shared
│       │   ├── (app)/             # signed-in routes, role navigation
│       │   │   ├── field/         # field home: the branch, today, Buy
│       │   │   ├── dashboard/
│       │   │   ├── intake/
│       │   │   ├── lots/
│       │   │   ├── farmers/
│       │   │   ├── planting/
│       │   │   └── admin/
│       │   ├── market-board/      # public price board
│       │   ├── share/[token]/     # public evidence pack page for an importer
│       │   ├── login/             # sign-in (needs the API running)
│       │   ├── manifest.ts        # web app manifest
│       │   ├── tokens.css         # colours, radius and motion tokens
│       │   └── globals.css        # Tailwind 4 theme built on the tokens
│       ├── components/
│       │   ├── landing/           # parts of the public landing page
│       │   ├── illustrations.tsx  # line drawings: branch, cherries, drying bed, hills, sack
│       │   ├── hub.tsx, ui.tsx    # shared layout parts and form controls
│       │   ├── app-shell.tsx      # signed-in frame and navigation
│       │   ├── plot-capture.tsx   # walked polygon and single point capture
│       │   ├── evidence.tsx, shared-pack.tsx  # evidence pack views
│       │   └── confirm.tsx, press.tsx, splash.tsx, logo.tsx
│       └── lib/
│           ├── db.ts              # Dexie schema and outbox
│           ├── sync.ts            # push, pull, retry, wire mapping by hand
│           ├── api.ts             # thin fetch wrapper (types not generated yet)
│           ├── session.ts         # session token, offline PIN
│           ├── receipt.ts         # receipt codes and amounts
│           ├── geo.ts             # GPS averaging, area, polygon checks
│           ├── i18n.ts            # UI strings per language, one file
│           ├── hooks.ts, phone.ts, types.ts, uuid.ts
│           └── lib.test.ts        # vitest
├── backend/                       # FastAPI (Cloudflare Container)    owner: Eden, Saidi
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── alembic.ini
│   ├── migrations/                # the only schema source
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── db.py                  # engine, session, tenant context
│   │   ├── models.py              # SQLAlchemy models
│   │   ├── schemas.py             # Pydantic request and response models
│   │   ├── security.py            # OTP, JWT, roles, encryption
│   │   ├── routers/               # auth, sync, farmers, intake, lots, planting, market, admin
│   │   └── services/              # owner: Eden: geo, screening, lots, eudr_pack, csv_import
│   │                              # owner: Saidi: ai, sms, templates
│   │                              # shared: storage (R2), audit
│   └── tests/
└── data/
    └── templates/sms.json         # SMS templates per language, with review status
                                   # planned: diseases/ (reference notes), approved_products/ (per partner)
```

The web app lives in `frontend/` and the API lives in `backend/`, both at the root. The AI-engine folder is added at the root by its owner.

Changes from v1.0:
- `infra/database` removed. Migrations live only in `backend/migrations`.
- `apps/mobile` removed until a native app is a real plan.
- API contract: FastAPI publishes OpenAPI. Generating the web client's types from it (`gen:api`) is not built yet; the web app maps the wire format by hand in `src/lib/sync.ts`.
- CI and CODEOWNERS added so three builders can work in parallel.

## Ownership (CODEOWNERS)

| Path | Owner |
|------|-------|
| `frontend/` | Noah |
| `backend/app/services/geo.py`, `screening.py`, `lots.py`, `eudr_pack.py`, `backend/migrations/` | Eden |
| `backend/app/services/ai.py`, `sms.py`, `templates.py`, `data/` | Saidi |
| `docs/` | JohnPaul plus one builder |

## Stack Notes

- **Frontend:** Next.js 16 on Cloudflare Workers through `@opennextjs/cloudflare` (App Router, React 19, Tailwind 4, Motion for animation, hand-written service worker)
- **Design:** cream and espresso palette and the branch layout. See the Design section below and [frontend/DESIGN.md](../frontend/DESIGN.md).
- **Backend:** FastAPI as a Docker image in a Cloudflare Container. Not a Python Worker, because Shapely and PyProj need CPython. See [TECH_STACK.md](TECH_STACK.md#architecture-overview).
- **Database:** Supabase Postgres with PostGIS, EU region, Pro plan, row-level security. Point-in-time recovery decided before go-live.
- **Offline:** Dexie.js with a sync outbox on `/farmers`, `/intake` and `/planting`
- **AI:** Gemini vision and text models set by environment variable. Claude for ledger ingestion (P2).
- **SMS:** Africa's Talking behind a provider interface
- **Maps:** canvas trace for capture. MapLibre GL + PMTiles for review (planned).
- **Storage:** Cloudflare R2, private
- **Monitoring:** Sentry and UptimeRobot (planned)

## Design

The rules are in [frontend/DESIGN.md](../frontend/DESIGN.md). The short version:

- **Palette.** Cream ground, espresso ink, milk panels, sand for quiet areas. Verdigris means proven, ochre means waiting, cherry means refused. All colours are tokens in `frontend/src/app/tokens.css`. No screen defines a colour of its own.
- **The branch layout.** A screen is an open cream ground with a line drawing of a coffee branch. Content hangs from the branch. One filled espresso shape per screen marks the main thing to do. There are no card grids and no split panels.
- **No clashes.** A drawing never touches or covers text. This is checked by measurement at 375, 768 and 1280 px wide.
- **Radius.** Panels 12 px (10 px on phones), buttons and inputs 8 px, tags 4 px.
- **Motion.** The `motion` package (`motion/react`), inside `<MotionConfig reducedMotion="user">`. Things arrive once, in under 300 ms, staggered. Nothing loops.

## Database

The schema has the 11 locked tables (organizations, users, farmers, farm_plots, intake_receipts, coffee_lots, lot_lineage, planting_ai_sessions, collection_centers, sell_ready_pings, price_board) and 6 supporting tables added in v1.1 (consent_records, plot_deforestation_checks, eudr_evidence_packs, message_templates, sms_messages, audit_log).

## Local development

```
# database and cache
docker compose up -d db redis

# API
cd backend
python -m venv .venv && .venv/Scripts/activate     # or source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload

# web
cd frontend && npm install
npm run dev                       # http://localhost:3000
```

Sign-in needs the API. The web app calls the API to send and check the sign-in code, so the database (Docker) and the API must be running before anyone can sign in. The public pages open without it.

## Next Steps

1. Day 1 non-code items in [ROADMAP.md](ROADMAP.md): sender ID, data-protection registration, partner agreements, translators
2. Domain and trademark checks in [NAME_CHECK.md](NAME_CHECK.md)
3. Create the Supabase project (EU, Pro), the Cloudflare Workers Paid plan, the R2 bucket, and deploy the API container and web app
4. Week 1 field release of the plot mapper

## Contact

Project: Mwanyi Ai
Founding Team: JohnPaul, Noah, Eden Kiseka, Saidi
Status: LOCKED FOR 30-DAY PILOT (November 30, 2026), docs v1.4
