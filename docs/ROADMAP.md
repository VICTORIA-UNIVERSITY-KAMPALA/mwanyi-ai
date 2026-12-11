# Mwanyi Ai: Execution Roadmap

**Version 1.3.** Amended December 8, 2026 after the Uganda research and documentation audit; references like (F9) point to [AUDIT_2026-12-08.md](AUDIT_2026-12-08.md). Version 1.1 was amended after the loophole review; references like (P1) point to [LOOPHOLE_ANALYSIS.md](LOOPHOLE_ANALYSIS.md).

## Status on December 8, 2026 (D9)

The week dates below are the original plan and have slipped. Week 1's field milestone (mapper on agents' phones at partner 1) was not reached: the scaffold is written and unit-tested, but it has never run against PostgreSQL or on a phone ([SUMMARY_REPORT.md](SUMMARY_REPORT.md)). The weeks are re-dated once the migration runs against PostGIS. The EUDR applies from December 30, 2026, so the first evidence pack will arrive after enforcement starts; the customers to target are smaller cooperatives, washing stations and mid-size exporters, and EU small operators from June 30, 2027.

## Phase 1: Uganda Beachhead

**Goal:** a 30-day build and field pilot with 3 Ugandan partner organizations, 500+ plots mapped with consent, and one evidence pack for a real segregated lot accepted by an EU buyer's test upload.

**What changed from v1.0 (P1):**
- Mapping starts in the field at the end of Week 1, not in Week 4.
- Scope is tiered. P0 is protected. P1 ships only if P0 is in the field by day 18. P2 is after the pilot.
- Week 4 is Christmas week, so it is stabilization, not first deployment. The pilot is measured on January 16, 2027.

### Team Role Alignment

| Team Member | Role | Ownership |
|-------------|------|-----------|
| **JohnPaul** | Founder | Partnerships, field onboarding, pilot feedback. Plus the non-code critical path below. |
| **Noah** | Core-builder | Offline PWA & Field UX |
| **Eden Kiseka** | Core-builder | Backend, PostGIS & EUDR engine |
| **Saidi** | Core-builder | AI and messaging pipeline, template catalogue |

### Day 1 to 3: non-code critical path (JohnPaul)

These have lead times longer than the build. (T3, R1, P3)

- [ ] Ask MAAIF's coffee department whether exporters must use an approved traceability provider, and what approval takes. Five providers are approved today. (F9)
- [ ] Choose pilot partners that are buying in December and January: Central and Eastern Robusta, and Bugisu Arabica. Masaka and Western Robusta's main season is May to August. (F10)
- [ ] Submit SMS sender ID application through Africa's Talking (two to three weeks)
- [ ] Start Personal Data Protection Office registration
- [ ] Send consent wording and a data processing agreement to a Ugandan lawyer
- [ ] Sign pilot agreement and data processing agreement with each partner
- [ ] Hire native reviewers for Luganda and Lumasaba strings
- [ ] Ask each partner for existing farmer lists (for CSV import) and for one EU buyer contact willing to test a pack
- [ ] Open the data-exchange conversation with MAAIF

### Week 1 (Dec 1 to 7): Foundation and mapper, P0

- [ ] Schema v2 migration: all tables, row-level security
- [ ] FastAPI auth: OTP with rate limits, device session. Logged OTP until the sender ID is live.
- [ ] PWA shell: Serwist, Dexie outbox, sync push and pull, PIN unlock, role navigation
- [ ] `/farmers`: consent, farmer form, walk-the-boundary capture, point capture
- [ ] Server geometry validation, overlap flag
- [ ] **End of week: mapper on agents' phones at partner 1**

### Week 2 (Dec 8 to 14): Intake and receipts, P0

- [ ] `/intake`: form, weights, moisture, clerk grade, on-screen receipt code, offline
- [ ] Receipt stream set on sync. SMS receipt templates in English and Luganda.
- [ ] Deforestation risk screening on sync, review queue
- [ ] AI defect scan after sync, stored as QA
- [ ] CSV import of farmer lists
- [ ] Org admin: users, centers, prices
- [ ] **Mapping running at partners 1 and 2. Intake live at partner 1.**

### Week 3 (Dec 15 to 21): Lots and evidence pack, P0, then P1

- [ ] `/lots`: create lot, allocate receipts and parent lots, segregation guard, weight reconciliation
- [ ] Evidence pack: GeoJSON, chain of custody, screening report, legality, manifest
- [ ] Importer share link
- [ ] `/dashboard`: mapping progress, lots by stream, review queue
- [ ] **Day 18 gate.** If P0 is in the field: build P1 (Plant & Cherry Doctor, price board, centers, Sell Ready in the PWA). If not: P1 moves to January.
- [ ] **All three partners live. First pack sent to an EU buyer for a test upload.**

### Week 4 (Dec 22 to 28): Stabilize

- [ ] No new features. Fix what the field reports.
- [ ] Restore-from-backup test
- [ ] Sync completion and receipt delivery measured
- [ ] Pricing interview with each partner
- [ ] Skeleton support rota over the holiday

### Hypercare (Dec 29 to Jan 16)

- [ ] Reach 500 mapped plots
- [ ] Pilot review against the metrics below
- [ ] Decide P1 and P2 order from field evidence

---

## Months 2 to 6 (Post-Pilot Scale)

### Commercial traction
- [ ] Convert pilot partners to paid plans on seasonal billing (P4)
- [ ] 15+ paying organizations in Uganda
- [ ] ≥5,000 MT traced
- [ ] ≥$7,500 subscription MRR, usage reported separately

