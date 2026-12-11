# Mwanyi Ai — Feature Specifications

**Version 1.4.** Amended December 11, 2026: the AI Planting Hub is now the Coffee Assistant, an all-round coffee helper, and its written questions move into the pilot (see section B). Farm sensors are named as future context for the Assistant. v1.3 was amended December 8, 2026 after the Uganda research and documentation audit: conversion ratios by species with sources, moisture targets by form, grades by form, pilot tiers made consistent, and the AI data and weather plan. References like (F1) point to [AUDIT_2026-12-08.md](AUDIT_2026-12-08.md). v1.2 (same day) added the form/grade split and the pricing and ledger engine. Version 1.1 was the loophole review; references like (T1) point to [LOOPHOLE_ANALYSIS.md](LOOPHOLE_ANALYSIS.md).

## Scope tiers for the 30-day pilot (P1)

| Tier | Meaning | Features |
|------|---------|----------|
| **P0** | Must be in the field. The paid engine. | 1, 2, 3, 9 |
| **P1** | Ships only if P0 is in the field by day 18. | 4, 6 (written questions in the PWA), 7, 8 (PWA only) |
| **P2** | Deferred until after the pilot. | 5, the supply-shed health map in 6, weather alerts, CWD/nutrient classes, WhatsApp, inbound SMS, pest heatmap, AI ledger ingestion |

