# Mwanyi Ai

**Coffee supply chain intelligence for Ugandan exporters, cooperatives, washing stations and dry mills. Locked for a 30-day pilot.**

> *"Mwanyi"* is from *emmwanyi*, the Luganda word for coffee. *"Ai"* is artificial intelligence. Formerly Kafeneio Ai.

---

## What This Is

Mwanyi Ai is a phone app for the people who buy coffee in Uganda. It does their daily coffee math (moisture, out-turn, price, receipts, cash) and records which farm every kilo came from. That record keeps EU-bound coffee separate and becomes a buyer-ready EUDR evidence pack. It is sold to exporters, cooperatives, washing stations and dry mills. Farmers pay nothing.

- **Buyer side, first:** offline intake and receipts, then moisture, out-turn and ledger tools, segregated lot tracking with weight reconciliation, and EUDR evidence packs.
- **Farmer side, second:** the Coffee Assistant, an all-round coffee helper (growing, plant health, drying, quality, prices, selling) asked through the field agent, plus weather and dry-season alerts by SMS. Later, readings from farm sensors such as soil sensors make its advice fit each farm.
- **Bridge:** a public indicative price board, and later an opt-in map of collection centers and "Sell Ready" pings.

Uganda's government is mapping farms for a national registry and has approved five traceability providers. Mwanyi Ai builds on the registry rather than competing with it. See [docs/PRODUCT_PLAN.md](docs/PRODUCT_PLAN.md) for the phases and the open decisions.

The EU's deforestation regulation applies to large and medium EU operators from December 30, 2026. The EU importer files the due diligence statement. Mwanyi Ai gives the Ugandan exporter the plot geolocation and chain of custody that importer needs.

## Project Status

| Item | Status |
|------|--------|
| Name | **Mwanyi Ai** (locked) |
| Status | **LOCKED FOR 30-DAY PILOT**, docs v1.4 (December 9, 2026) |
| Date Locked | November 30, 2026 |
| Founding Team | JohnPaul, Noah, Eden Kiseka, Saidi |
| Rollout | Uganda first. Further phases open on metrics. |
| Development | Scaffolded. See [docs/SUMMARY_REPORT.md](docs/SUMMARY_REPORT.md) for what is built and what is not. |

## Documentation

| File | Purpose |
|------|---------|
| [docs/PRODUCT_PLAN.md](docs/PRODUCT_PLAN.md) | Strategy, problem, pricing hypotheses, metrics |
| [docs/FEATURES.md](docs/FEATURES.md) | Feature set in P0/P1/P2 tiers |
| [docs/TECH_STACK.md](docs/TECH_STACK.md) | Stack, security, schema v2, sync protocol |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Weekly plan, metrics, risks |
| [docs/USER_FLOWS.md](docs/USER_FLOWS.md) | 7 user journeys |
| [docs/LOOPHOLE_ANALYSIS.md](docs/LOOPHOLE_ANALYSIS.md) | The review behind v1.1 |
| [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md) | Repo layout and ownership |
| [docs/NAME_CHECK.md](docs/NAME_CHECK.md) | Name availability research |
| [docs/SUMMARY_REPORT.md](docs/SUMMARY_REPORT.md) | Findings, fixes, build progress |
| [docs/AUDIT_2026-12-08.md](docs/AUDIT_2026-12-08.md) | Uganda research and documentation audit behind v1.3 |

## Quick Start

```
# database and cache (needs Docker)
docker compose up -d db redis

# API
cd backend
python -m venv .venv
.venv/Scripts/activate            # Windows. On macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload     # http://localhost:8000/docs

# web
cd frontend && npm install
npm run dev                                  # http://localhost:3000
```

Sign-in needs the backend running. The web app sends the phone number to the API, so start the database with Docker and then the API, as above, before you open `/login`. Without the API, the public pages (`/`, `/market-board`) still open, but no code is sent and nobody can sign in. The sign-in code is printed in the API console until an SMS provider is set.

With no provider keys set, the API logs SMS to the console, uses a stub deforestation screener and returns placeholder AI results, so the whole flow can be exercised locally.

Everything is hosted on Cloudflare. The web app runs on Workers through `@opennextjs/cloudflare`. The backend runs as its Docker image in a Cloudflare Container, because the Python geometry libraries need CPython. The database is Supabase Postgres with PostGIS. See [docs/TECH_STACK.md](docs/TECH_STACK.md).

## Repository layout

- `frontend/` is the web app: Next.js 16, React 19, Tailwind 4, Dexie for offline storage, and Motion (`motion/react`) for animation.
- `backend/` is the API: FastAPI, SQLAlchemy 2, Alembic.
- `docs/` holds the plans and reports. `data/` holds message templates and agronomy notes.

The full tree is in [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md).

## Design

The design rules are in [frontend/DESIGN.md](frontend/DESIGN.md). In short:

- **Palette:** cream ground and espresso ink, with milk for panels and sand for quiet areas. Three state colours carry meaning: verdigris for proven, ochre for waiting, cherry for refused. The values are tokens in `frontend/src/app/tokens.css`.
- **Layout, "the branch":** a screen is an open cream ground with a line drawing of a coffee branch, and the content hangs from it. Each screen has one filled espresso shape, which is the main thing to do. There are no card grids, and a drawing never touches or covers text.
- **Motion:** things arrive once, in under 300 ms, one after another. Nothing loops, and nothing moves for a person who has asked their device for less motion.
- **Drawings:** the line drawings are in `frontend/src/components/illustrations.tsx`. There are no photographs yet.
