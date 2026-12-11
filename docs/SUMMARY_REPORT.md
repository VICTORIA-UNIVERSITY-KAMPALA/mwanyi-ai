# Mwanyi Ai: Summary Report

**Date:** November 30, 2026. Updated December 8, 2026 with the brand redesign and the v1.3 audit. (D10)

**December 8 update:** the docs are at v1.3 after the Uganda research and documentation audit in [AUDIT_2026-12-08.md](AUDIT_2026-12-08.md). The main changes: build on the government's farm registry instead of competing with it, find out whether exporters must use an approved traceability provider, put buyer tools before farmer tools, correct the coffee conversion and moisture figures, and make the center map opt-in and post-pilot. The open decisions are in [PRODUCT_PLAN.md](PRODUCT_PLAN.md#open-decisions-for-the-founders-v13).
**December 11 update:** an audit of the app against these docs found the buyer-side P0 screens built (farmers and consent, plot capture, intake and receipt, segregated lots, evidence packs, dashboard, price board, admin users and prices). Missing on screen: managing collection centres, Sell Ready, CSV import. The Language switch offered unreviewed Luganda. The farmer-side assistant is now the Coffee Assistant, an all-round coffee helper whose written questions are P1 ([FEATURES.md](FEATURES.md) v1.4); farm sensors are named as future context for it. The biggest gap is unchanged: the app has never run against the real API and database, or on a phone. The owner-by-owner todo list is in [ROADMAP.md](ROADMAP.md#team-todo-list-approved-by-noah-11-dec-2026).
**Branch:** `pilot/audit-brand-scaffold` (merged to `main` on November 30, 2026)
**Covers:** the review of the locked plan, the fixes applied to the docs, the rename from Kafeneio Ai, and what was built.

## 1. Where things stand

| Part | State |
|------|-------|
| Read and review of every doc | Done |
| Loophole analysis | Done. 30 items in [LOOPHOLE_ANALYSIS.md](LOOPHOLE_ANALYSIS.md). |
| Docs amended | Done. Plan, features, stack, roadmap, structure, user flows, README are at v1.1. |
| Brand | Being redesigned. The first brand was withdrawn in December 2026 and its assets removed. The web app runs on plain placeholder tokens until the new brand is ready. |
| Rename to Mwanyi Ai | Done in docs, web and API. The local folder and the GitHub repository (`mwanyi-ai`) are renamed too. |
| App scaffold | Built and unit-tested. **Not yet run end to end**: no database or phone was available in the build environment. |

## 2. Loopholes found and fixes applied

Ten findings changed the plan. The full list with sources is in the analysis.

| # | Finding | Fix applied |
|---|---------|-------------|
| C1 | The plan was built on "mass balance". The EU says mass balance does not satisfy EUDR. | Re-specified as segregated lot tracking. The server refuses conventional coffee in a segregated lot. Weight reconciliation is kept as a loss and fraud check. |
| T1 | AI grading and SMS receipts were "instant", but intake is offline and both need a network. | The clerk's grade and an on-screen receipt code are the record and work offline. SMS and the AI scan run when the phone syncs. AI never changes a payout. |
| P1 | Eight features in 30 days for three builders, with all field work in Christmas week. | P0/P1/P2 tiers, mapping in the field from week 1, a day-18 gate for P1, and the pilot measured on January 16. |
| P2 | The Ugandan exporter does not file the Due Diligence Statement. The EU importer does. | The deliverable is a buyer-ready evidence pack with a read-only link for the importer. Customs-clearance claims removed. |
| R1 | No consent, no data-protection registration, farmer data sent to outside providers. | Consent is recorded before anything is stored. National ID encrypted. Row-level security per organization. Audit log. A pre-launch regulatory checklist. |
| T2 | Schema blocked real cases (one phone per farmer, no tenant isolation, server-made IDs on offline tables). | Schema v2: 11 locked tables amended, 6 added. |
| T3 | SMS sender ID takes two to three weeks to approve. | Day-1 task for JohnPaul. SMS sits behind a provider interface. OTPs are logged until the sender ID is live. |
| P3 | Luganda and Kiswahili do not match the Mbale site, and the sample Kiswahili had errors. | Templates are data with a "reviewed by a native speaker" flag. Unreviewed languages fall back to English. Kiswahili samples removed. |
| P4 | Pricing did not reconcile with the revenue target. | Tiers defined, seasonal billing, per-tonne fee only on tonnes in an evidence pack. All marked as hypotheses. |
| P5 | Phase 3 listed Côte d'Ivoire and Ghana, which are cocoa origins. | Expansion gated on metrics. Coffee origins in sequence. Cocoa listed as a separate option. |

Also fixed: no named deforestation data source (now FAO Whisp behind an interface, labelled risk screening), Mapbox with no offline mode (GPS trace on canvas, no tiles needed), missing EUDR legality pillar (checklist per farmer), no organization admin or importer persona (both added), duplicate migration locations, an unreachable container metric.

## 3. Name and brand

The product was renamed from Kafeneio Ai to **Mwanyi Ai**, from the Luganda word for coffee. Domain: mwanyi.io.

The visual design was redone on 8 December 2026. The rules are in [frontend/DESIGN.md](../frontend/DESIGN.md).

- **Palette:** cream ground and espresso ink, with milk panels and sand for quiet areas. Verdigris means proven, ochre means waiting, cherry means refused.
- **Layout, "the branch":** each screen is an open cream ground with a line drawing of a coffee branch, and the content hangs from it. One filled espresso shape per screen marks the main thing to do. Card grids and split panels were rejected.
- **Motion:** the Motion library (`motion/react`). Things arrive once, in under 300 ms. Nothing loops, and nothing moves when a person asks for less motion.
- **Pictures:** line drawings only (branch, cherries, drying bed, hills, sack). Real photographs do not exist yet.
- The logo and the fonts were still being changed on 8 December 2026, so they are not recorded here.

Two things to know about the name ([NAME_CHECK.md](NAME_CHECK.md)):
- "Mwanyi" is the ordinary word for coffee, so it is weak as a trademark on its own.
- Its best-known brand use is Mwanyi Terimba, the Buganda Kingdom's coffee company. Partners outside Buganda may read the name as Buganda-aligned, and farmers could confuse the SMS sender. SMS templates sign as "Mwanyi Ai" in full for that reason.

Not done: domain purchase, trademark search, social handles.

## 4. What was built

### Backend (`backend`): FastAPI, SQLAlchemy 2, Alembic
- Migration with schema v2, row-level security on every tenant table, an append-only audit log, and immutable evidence packs.
- Routes: OTP sign-in, sync push and pull, farmers and plots, intake, lots, evidence packs and share links, planting, market, admin.
- Business rules as pure functions: geometry validation, stream assignment, segregation guard, remaining weight, out-turn bounds, evidence pack builder, SMS templates, AI with a deterministic fallback.
- With no keys set it logs SMS, uses a stub screener and returns placeholder AI results.

### Web (`frontend`): Next.js 16, Tailwind 4, Dexie, Motion
- Works offline: farmer registration (consent first), walk-the-boundary plot capture with live GPS accuracy and area, intake with on-screen receipt code, plant photo queue.
- Every write goes to its table and a sync outbox in one transaction. Operations carry client UUIDv7 IDs, so replays cannot create duplicates.
- Online: dashboard with plot review queue, lots with allocation and evidence packs, admin, public price board, importer share page.
- Public landing page at `/`, built as open scenes with line drawings. A signed-in person who opens `/` goes straight to the home screen for their role.
- Sign-in needs the backend running (database in Docker, then the API; see the README Quick Start). Without it, only the public pages open.
- Navigation by role, PIN unlock, service worker for the app shell, installable manifest.

### Mapped to the roadmap

| Week | Item | State |
|------|------|-------|
| 1 | Schema and row-level security | Written. Never run against Postgres. |
| 1 | OTP auth, device session | Written. Logic unit-tested. |
| 1 | Offline PWA shell, outbox, sync | Written. Unit-tested. Not tested on a phone. |
| 1 | Farmer registry, consent, plot capture | Written. Geometry unit-tested. GPS capture not field-tested. |
| 2 | Intake, clerk grade, receipt code | Written |
| 2 | SMS receipts | Templates and provider written. Africa's Talking call unverified. |
| 2 | AI defect scan | Stub works. Gemini call unverified. |
| 2 | Deforestation screening | Stub works. Whisp call unverified. |
| 2 | CSV import, org admin | API written. Admin UI covers users and price board. Centers and import have no UI. |
| 3 | Lots, segregation guard, reconciliation | Written. Rules unit-tested. |
| 3 | Evidence pack and importer link | Written. Pack contents unit-tested. |
| 3 | Dashboard | Written |
| 3 | Plant and Cherry Doctor (P1) | Photo queue and result view written. Advice text needs an agronomist's review. |
| 3 | Price board (P1) | Written |
| 3 | Sell Ready ping (P1) | API written. No UI. |
| 4 | Deployment | Dockerfile, compose file and CI written. Never built or run. |

## 5. What was verified, and what was not

**Verified by running it**
- API: 342 unit tests pass, 1 skipped (needs PostGIS). Linter clean.
- Web: 26 unit tests pass. Type-check clean. Linter clean.
- Public pages (`/`, `/market-board`, `/share/[token]`) measured in a browser at 375, 768 and 1280 px wide on 8 December 2026: no drawing touches text, no sideways scroll, text contrast at least 5.4 to 1, one main heading per page, every link and button at least 44 px, nothing moves under reduced motion. The backend was not running, so the price board was measured with no prices and the share page with example data.
- Migration SQL: parsed with the Postgres parser. Syntax only.

**Not verified. Treat as untested until someone runs it.**
- The migration has never run against PostgreSQL or PostGIS.
- No database-backed API route has ever executed.
- The web app has never talked to a running API. The two were written to the same contract and checked by reading, not by running.
- Nothing has been tried on a phone: GPS capture, camera, offline install, storage persistence.
- Whisp, Africa's Talking, Gemini and R2 calls are written against contracts that could not be confirmed. Each is marked `UNVERIFIED` in the code.
- Docker image, compose file and CI workflow have never run.

**Known gaps**
- Background jobs (screening, SMS, AI) run in-process. A restart loses pending jobs.
- No endpoint to enrol an organization and its first admin. It needs a database superuser today.
- No SMS delivery-report callback. No photo read URLs. Sync pull is not paginated.
- No language other than English is reviewed, so the UI offers English only and Luganda receipts fall back to English.
- The consent text is a draft and needs a lawyer.
- No photographs yet. The pages use line drawings. The logo and fonts are still being changed.
- Typed API client generation is not built.

## 6. Decisions waiting for the founders

1. Whether "Mwanyi" is acceptable given the Mwanyi Terimba association, before money is spent on the domain and trademark.
2. Pricing: every figure is a hypothesis until tested with the three pilot partners.
3. Which language the Mbale partner's farmers get receipts in, and who translates.
4. Numbers that were set by judgment and need an expert: out-turn ranges, the grade-disagreement thresholds, the 10 m and 20 m GPS limits, the plot overlap threshold.
5. Whether staff phone numbers must be unique across all organizations. Today they are, so one person cannot work for two.

## 7. Next steps, in order

1. Day-1 items from the roadmap: SMS sender ID, data-protection registration, partner agreements, translators, lawyer review of consent.
2. Stand up PostGIS, run the migration, and fix what breaks. This is the largest unknown.
3. Run the web app against the API and walk the five flows on a real Android phone.
4. Confirm the four external contracts with real keys.
5. Deploy to an EU region and test a restore from backup.
6. Buy the domain. (The repository rename and the merge to `main` are done.)