### Feature expansion, in order (v1.3, follows the phases in [PRODUCT_PLAN.md](PRODUCT_PLAN.md#phased-build-v13))
- [ ] MAAIF registry import and data exchange, so plots are imported before they are walked
- [ ] Phase 1 buyer utility: moisture and payable weight, out-turn by species, itemized receipts, purchasing ledger, agent price limits and cash float, export-parity calculator
- [ ] P1 items not shipped in the pilot
- [ ] Phase 2: weather and dry-season alerts by SMS; agents' plant photos labelled by an agronomist to build the Ugandan training set
- [ ] Phase 3: Plant & Cherry Doctor retrained on Ugandan photos, quality coach, opt-in center map, Sell Ready by SMS
- [ ] WhatsApp and inbound SMS, once business verification and a shortcode are in place
- [ ] Dry-mill out-turn analytics
- [ ] Mobile money bulk disbursement
- [ ] Bluetooth scale and moisture meter integrations, only when a paying customer asks

### Farmer impact
- [ ] ≥40% of registered farmers have received an SMS receipt
- [ ] Measured change in moisture and defect rejections against each mill's baseline

---

## Success Metrics

### Pilot proof (measured January 16, 2027)

| Metric | Target |
|--------|--------|
| Active Ugandan buying organizations | 3 |
| Plots mapped with valid geometry and recorded consent | ≥500 |
| Evidence pack for a real segregated lot, validated against the EU file description and loaded by one EU buyer in the acceptance environment | ≥1 |
| Full 19.2 MT container pack | Stretch |
| Planting hub sessions | ≥50 |

### Operational speed and reliability

| Metric | Target |
|--------|--------|
| Median offline intake logging time | <30 seconds |
| Offline records synced within 24 hours of regaining network | ≥99% |
| Receipts lost | 0 |
| SMS receipts delivered, of those with a phone number | ≥95% |

### Months 2 to 6

| Metric | Target |
|--------|--------|
| Paying organizations | 15+ |
| MT traced | ≥5,000 |
| Subscription MRR | ≥$7,500 |
| Farmers who have received an SMS receipt | ≥40% of registered |

---

## Risk & Mitigation

| Risk | Mitigation |
|------|-----------|
| **No connectivity at buying centers** | Offline-first storage with client UUIDv7 IDs, idempotent sync, persistent-storage request, visible unsynced count |
| **AI and SMS unavailable offline** (T1) | Clerk grade and on-screen receipt are the record. SMS and AI run on sync. |
| **Inaccurate polygons** | Averaged GPS, accuracy stored, warn above 10 m, refuse above 20 m, server validation and overlap flag |
| **Unmapped coffee in an EU lot** (C1) | Server-enforced segregation guard. Conventional is permanent. |
| **Sender ID not approved in time** (T3) | Applied day 1. Logged OTP and admin-issued enrolment codes meanwhile. Provider interface allows a swap. |
| **Scope overrun** (P1) | P0/P1/P2 tiers and a day 18 gate |
| **Partner staff unavailable in peak season and over Christmas** | Mapping starts Week 1. Hypercare to January 16. |
| **Receipts in the wrong language or with errors** (P3) | Template catalogue with native review flag. Unreviewed languages are not sent. |
| **Wrong AI advice** (T8) | Advisory label, confidence threshold, approved-products list |
| **Farmer data misuse or breach** (R1) | Consent records, row-level security, encryption of national ID, audit log, processing agreements |
| **Side-selling concerns** (C5) | In the pilot, centers are visible only to their own organization's staff. After the pilot, a center appears on the public map only if its organization opts in. The public board shows no organization names. (D4) |
| **Exporters must use an approved traceability provider** (F9) | Ask MAAIF on day 1. Apply for approval or partner with an approved provider before the first paid pack. |
| **Government registry makes mapping free** (F9) | Import MAAIF plots first. Sell the transaction layer: buying, receipts, lots, evidence packs. |
| **Buyers reject a public price map** | Opt-in listing only. Marketplace waits until about 50 buyers use the app daily. |
| **Scope overrun after the pilot** | One phase at a time. Nothing starts until the phase before it is in daily use. |
| **Model retirement** (T8) | Model IDs in configuration. Deprecation page checked before go-live. |
| **National registry overlap** (P8) | MAAIF number stored, CSV import, positioned as the commercial layer |

## Geographic Expansion

