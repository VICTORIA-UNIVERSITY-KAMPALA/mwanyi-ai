# Mwanyi Ai: Project Structure

**Version 1.1.** Amended after the loophole review (T10 in [LOOPHOLE_ANALYSIS.md](LOOPHOLE_ANALYSIS.md)).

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
│   ├── NAME_CHECK.md
│   ├── PROJECT_STRUCTURE.md       # this file
│   ├── design_base.md
├── frontend/                      # Next.js PWA (Vercel)              owner: Noah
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
│       │   ├── tokens.css         # colours, radius and motion tokens
│       │   └── globals.css        # Tailwind 4 theme built on the tokens
│       ├── components/
│       │   ├── landing/           # parts of the public landing page
│       │   ├── illustrations.tsx  # line drawings: branch, cherries, drying bed, hills, sack
│       │   ├── hub.tsx, ui.tsx    # shared layout parts and form controls
│       │   ├── app-shell.tsx      # signed-in frame and navigation
│       │   └── ...                # feature components
│       └── lib/
│           ├── db.ts              # Dexie schema and outbox
│           ├── sync.ts            # push, pull, retry
│           ├── api.ts             # typed client
│           ├── geo.ts             # GPS averaging, area, polygon checks
│           └── i18n/              # UI strings per language
├── backend/                       # FastAPI (Railway/Render, Docker)  owner: Eden, Saidi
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
│   │   └── services/              # owner: Eden → geo, screening, lots, eudr_pack
│   │                              # owner: Saidi → ai, sms, templates
│   └── tests/
└── data/                          # agronomy knowledge base and message templates
    ├── templates/                 # SMS templates per language, with review status
    ├── diseases/                  # CLR, CBD, BCTB reference notes
    └── approved_products/         # per-partner approved chemical lists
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

- **Frontend:** Next.js 16 on Vercel (App Router, React 19, Tailwind 4, Motion for animation, hand-written service worker)
- **Design:** cream and espresso palette and the branch layout. See the Design section below and [frontend/DESIGN.md](../frontend/DESIGN.md).
- **Backend:** FastAPI on Railway or Render (Docker). Not Cloudflare Workers, which cannot load Shapely and PyProj.
- **Database:** PostgreSQL + PostGIS, managed, with point-in-time recovery and row-level security
- **Offline:** Dexie.js with a sync outbox on `/farmers`, `/intake` and `/planting`
- **AI:** Gemini vision and text models set by environment variable. Claude for ledger ingestion (P2).
- **SMS:** Africa's Talking behind a provider interface
- **Maps:** canvas trace for capture. MapLibre GL + PMTiles for review.
- **Storage:** Cloudflare R2, private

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
3. Provision managed PostGIS and deploy the API and web app
4. Week 1 field release of the plot mapper

## Contact

Project: Mwanyi Ai
Founding Team: JohnPaul, Noah, Eden Kiseka, Saidi
Status: LOCKED FOR 30-DAY PILOT (November 30, 2026), docs v1.1