The v1.2 pricing and buyer ledger engine is the first build after the locked 30-day pilot; it does not change the P0/P1/P2 set above. Moving features 10 and 13 into the pilot is an open founder decision (see [PRODUCT_PLAN.md](PRODUCT_PLAN.md#open-decisions-for-the-founders-v13)). Everything marked "post-pilot" below is outside the P0/P1/P2 set. (D1, D2, D7)

---

## A. Primary Engine: Market-Side Core

### Conversion and ontology model (v1.2)

`coffee_form` and `grade` are separate fields and must not be conflated:

- **`coffee_form`** is the physical state: `red_cherry`, `kiboko`, `parchment`, `green`. It drives weight, moisture and out-turn.
- **`grade`** is the quality class, and **which grades exist depends on the form and the stage** (F5):
  - **At the farm gate** (red cherry, kiboko, parchment): the clerk's mark, `premium` / `faq` / `substandard` / `ungraded`. This is the transaction grade in the pilot and the only grade in the current schema (`clerk_grade`). (D3)
  - **Green coffee after the dry mill:** Robusta `faq`, `screen_18`, `screen_15`, `screen_14`, `screen_12`, `bhp`; Arabica `drugar`, `wugar`, `bugisu_aa`, `bugisu_a`, `bugisu_ab`, `bugisu_pb`. These are export grades and never appear on a farm-gate receipt.
  - A separate `grade` field for green grades is post-pilot.

`FAQ` and `Drugar` are grades of green coffee, not forms. Ugandan buyers also say "FAQ" for hulled, unsorted Robusta; in the app it is always a green grade.

**Two-stage yield, by species.** Conversions are chained per stage and per species, never a single flat ratio. Defaults (F1–F3):

| Species | Stage | Default range | Flag below | Source |
|---------|-------|---------------|-----------|--------|
| Robusta | Red cherry → kiboko | 40–50% | 38% | *Judgment, unverified.* No Uganda source found. Measure at a pilot partner. |
| Robusta | Kiboko → FAQ | **55–60%** | 50% | EPRC (0.55–0.6); the coffee authority's floor is "more than 50%" |
| Arabica | Red cherry → parchment | 18–22% | 16% | *Judgment, unverified.* Measure at the Bugisu partner. |
| Arabica | Parchment → green | **80–85%** | 80% | The coffee authority: "more than 80%" |
| Arabica | Natural (Drugar) cherry → green | — | — | Not set. Add when a partner buys it. |

The end-to-end figure is the product of the stages, never a separate number. The engine records the stage used and flags a result outside the configured range. Each mill overrides the ranges per form pair, species and season, and the receipt always shows which ratio was used. The code's current defaults in `backend/app/services/lots.py` (0.38–0.55 cherry → kiboko, 0.48–0.62 kiboko → green) must be set to this table, and parchment ratios added, when the module is built. (D6)

### 1. Offline-First Farmer & Plot Mapper (`/farmers`) — P0

- Captures farmer name, phone (optional, may be shared), preferred language, MAAIF registration number, and national ID (optional, encrypted at rest)
- **Consent first:** the agent reads the consent text in the farmer's language and records the answer with text version and timestamp. No consent, no record. (R1)
- **Legality checklist:** basis of land use (owned, customary, leased, family), and a labour declaration. (C2)
- **Plot capture:** walk-the-boundary polygon is the default for every plot. A single point is allowed only below 4 ha, with declared area. Polygons are required at 4 ha and above.
- Capture works with no map tiles: the screen shows the walked trace, live GPS accuracy and area. (T6)
- GPS quality: readings are averaged, accuracy is stored with the plot, capture warns above 10 m and refuses above 20 m.
- On sync the server validates geometry, repairs where safe, checks the plot is inside Uganda, flags overlaps with other plots, and queues deforestation risk screening. (T7)
- **Risk screening** statuses: `not_screened`, `low_risk`, `needs_review`, `high_risk`. Screening is evidence for a human decision, not a legal finding. An exporter user resolves `needs_review`.
- CSV import of existing farmer and plot lists. (P8)
- Client-generated UUIDv7 IDs. Records live in the sync outbox until the server confirms.

### 2. Offline Intake & Sample Defect Screening (`/intake`) — P0

- Coffee form: `red_cherry`, `kiboko`, `parchment`, or `green`; grade is recorded separately (see the conversion model above)
- Gross weight, net weight, deduction reason when they differ, moisture %
- **Harvest date (post-pilot):** optional, farmer-declared and not future-dated. It feeds chain of custody and the evidence pack; the receipt does not depend on it. It is not in the schema yet. (D2)
- **Clerk grade is the grade of record:** `premium`, `faq`, `substandard`, or `ungraded`. It sets the price at the scale and works offline. (T1)
- **On-screen receipt** with a short receipt code, shown immediately, offline.
- **SMS receipt** sent by the server when the record syncs. Deterministic templates in English and Luganda. Lumasaba for the Mbale partner once reviewed. Never LLM-generated. (P3)
- **AI defect scan** runs after sync on the sample photo: estimated defect share by type (unripe, black, insect-damaged, foreign matter) with a confidence value. Stored beside the clerk grade as quality assurance. Large disagreement is flagged to the manager. It never changes a payout. (T1)
- If the plot is unmapped or not `low_risk`, the receipt is marked `conventional` and the clerk sees that at once. Buying is never blocked.
- Records `recorded_offline_at` and `synced_at`

### 3. Segregated Lot Tracker & EUDR Evidence Pack (`/lots`) — P0

Replaces the v1.0 "mass-balance lot tracker". (C1)

- Lineage: `Farm Receipt → Collection Batch → Washing or Dry Mill Lot → Export Lot`
- Stages: `collection_batch`, `washing_lot`, `dry_mill_lot`, `export_container`
- **EUDR stream** on every lot: `eudr_segregated` or `conventional`
- **Segregation guard, enforced by the server:** a segregated lot accepts only receipts from plots that are mapped and `low_risk` with consent recorded, or other segregated lots. Anything else is refused with the reason. A lot that takes any conventional input is conventional for good.
- **Weight reconciliation:** allocations cannot exceed what a source has left. Each lot records input and output weight, and out-turn outside the expected range for that form change is flagged. Out-turn uses the chained two-stage model above, with the ratio and its configuration shown.
- **Evidence pack** for a segregated lot:
  - `plots.geojson` conforming to the EU Information System file description: WGS-84, six decimal places, `ProducerName`, `ProducerCountry`, `ProductionPlace`, and `Area` for point plots
  - `chain_of_custody.csv`: every receipt and lot transfer with weights
  - `screening_report.json`: provider, dataset version and result per plot
  - `legality.csv`: checklist answers per farmer
  - `manifest.json` with SHA-256 of each file
- Issued packs are immutable and retained five years.
- **Importer share link:** read-only, expiring, revocable. (P6)

### 9. Organization Admin — P0 (new, P6)

- Invite and deactivate users, assign roles
- Manage collection centers and posted prices
- See unsynced-device status and message delivery

---

## A2. Phase 1 Buyer Utility: Pricing & Ledger Engine (v1.2; first post-pilot build)

This is the primary buyer utility. It runs on the same offline records as intake and is sold to exporters, cooperatives, washing stations and dry mills; village agents and hulleries can use it standalone. It never changes a payout after the fact: the clerk's grade and the on-screen receipt remain the transaction of record. (T1)

### 10. Moisture and payable weight

- Inputs: gross weight, measured moisture %, target moisture, grade and defect schedule.
- Target moisture **depends on the form**, configurable per buyer and season (F4):

  | Form | Default target | Why |
  |------|---------------|-----|
  | Kiboko | **14%** | Ugandan guidance dries kiboko to 13–14% and needs it under 14% at hulling |
  | Parchment | **13%** | *Judgment.* Confirm with the Bugisu partner. |
  | Green (FAQ and export grades) | **12.5%** | Export maximum stated by the coffee authority |
  | Red cherry | None | Fresh cherry is not bought on moisture |

  Using the export figure on kiboko would take weight from the farmer that the national standard allows.
- Water-weight loss, when measured moisture is above target:

  `water_loss_kg = gross_kg × (measured_moisture − target_moisture) / (100 − target_moisture)`

- Below target there is no automatic adjustment in the pilot; a buyer may configure a premium later.
- `net_payable_kg = gross_kg − water_loss_kg − defect_deduction_kg`
- Defect deductions come from the approved grade schedule as a percentage or a weight, and are shown as their own line.
- Round to 0.1 kg and show the formula, the inputs and the result before the clerk confirms.
- A measured moisture reading is required for an automatic deduction. Without a meter reading the clerk enters a manual reason; the system does not guess.
- The formula runs on the phone with cached parameters; the server recomputes on sync and flags any mismatch.

### 11. Out-turn and conversion calculator

- Uses the two-stage yield model above. Shows the input form, output form, ratio and whether the ratio is a default or an override.
- Shows an expected range, not a false-precision single number.
- Configurable per organization, form pair, variety (Robusta or Arabica) and season.
- Never blocks a transaction. A result outside the configured range is flagged for the manager with the reason.

### 12. Export-parity calculator

- Buyer decision support, not a price promise. It answers: given today's export market and costs, what is the highest farm-gate offer that still works?
- Inputs: ICE London Robusta or New York Arabica futures, origin differential or basis, green out-turn, hulling and milling, transport, finance, taxes and levies, exporter margin and risk, USD/UGX, and the moisture/defect schedule.
- The engine works backward from the green export price, subtracts the cost stack, converts at the FX rate, and multiplies by the input-to-green out-turn (kg green per kg of the chosen input form) to produce an indicative farm-gate ceiling.
- Every input shows its source and timestamp. FX and futures may be entered by hand in the pilot; a feed is not required.
- Shows a range and the recommended ceiling, never a single guaranteed price. It does not override the buyer's posted price.

### 13. Itemized receipt and conversion lines

- The receipt adds, when a conversion applies: form in, form out, ratio used, gross kg, moisture %, water-loss kg, defect deduction kg, net payable kg, grade, unit price, total, and the price source and date.
- The SMS stays short: weight, grade, amount, code. The full breakdown is on the on-screen receipt and the share page.
- An issued receipt is immutable. A correction is a new adjustment receipt linked to the original, never an edit.
- Sharing is by SMS in the pilot; WhatsApp remains P2.

### 14. Buyer purchasing ledger

- Daily volume by coffee form, average moisture and **weighted average cost per kg** (total cost ÷ total kg, including deductions), by form and grade.
- Agent float: cash assigned, spent and remaining, per agent and per buying day.
- Price limits: a minimum and maximum per agent, center and form set by the buyer. An override requires a reason and is logged; it never silently blocks a purchase.
- Regional volume view for managers, with a link to the export compliance summary.
- Works from local records offline; the server reconciles on sync.

---

## B. Secondary Module: Coffee Assistant (`/planting`)

The two sides of Mwanyi Ai, in order: **buyers and exporters first, farmers second.** The buyer tools above are the product that is paid for. The Coffee Assistant is how the farmer side gets its value, through the field agent in the pilot and directly later.

The Assistant is an **all-round coffee helper**, not only a photo checker. An agent, and later a farmer, can ask it anything about coffee (v1.4):

- **Growing:** planting, pruning, shade, fertiliser, the season calendar.
- **Plant health:** sick leaves, berries, twigs and pests. A photo is one way to ask (feature 4), not the only way.
- **Harvest and drying:** when to pick, how to dry, moisture targets, rain while kiboko is drying.
- **Quality and selling:** why a delivery lost money, how grading works, today's indicative prices, where and when to sell.

It answers in the user's language and uses what the app already knows: that farmer's receipts and deductions, the posted and indicative prices, and the forecast for the plot. In future it also uses readings from farm sensors (see Hardware below). It says which records it used.

Safety rules for every answer:

- All AI output is labelled advisory. Diagnoses carry a confidence value, and below the threshold the answer is "show this to your agronomist". Chemical products are named only from an approved list kept by the partner's agronomist. Until that list exists the hub gives cultural and organic measures only. (T8)

### 4. Photo plant check (Plant & Cherry Doctor), part of the Assistant — P1
- Photo of leaves, stems, or berries, taken offline and analysed on sync or at once when online
- Screens for Coffee Leaf Rust, Coffee Berry Disease, Black Coffee Twig Borer
- Action steps in English or Luganda
- Logged to `planting_ai_sessions` with severity and confidence

### 5. Plot Harvest Readiness Estimator — P2
- Branch photo estimating share of ripe cherry, with a harvest window

### 6. Written questions (all-round copilot) — P1; supply-shed health map — P2
- Written questions in the PWA on every topic listed at the top of this section, in English first. Luganda only once a native speaker has reviewed it. Voice and WhatsApp follow later. (v1.4: moved from P2)
- The conversation is kept on the phone; questions asked offline are sent when the phone syncs.
- No farmer name or phone number is sent to the AI provider.
- Logged to `planting_ai_sessions` like feature 4.
- P2: disease reports plotted on the organization's map.

### Phase 2 additions (v1.2, ordered in v1.3)

- **Weather and dry-season alerts by SMS (first farmer feature).** Planting windows, "dry season starts in about two weeks", rain warnings while kiboko is drying outdoors, and pest or disease risk. Sent by SMS to farmers already in buyers' records, so it needs no farmer smartphone. The forecast is fetched for the plot centroid on sync and cached on the phone; offline the screen shows the last forecast with its timestamp. Sources: UNMA's 10-day agromet bulletins and seasonal outlooks, plus a gridded forecast for the plot's location. The provider sits behind an interface; none is chosen yet.
- **Harvest date at intake.** Logged with the receipt (see feature 2) so the chain of custody carries it.
- **Plant & Cherry Doctor classes.** P1 remains CLR, CBD and BCTB. Coffee Wilt Disease (CWD), nutrient deficiency and ripeness are added to the roadmap as P2 classes. Each needs agronomist-reviewed advice text and native-language review before it ships.
- **Quality coach (Phase 3).** Advice tied to the farmer's own receipts: moisture and defect deductions on recent deliveries, with what to change in picking and drying. This uses data no standalone farmer app has.

### Training data for the Plant & Cherry Doctor (v1.3)

Generic photo-to-diagnosis apps already exist in Uganda (KawaScan, a Busitema University system for Mbale, hackathon prototypes on Gemini), so a generic diagnosis is not where we can win. Our advantage is labelled Ugandan field photos.

- **Starting datasets (public):** RoCoLe (about 1,560 Robusta leaves: healthy, rust, red spider mite; Ecuador), JMuBEN and JMuBEN2 (about 22,000–58,000 Arabica leaves, five classes; Kenya), a Peruvian Arabica leaf set (1,500 images), and a set of 3,312 smartphone leaf photos from Ugandan farms. Check each licence before use.
- **Gaps:** Coffee Wilt Disease shows as a wilting tree and Black Coffee Twig Borer as holes in twigs. Leaf datasets barely cover either. Published accuracy (around 95%) is on clean photos and drops on real field photos.
- **Our own data:** every photo an agent takes is stored with plot, date and the agronomist's confirmed label (with consent, and with no farmer name or phone sent to an AI provider). The model is retrained on this set before it gives farmers any diagnosis.
- **Release test:** accuracy is measured on Ugandan field photos the model has not seen, per disease, before a class is switched on.

### Hardware (v1.3, amended v1.4)

**Farm sensors for the Assistant (future, farmer side).** Third-party hardware on the farm, such as soil moisture and nutrient sensors and small weather stations, will feed readings to the Assistant so its advice fits that farmer's own plot rather than the district average. Readings are linked to the plot, come in through a provider interface (no vendor chosen), and stay limited to the organizations the farmer is registered with. Not in the pilot.

Bluetooth scales and moisture meters on the buyer side, and the farm sensors above, are post-pilot and built only when a paying customer asks. Most moisture meters used in Uganda have no data connection, so the clerk types the reading. Hardware adds cost, breakage and support.

---

## C. Connecting Bridge: Farmer Market Directory (`/market-board`)

Invariant (v1.3): a farmer sees national indicative prices. **After the pilot**, a farmer also sees the verified collection centers whose organization has opted in, with the center's name, location, buying days, accepted forms and posted prices. Organization identity, farmer records, plot data and "Sell Ready" remain limited to the organizations the farmer is registered with. No organization names appear on the public board. In the pilot, centers are visible only to signed-in staff of their own organization, as the code does today. (C5, D1)

### 7. Indicative Price Board — P1
- Public page, no login
- Entered by a Mwanyi Ai admin from the daily and monthly price sheets of MAAIF's **Coffee Directorate** (published on ugandacoffee.go.ug), with source and date shown. There is no API feed. (P9, F6)
- Kiboko, FAQ-grade green, Arabica parchment and Drugar, the four products on the Directorate's sheets

### 8. Collection Centers & "Sell Ready" Ping — P1 (PWA only)
- Centers with buying days, accepted forms, posted prices, and scale verification date
- **Verified center map (post-pilot, opt-in):** public and read-only, listing only centers whose organization opts in. Shows the center's name, location, buying days, accepted forms and posted prices. It shows no organization identity, farmer data or lot data. A list view works offline from the last cache; live map tiles are not required.
- Ping raised by the agent on the farmer's behalf, or by the farmer in the PWA: coffee form and estimated kg
- Statuses: `open`, `scheduled`, `collected`, `cancelled`
- Ping by SMS needs a shortcode and is P2. (T3)

---

## Role-Based Access and Navigation (C3)

Navigation is set by role. Nobody sees screens they cannot use.

| Feature | Org Admin | Exporter Manager | Mill / Station Manager | Buying Agent / Agronomist | Farmer |
|---------|-----------|------------------|------------------------|---------------------------|--------|
| `/dashboard` | ✅ | ✅ | ✅ (own site) | | |
| `/intake` | | | ✅ | ✅ | |
| `/lots` and evidence packs | ✅ | ✅ | ✅ (no export) | | |
| `/farmers` | ✅ | ✅ | ✅ | ✅ | |
| `/planting` | | | | ✅ | via agent |
| `/market-board` and center map | ✅ | ✅ | ✅ | ✅ | ✅ public, no login |
| Admin | ✅ | | | | |
| SMS receipts | | | | sends | receives |

Home screens:
- **Agent (phone):** three actions. Buy, Register farmer, Check a plant. Unsynced count always visible.
- **HQ (desktop):** sidebar with Dashboard, Lots, Farmers, Admin.
- **Farmer:** no login in the pilot. SMS plus the public price board and verified center map.

---

## Offline behaviour (T5)

| Works offline | Needs network |
|---------------|---------------|
| Register farmer, capture plot, record consent | Deforestation risk screening |
| Record intake, clerk grade, on-screen receipt | SMS receipt, AI defect scan |
| Take planting photos | AI diagnosis |
| View cached farmers, plots, prices, center map | Lots, evidence packs, admin |

- Sync outbox flushes on app open, on reconnect, on a timer, and by Background Sync where the browser has it.
- Writes are idempotent by client ID. Replays are safe.
- Receipts are append-only. Farmer and plot edits are last-write-wins with an audit entry.
- Device sessions last 30 days. A local PIN unlocks the app offline.
- Photos are resized to 1280 px before storage.

---

## Out of Scope for MVP

- Open farmer-to-buyer marketplace, bidding or cross-organization selling. The verified center map is a directory, not a marketplace.
- Payment escrow and mobile money disbursement (Phase 2)
- Logistics and warehousing (Phase 3)
- Consumer retail app (Phase 4)
- ERP integration beyond CSV (Enterprise tier)
- Bluetooth moisture meters and scales (Phase 2+)
- WhatsApp and inbound SMS (after pilot)
- Filing a Due Diligence Statement

---

## Changelog

- **v1.4 — December 11, 2026:** AI Planting Hub renamed Coffee Assistant and described as an all-round coffee helper. Written questions (feature 6) moved from P2 to P1. Buyers and exporters first, farmers second, stated at the top of section B. Farm sensors added as future context for the Assistant.
- **v1.3 — December 8, 2026:** Yield ratios by species with sources, and Arabica parchment stages added; kiboko → FAQ raised to 55–60%. Moisture targets by form. Grades split into farm-gate and export grades. Harvest date and the center map marked post-pilot; the map made opt-in. Price board source named as the Coffee Directorate, Drugar added. Weather alerts ordered first among farmer features; quality coach, training-data plan and hardware policy added.
- **v1.2 — December 8, 2026:** Split `coffee_form` from `grade`; added the two-stage yield model; added the Phase 1 pricing and buyer ledger engine; added the public verified center map; added weather alerts, harvest date at intake, and CWD/nutrient/ripeness roadmap classes.
- **v1.1 — November 30, 2026:** Loophole review amendments.