Gated on metrics, not months. See [PRODUCT_PLAN.md](PRODUCT_PLAN.md#geographic-expansion-roadmap-p5).

| Phase | Region | Gate |
|-------|--------|------|
| Phase 2 | Rwanda, Tanzania, then Kenya | 10 paying Ugandan organizations and one renewal |
| Phase 3 | Ethiopia, Burundi, DRC | Two Phase 2 countries live |
| Option | Cocoa in Côte d'Ivoire and Ghana | Separate decision |
| Phase 4 | Vietnam, Colombia, Honduras | Phase 3 live |

## In progress: the "feel" pass (frontend, started 10 Dec 2026)

Handover note so another agent can continue. The owner (Noah) approved all 12 items below "in order" after a
study of the sites in `docs/design_base.md`, plus a new navigation idea. Branch: `feat/outbox-order-and-imagery`.
Rules still hold: frontend/DESIGN.md (colour only states facts, nothing glows or loops, verdigris = proven),
plain `<img>`, no em dashes or emoji in copy, commit only when asked.

### Done (steps 1 to 6 committed with this note and not yet checked in the browser; step 7 checked; steps 8 to 11 built on `mark52/photos`, which has that branch merged in, and not committed)
1. **Spring press.** `globals.css` "Every press is answered": buttons, `[role=button]`, summary and dock links squeeze
   to `scale: 0.97` and spring back (`--ease-spring`, `--t-spring` in `app/tokens.css`). Text links still sink 1 px.
2. **Grow from what was pressed.** `src/lib/grow.ts` (View Transitions, falls back to an instant change).
   Element opened carries `data-grow`. Wired in Lots: row to LotDetail, "New lot" panel to NewLot, and back.
   CSS at "Opening out of what was pressed" in `globals.css`.
3. **Lists settle.** `src/components/settle.ts` (`useSettle`, @formkit/auto-animate, 160 ms, added to package.json).
   On Lots list, LotDetail lists, Dashboard queue, Farmers list, Buy "Farmers found".
4. **Receipt saved = the win.** Buy (`app/(app)/intake/page.tsx`): the slip prints out of a slot (`.rc-print`),
   then a round verdigris SAVED stamp lands (`.rc-stamp`) and `stampLanded()` (`src/lib/stamp.ts`) vibrates
   [14, 50, 22] and plays a synthesized thud only if sounds are on. Toggle: menu row "Sound when a receipt is saved".
5. **Paper ground.** `tokens.css`: background `#f2ece0` (was cream `#f6ecd9`), card `#fffaf2`, stone `#e7dfcf`;
   manifest updated. Grain now also on full screens (`.shell-main > .full::after`). Landing, icon and OG image
   still use the old cream on purpose; decide with the owner whether to align them.
6. **Details line, filter counts, exact verbs (mostly done).** `CountChips` in `components/ui.tsx`. Farmers: All /
   Not sent / No plot / EU ready with counts. Lots: All / Open / Closed / Shipped with counts, and a mono details
   line under each lot code. Vague buttons renamed ("Remove this photo", "Stop walking, keep nothing",
   "Load the lots again", "Close the menu" ...). Typecheck passes.
7. **Place and time in the top chip** (done in a second commit, checked in the browser at 375 and desktop).
   `TopChip` in `components/app-shell.tsx` now ends with a thin divider, then `session.orgName` (hidden below
   768 px, truncated at 10rem) and the local time as `<time>` using the existing `CLOCK` formatter (24 h,
   en-UG). `useMinute()` in the same file re-renders on each minute boundary, not every second. No dot between
   name and time: space and the divider separate them. The aria-label now also reads the centre and time.
   Tip for browser checks: seed `mwanyi.session` with a real role (`buying_agent`, not an invented one, or
   `shellNavFor` throws) and set `mwanyi.unlockedAt` to `Date.now()` to skip the PIN screen.

8. **Farmer combobox on Buy** (done 10 Dec, not committed). Built by hand on the existing search list, no new
   package: WAI-ARIA 1.2 editable combobox with a listbox. Rules in `src/lib/combobox.ts` (tested), field in
   `app/(app)/intake/page.tsx`. Focus stays in the field; arrows mark a row and wrap, Home/End once a row is
   marked, Enter takes the marked or the only row, Escape closes then empties. The list lies in the page under
   the field. A status line gives a screen reader the count. `[role="option"]` joined the press rules, and
   `.min-tap` and the marked-row rule are new in `globals.css`. The receipt panel got no printer beyond step 4;
   only its reduced-motion wait was removed. Checked by its builder in a browser at 375x812, 1280x800 and
   320x568. Not verified: a real phone keyboard, a screen reader, the owner's eye.
9. **Keep input on error, warn before leaving** (done 10 Dec, not committed). `components/leave-guard.tsx`
   (`useLeaveGuard`, `askToLeave`, `guardLinks`, `LeaveDialog`) and the link rule in `src/lib/leave.ts` (tested).
   Wired into Buy and Register. Links inside the shell are caught by `onClickCapture={guardLinks}` on the frame
   in `app-shell.tsx` and need nothing of their own; a button that navigates must call `askToLeave` first.
   Browser Back is held by one added history entry and asks through the same pop-up (added after review).
   Reload and tab close ask through the browser's own box. Register now shows a refused panel on a failed save
   and refuses Save during a plot capture; no field lost its value on an error before or after. Not covered: a
   jump of more than one history step, a second step back while the question is open, the PIN lock, a session
   that runs out. Not verified: the Android back gesture on a real phone, Safari and Firefox.
10. **Navigation centres the selected page** (done 10 Dec, not committed). The dock is a dial: ring rules in
    `src/lib/dial.ts` (tested), `Dock` in `components/app-shell.tsx`, the block "The dock is a dial" in
    `globals.css`. Not built with Motion `layout` as this note first said: the frame is scaled with CSS zoom,
    Motion measures in scaled px and moves in unscaled px, so the turn is done by hand from `offsetLeft` with
    `element.animate`, using `--t-spring` and `--ease-spring`. An item that leaves one end fades in at the
    other. No animation with reduced motion. The last dial state lives outside React, so the dock still turns
    across Prices, which mounts its own shell. After review, `reading-flow: flex-visual` went on the `nav` as
    an inline style (the CSS build drops it from `globals.css`), and Buy step 1 keeps the one-page frame on an
    upright tablet. Checked by its builder at 375x812, 768x1024, 1280x800, 1440x900 and 320x568 for
    `buying_agent` and `org_admin`. Known: at 375 on field home the pill sits about 4 px left of centre; at 320
    the words stand close. Not verified: the other three roles, Tab order outside Chromium, and the owner has
    not felt it yet, which is what the owner asked for.
    **On the icon dock (merged 10 Dec).** The owner's icon dock (commits 2cc1977, 4ab5d87, 50aafcf) came in after
    the dial was built, and the dial now stands on those items, as their note asked: each place is a Lucide icon
    (`NAV_ICON`) whose name opens on hover or keyboard focus, Home is a house icon, and from 1024 px the icons go
    and every name shows. What the dial changes: the filled pill is the page you are on, in the middle, with its
    name open; Home is filled only when it is the middle. One block in `globals.css`, "The dock", holds both.
    Names do not animate open during a turn (`data-turning`), so the places are measured once.
11. **DESIGN.md** (done 10 Dec, not committed). New section 0 "Tokens at a glance", section 7 "Motion" rewritten
    with the numbers read from the code, "Lists", "The saved receipt", "Sound", "Leaving a half-filled form"
    and "A field that searches a list" in section 4, the Navigation bullets rewritten for the dial, "The
    ground is paper" in section 2, and section 12 "Known gaps" (33 lines). Lines that contradicted the code
    were corrected (focus offset, field height, body size, grain, the dock's row, the top chip, the press).
    "Images" and every line about photographs were left alone. Not verified: nothing in it was checked in a
    browser for this step; the contrast figures are arithmetic on the hex values, and three DESIGN.md lines
    now follow the code where nobody ruled (Known gaps 26).

### Still to do
12. **Check and ship** (the lead's): run `npx tsc --noEmit`, `npx eslint src`, `npx vitest run` in `frontend/`; check phone
    375x812, tablet 768, desktop 1280 and 1440 in the browser (sign in by seeding `mwanyi.session` in
    localStorage as done before); confirm nothing overlaps the dock; then commit and push. Deploy to Cloudflare
    only when the owner asks: `$env:NEXT_PUBLIC_SITE_URL="https://mwanyi-ai.noahdevsug.workers.dev"; npm run deploy`.

### Overlap check (added 10 Dec 2026)
`npm run check:overlaps` in `frontend/` (dev server running) opens every signed-in page for a buying agent and
an org admin at 360, 375, 414, 768, 1024, 1280 and 1440 wide, and fails if the top chip or the dock covers
anything, a photo stands outside its panel, or two controls overlap. It first plants a clash and exits 2 if it
cannot see it, so "no clashes" is never a blind result. Run it before every deploy. In-app panel photos take
`fit` (`components/photo.tsx`): they are left out when their panel has no room, on any screen.

### Not verified yet
Steps 1 to 6 have not been looked at in the browser. In particular check: the grow transition on Lots, the
stamp position on the saved receipt (centre panel is now `relative`), the grain not lowering text contrast, and
CountChips wrapping on a phone (by reading they do not wrap: the row slides sideways). Steps 8 to 10 were each
checked by their builder only. The full list of what is open is `frontend/DESIGN.md`, section 12.

## In progress: menu, Settings, light and dark (frontend, 10 Dec 2026)

Handover note. The owner asked for the menu behind the top chip to be put right, a Settings screen, and a light
and dark choice, and said "Yes, build it". Built on `mark52/photos` by four builders in one worktree. Not
committed. Nothing in `backend/` was touched. No browser, no build and no server was used: another process held
port 3000. Checks at the end, from `frontend/`: `npx tsc --noEmit` passes, `npx eslint src` passes,
`npx vitest run` passes with 87 tests (after the review fixes of the same day).

Owner decisions this work follows: the default look is Light. Three choices: "Light", "Dark", "Same as this
phone". The look and the sound are kept per phone. The public landing page stays light always. The menu has one
"Settings" row and no quick switch. The sound switch moved from the menu to Settings. Settings is built like
Admin. Left out of this version: clear this phone, the language of the app, lock now, the app version, changing
a mobile number.

### Done
1. **The menu says only what is true.** One rule for the chip word and every line in the menu:
   `src/lib/sync-state.ts` (tested). "All sent" is said only after a sync has finished on this phone. A phone
   where none has says "Nothing waiting" (it was "Server not reached" until the review). A demo sign-in says "Demo. Nothing is sent." and `run()` in
   `src/lib/sync.ts` no longer calls the server for it. A failed sync keeps its reason in Dexie meta
   (`lastSyncError`) and the menu shows it.
2. **Records sent back can be sent again.** The menu lists up to three with the server's reason and offers
   "Send again" (`retryRejected()` in `src/lib/sync.ts`). The answer to the press is a line under the button.
3. **The menu in order:** on this phone, notes from the server, the person (role in plain words), "Settings"
   and the extra pages, "Sign out", "Close the menu". The sound switch is gone from it. First focus is the
   sheet itself. A press on the padding no longer closes it (`.pop-in`).
4. **Pop-up size under zoom.** `.pop` divides its width and height limits by `--fit` (`globals.css`).
5. **Light and dark.** `src/lib/theme.ts` (rule, store and the head script, tested), `src/components/theme.tsx`
   (`ThemeKeeper`, `useTheme`), `src/app/layout.tsx` (script in the head, `suppressHydrationWarning`). Class
   `dark` on `<html>`. `tokens.css`: light on `:root, .light`, `color-scheme` on both. No token value changed.
6. **Dark fixes found by reading.** The dock on a dark page is roast with a hairline. The hover of a priority
   panel that is a link reads on cream. Fields, field errors and a destructive button read on the priority
   panel and the pop-up in both looks. The grain in dark is a cream tile.
7. **The landing page stays light.** Root is `lp-page light` with its own ground (`landing.css`).
8. **Settings at `/settings`,** every role (`src/app/(app)/settings/`, rules in `src/lib/settings.ts`, tested).
   Four sections: Look, You, This phone, Sign out. You reads `GET /v1/auth/me` and keeps it with
   `patchSession` (`src/lib/session.ts`), which does not reset the lock clock. An admin can save their own
   name with `PATCH /v1/admin/users/{own id}`. This phone holds the sound switch and "Change the PIN".
9. **Shared parts.** `components/side.tsx` (moved out of Admin, unchanged), `components/sign-out.tsx` (the
   sign-out question, used by the menu and by Settings), `Chips` got a `radio` prop.
10. **Service worker.** `public/sw.js`: `/settings` added to the stored pages, version v5. `robots.ts` keeps
    `/settings` out.
11. **Documents.** `frontend/DESIGN.md`: the menu, "Settings", "Light and dark", the pop-up, the dock in dark,
    the importer page line, the 960 px layout row, and Known gaps 34 to 52. New file
    `docs/BACKEND_REQUEST_PROFILE.md`. Step 4 of the feel pass above says the sound toggle is a menu row: it is
    now in Settings.

### Still to do
12. **Look at it.** Nobody has seen any of this. Walk every screen in dark at 375, 768 and 1280 before the
    choice is shown to users. Open the menu at 430, 768 and 1280. Open Settings on a phone 375 by 667, with the
    keyboard up, as an admin and as a buying agent.
13. **Run it against a server:** `GET /v1/auth/me`, the admin name save, a sync that fails with 401.
14. **Make a production build** and check the first paint in dark, and `/settings` offline.
15. **Send `docs/BACKEND_REQUEST_PROFILE.md`** to the backend owner. Until `PATCH /v1/auth/me` exists, only an
    admin can change a name, and nobody can change a mobile number.
16. **Commit** when the owner asks.

### Not verified
- No dark screen was seen by a person. All contrast figures are arithmetic on hex values.
- No flash on first paint, no hydration warning, and the class staying through page moves: not checked.
- The pop-up size under zoom: arithmetic only.
- Settings on a small phone: arithmetic only, about 298 px for the centre at 375 by 667. A tall form would be
  cut off, not scrolled.
- Arrow keys and screen reader output on the radio chips, first focus in the menu, focus on the section title.
- Every server call. Field names come from reading the backend.
- The service worker. It registers in production only.

### Known faults left in
- "Sign in again" (menu and Settings) led nowhere. Put right in the review: the links go to
  `/login?again=1` and the login page lets that through. Not run.
- "Sign out" on the PIN lock does not ask about records still on this phone.
- The PIN gate takes the page off the screen when it closes, so a half-filled form is lost
  (`frontend/DESIGN.md`, gap 54). The wide panel radius and leaf never apply (gap 53).
- Sign out leaves the records, the outbox, `lastSyncAt`, `lastSyncError`, `pullCursor`, the stored PIN, the
  look and the sound on the phone. A second person sees the first person's "last reached" time, pulls from the
  first person's cursor, and sends the first person's waiting records under their own sign-in.
- `src/lib/api.ts` has no general handling of a 401.
- The full list is `frontend/DESIGN.md`, section 12, gaps 34 to 52.

---

## Team todo list (approved by Noah, 11 Dec 2026)

Comes from the 11 Dec audit of the app against these docs. The two sides, in order: **buyers and exporters
first, farmers second.** The Coffee Assistant (`/planting`) is an all-round coffee helper, not only a photo
checker; its written questions are now P1 in the pilot (`FEATURES.md` v1.4, section B). Tick items here as they
land and add the commit.

### Noah (frontend)
The full audit of what is built and the plan for the rest is the next section, "Frontend audit and plan".
Short form, in order:
- [x] Language switch in the menu: hidden until a language other than English is reviewed (`i18n.ts`, `reviewed`).
- [x] Assistant: written questions sent through the outbox, tied to a farmer and plot, with quick topics.
      Answers show when the server has them; Saidi and Eden still need to answer `agronomy_copilot` sessions.
- [x] Every dropdown styled (app chevron, dark mode, styled list with a mouse, phone's own picker on touch).
- [ ] Screens for what the server already does: add a collection centre, CSV import, Sell Ready, revoke a buyer
      link, put a lot into a lot, the lot chain, a farmer's own page.
- [ ] Walk every flow on a real Android phone against the real API, with Eden.

### Saidi (AI and messages)
- [ ] Assistant brain: answer written questions on every topic in `FEATURES.md` section B, English first.
      Advisory only, confidence check, approved chemicals list, no farmer name or phone sent to the provider.
- [ ] Context for answers: the farmer's receipts and deductions, posted and indicative prices, the plot forecast.
- [ ] Confirm the Gemini and Africa's Talking calls with real keys (both marked `UNVERIFIED`).
- [ ] Luganda receipt and Assistant text, ready for native-speaker review.

### Eden (API and database)
- [ ] Run the migration on real PostGIS and fix what breaks. The largest unknown.
- [ ] Assistant answers: the app now sends written questions through `/v1/sync/push` as `planting_session` with
      `feature_type: "agronomy_copilot"` and `user_prompt` (words sent with a photo ride on the photo check). The
      server stores them (`handle_planting`) but queues no job for them. Add a job that answers them with Saidi's
      model and fills `ai_recommendation`; the app already pulls answers from `GET /v1/planting/sessions`.
- [ ] Collection centres: adding one exists (`POST /v1/admin/centers`); editing and switching one off do not.
- [ ] `PATCH /v1/auth/me` (`docs/BACKEND_REQUEST_PROFILE.md`) and enrolling a new organisation.
- [ ] Point the live site at the real API instead of demo mode.

### JohnPaul (founder)
- [ ] The partner agronomist writes the approved chemicals list and reviews the Assistant's advice.
- [ ] Find a Luganda reviewer, and Lumasaba for the Mbale partner.
- [ ] Collect 30 to 50 real questions from agents and farmers at the pilot partners, to test the Assistant.
- [ ] Day-1 items still open: SMS sender ID, data-protection registration, lawyer review of the consent text.

### Later (not in the pilot)
- [ ] Farm sensors (soil moisture and nutrients, small weather stations) feeding the Assistant, so advice fits
      each farm. Provider interface, no vendor chosen. Built only when a paying customer asks.

---

## Frontend audit and plan (Noah, 11 Dec 2026)

Everything built on the frontend, checked against `FEATURES.md` v1.4 and the backend routes, from the biggest
finding to the smallest. Then the plan for the rest, in order. Tick lines as they close and add the commit.

### How it was checked
- `npx tsc --noEmit`, `npx eslint src`: clean. `npx vitest run`: 87 tests pass.
- `npm run check:overlaps`: no clashes on any page at 360, 375, 414, 768, 1024, 1280 and 1440 wide, for a buying
  agent and an org admin.
- Field home, Buy, Register, Assistant and Settings opened in a browser in demo mode: no console errors.
- Every page and `src/lib` read against the spec. Every backend router read for routes the app does not use.
- Not checked: a real phone, a real server, dark mode by eye, a screen reader. Those are in the plan.

### What is built and matches the spec
Sign-in by phone code, PIN lock, role navigation (matches the table in `FEATURES.md`), offline outbox and sync
with retry and "sent back" records. Register a farmer: consent first, language, MAAIF number, land tenure,
labour declaration, walk-the-boundary plot with averaged GPS, accuracy warning and refusal, point only under
4 ha. Buy: farmer search, coffee form, gross and net weight with deduction reason, moisture, clerk grade, price,
on-screen receipt with code, "conventional" shown at once, sample photo. Lots: create, allocate receipts, close
with output weight, issue and download evidence packs, make a buyer link. Today (dashboard): lots and the plot
review queue with a decision and note. Admin: add and switch off people, publish indicative prices. Prices
(public), the importer's share page, Settings, light and dark, the landing page, photo credits.

### Findings, biggest first

**1. Blocks the pilot**
1. The app has never talked to the real API. Every server call (sign-in, sync, lots, packs, review, admin) is
   written from a reading of the backend. Needs Eden's database up first.
2. Nothing has been tried on a phone: GPS walk, camera, install, offline start, storage kept by the browser,
   the Android back gesture.
3. Almost every word on screen is written straight into the page in English. Only about 27 strings go through
   `t()` in `src/lib/i18n.ts`. Luganda and Lumasaba cannot be switched on until the rest are moved there. This is
   the largest frontend job left.

**2. The Assistant is not yet the all-round helper**
4. Written questions are kept on the phone only (`meta.assistantQuestions`). They never enter the outbox, so
   they can never be answered, even once the server can.
5. A question or photo is not tied to a farmer or plot (`farmerId: null`, `plotId: null`). Without that the
   Assistant cannot use the farmer's receipts, deductions or forecast.
6. Words and a photo sent together become two separate items; the words are not attached to the photo check.
7. Quick starts are three ("Is my cherry ready?", "Drying in rain", "Why a grade cut?") plus "Check a plant".
   They should be the five topics: Prices, Drying, Sick plant, Selling, Quality.
8. The reply to every written question is the fixed "I can't answer written questions yet". Needs the real
   answer, its sources ("From your last 3 deliveries"), and a clear waiting state.
9. Only buying agents and agronomists can open it. Whether managers should have it is not decided.

**3. The server can already do it, the app has no screen**
10. Add a collection centre (`POST /v1/admin/centers`). Admin reads centres but cannot add one.
11. CSV import of farmers and plots (`POST /v1/farmers/import`).
12. Sell Ready pings (`GET/POST/PATCH /v1/market/pings`): raise, list, schedule, collect, cancel.
13. Revoke a buyer link (`DELETE /v1/lots/packs/{id}/share`). A link can be made, never taken back.
14. Put a lot into a lot (`parent_lot_id` on allocations). Today only receipts go into a lot, so the chain
    collection batch, washing lot, dry mill lot, export container cannot be built from the app.
15. The lot chain (`GET /v1/lots/{id}/lineage`) is never shown.
16. A farmer's own page (`GET /v1/farmers/{id}`, `/plots`, `POST /consent`): their plots, consent, receipts,
    record consent again, ask for screening again (`POST /plots/{id}/screen`).

**4. Missing in both**
17. Receipt history: no way to find or show a past receipt again, or to see if its SMS was sent.
18. National ID (optional, encrypted at rest in the spec) is not asked for on Register.
19. Admin "see unsynced devices and message delivery" (feature 9) has no screen and no route.
20. Editing and switching off a collection centre (no route yet; Eden).

**5. Sign-in and data on a shared phone** (`frontend/DESIGN.md` section 12)
21. Sign out leaves every record, the outbox, the sync cursor and the PIN on the phone; the next person sends
    the first person's waiting records under their own sign-in (gap 47).
22. A 401 from the server is not handled in one place (gap 45). A person switched off stays signed in.
23. The PIN lock takes the page away and a half-filled form is lost (gap 54).
24. "Sign out" on the PIN lock does not ask about waiting records (gap 44).

**6. Built but never seen**
25. Dark mode on every screen, the menu, Settings, the feel pass steps 1 to 6, grain contrast
    (`DESIGN.md` gaps 1 to 3 and 34 to 40).
26. The service worker and offline start in a production build (gap 37).
27. Screen reader output for the radio chips, the combobox and the menu (gaps 38, 40).

**7. Against `frontend/DESIGN.md`**
28. Two things loop: the loading hairline and the button spinner (gap 11).
29. Full pills where chips should be 8 px: filter chips, the PIN lockup, the Assistant's quick starts and tags
    (gaps 4 and 6). Filter chips slide sideways without a sign on a phone (gap 5).
30. Chips about 42 px tall on a 375 px phone, under the 44 px target (gap 7).
31. A gradient mask on the Assistant's conversation (gap 12).
32. Durations, hex colours and radii written outside the tokens; `--t-arrive` defined nowhere; the wide
    panel radius and leaf never apply (gaps 15 to 19 and 53).

**8. Small things**
33. Middle dot in copy on the Assistant: "Photo · 14:05" (`planting/page.tsx`, the meta line). The landing
    stamps also use middle dots ("PLOT WALKED · CONSENT GIVEN", "Kiboko · FAQ"); decide if stamp art counts.
34. The tab title of Register is "Register a farmer" with no "| Mwanyi Ai": the Farmers layout sets a plain
    title, so the template from the root does not reach it.
35. Dates and times on the Assistant are English only (`en-UG` formatters, "Today", "Yesterday").
36. Role names written twice (`i18n.ts` and Admin's `ROLE_LABEL`); `sync.rejected` unused (gap 49).
37. Stale comments in code (gap 33).
38. The Assistant's waiting card says "Answers when this phone has network" even when the phone is online and
    the server is the problem.

### UX audit: what is best for the people using it (11 Dec 2026)

The owner asked for the UI to be judged by what is best for the user, against researched principles. Sources:
GSMA AgriTech UX Design Guidebook (Oct 2025) and its accelerator lessons; Google Open Health Stack "Design
guidelines for offline and sync"; Principles for Digital Development, "Design with people"; UNDP digital
standards; Google research on design for emerging markets; field-workforce and outdoor-use design guides; the
Farmer.Chat papers (Digital Green, arXiv 2409.08916) and the AIEP advisory report (arXiv 2601.11537). Numbers
from vendor guides are starting points, to be checked on real phones with real users.

| Principle (source) | Where the app stands | What to do |
|---|---|---|
| Few features per screen; long onboarding and too many choices lose low-literacy users (GSMA) | Field home has four places and one filled "Buy". Register is one page of five panels; Admin and Lots have several states | Keep one main action per screen. Test Register with a real agent: if it is slow, split it into steps with the progress shown |
| Agents carry trust and onboarding in low-literacy settings (GSMA, Farmer.Chat) | Farmers reach everything through the agent, which matches | Keep it. The Assistant's answers go to the agent first in the pilot; the agent can read them out |
| A persistent sync status; offline must not look like an error; report failure as failure (Google OHS) | The top chip always shows the state in words and colour; "waiting" is ochre, not cherry; sent-back records are listed | Good. Add "View what is waiting" (the list of waiting records), not only a count |
| "Retry now" and no silent failure (field sync guides) | "Send now" in the menu; every save says what happened | Good. Show the time of the last success on Buy itself after a receipt |
| Conflicts said plainly (Field Service docs) | Server refusals show the server's words (`DESIGN.md` gap 42) | Rewrite server reasons into clerk words, with what to do next |
| Contrast above 7:1 for critical things in sunlight; no gradients or shadows on text (outdoor guides) | Lowest pair ochre on sand 4.8:1; grain lies over words on hubs; a gradient mask on the Assistant | Raise receipt figures, weights, prices and state words to 7:1. Keep grain off text. Remove the mask. Test outdoors at midday |
| Touch targets 48 px or more; bigger in rough field use; tap over swipe (Material, field guides) | 44 px target, chips about 42 px on a 375 px phone; the dock turns but every action is a tap | Move the floor to 48 px for chips, rows and the dock. Keep everything tap-only |
| Low literacy: pictures and icons beside words, not heavy text (UNDP) | Icons on the dock below 1024 px; drawings and photos on panels; long sentences in notes and errors | Short sentences on Buy and Register; an icon for each coffee form and grade; read the receipt total in the largest type |
| Local language first; translation is the hardest part (Farmer.Chat, GSMA) | Nearly all words written in English inside pages | Move every string to `i18n.ts`, then review Luganda with native speakers before it is switched on |
| Low data and low-end phones (Google research) | Photos shrunk to 1280 px JPEG before storing; app shell cached | Measure the first load on a cheap Android on 3G; keep the JS for Buy small; never block Buy on a network call |
| AI advice: say how sure it is, where it came from, and send people to a human when unsure (Farmer.Chat, AIEP, T8) | Photo answers show "% sure" and "Ask the agronomist"; written questions are not answered yet | Show sources on every answer; agronomist review of a sample each week; a "this was wrong" button that the agronomist sees |
| Design with the users, observe real use early (Digital Principles, UNDP) | Nothing has been tried with an agent or a farmer | Before 30 Dec: watch two agents buy and register on their own phones; write down every stop and question |
| Feedback for every action, physical where it helps (field guides) | Press answers in under 300 ms, the saved stamp, vibration and an optional sound | Good. Vibration only on save and refusal, so it keeps meaning |

Three to do first, for the pilot: (1) watch real agents use Buy and Register, (2) 48 px targets and 7:1 on the
figures that decide money, (3) the list of waiting records with plain reasons.

### Splitting the app into two sides (owner's question, 11 Dec 2026)

The two sides are buyers and exporters (first) and farmers (second). Three ways to build that:

| | One app, by role (today) | One codebase, two front doors | Two separate apps |
|---|---|---|---|
| What it is | Everyone signs in to the same app; the role decides the screens | Same project and API; a buyer app and a farmer app with their own start page, install icon and sign-in | Two projects, two deploys |
| Work for one frontend builder | Least | A little more | About double |
| Farmer side feels made for farmers | Hard: it sits inside a buyer tool | Yes: Luganda first, few screens, big type | Yes |
| Shared parts (Assistant, prices, design) | Shared | Shared | Copied or a shared package to keep in step |
| Risk of a farmer seeing buyer data | Kept apart by role only | Kept apart by role and by app | Kept apart by app |

Problems a split brings:
- A farmer can be registered with more than one buyer. Their records belong to each buyer's organisation under
  consent. A farmer app needs its own identity across organisations, which the server does not have.
- Most pilot farmers have no app at all: they get SMS. A farmer app helps only those with smartphones.
- Two apps means two sets of releases, two install prompts, two places for bugs, with one frontend builder.
- The name: farmers may confuse two Mwanyi apps, and the Mwanyi Terimba association (`NAME_CHECK.md`) doubles.

What a split gives:
- Each side gets a simpler app made for it. The buyer app stays a work tool; the farmer app can be Luganda
  first, offline, with the Assistant, prices, receipts and, later, sensor readings at its centre.
- Clearer trust: farmers see an app that is theirs, not their buyer's.

**Recommendation: do not split now. Build for "two front doors" later.**
- In the pilot farmers do not sign in (`FEATURES.md`, home screens), so there is no farmer app to split off.
- Keep one codebase. Put farmer-facing pages in their own route group when the first one is built, keep the
  Assistant, prices and design parts shared, and give the farmer side its own start page and manifest then.
- Decide the split when farmers start signing in (after the pilot), with a gate such as: the server has a farmer
  identity across organisations, and partners report enough farmers with smartphones asking for it.

### Plan for the rest, in order

**Now, before the pilot (target 30 Dec 2026)**
1. [x] Hide unreviewed languages from the menu's Language switch.
2. [x] Small things 33 to 38 (one sitting). 33, 34, 35 (day labels), 36, 37 and 38 done 11 Dec 2026. The landing
       stamps' middle dots are left for the owner to rule on.
2a. [ ] UX first three (UX audit above): watch two agents use Buy and Register, 48 px targets and 7:1 on money
        figures, the list of waiting records with plain reasons.
3. [x] (11 Dec 2026, except sources on the answer card, which need the server) Assistant: questions through the outbox as a new outbox kind, tied to a farmer and plot (a farmer
       picker like Buy's), words attached to a photo, the five quick topics, a waiting state that tells offline
       from server trouble, and the answer card ready for sources. Agree the operation shape with Eden and Saidi.
4. [ ] Screens for what the server already does: add a collection centre (10), revoke a buyer link (13), lot into
       lot (14), the lot chain (15), Sell Ready (12), CSV import (11), a farmer's own page (16).
5. [ ] Receipt history with "SMS sent / not yet" per receipt (17).
6. [ ] One place for a 401: sign the person out of the server side, keep their records, say so (22, 24).
7. [ ] Decide with the owner what sign out does to records on a shared phone (21), then build it.
8. [ ] With Eden: run against the real API, then walk all five flows on a real Android phone (1, 2).
9. [ ] Look at every screen in dark and light at 375, 768 and 1280 (25), and a production build offline (26).

**Pilot weeks (to 16 Jan 2027)**
10. [ ] Move every string into `i18n.ts` (3). Then Luganda can be switched on screen by screen once reviewed.
11. [ ] National ID on Register, encrypted by the server (18).
12. [ ] Keep the page under the PIN lock (23).
13. [ ] Design rule fixes 28 to 32 (pills to 8 px chips, 44 px targets, tokens, no loops, no gradient).
14. [ ] Screen reader pass (27).
15. [ ] Admin: unsynced devices and message delivery, once Eden has a route (19); edit a centre (20).

**After the pilot**
16. [ ] Pricing and ledger screens (`FEATURES.md` 10 to 14): moisture and payable weight, out-turn, export parity,
        itemised receipt, buyer ledger.
17. [ ] Farmer side behind its own front door, if the split gate above is met: Assistant, prices, own receipts,
        verified centre map, weather alerts.
18. [ ] Farm sensor readings in the Assistant and on the farmer's plot, once a provider is chosen.
