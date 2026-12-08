# Mwanyi Ai: Loophole and Gap Analysis

**Date:** November 30, 2026
**Scope:** every file in the repository as of commit `36a8d46`, checked against current public sources where a claim is load-bearing.
**How to read this:** each item states the issue, why it matters, and the fix. The last line of each item says where the fix was applied. Severity is `Critical` (pilot fails or the product claim is false without it), `High` (likely to cost weeks or a partner), or `Medium`.

Sources consulted are listed at the end. Items marked *(judgment)* are engineering or product judgment, not sourced fact.

---

## Summary of the ten findings that change the plan

| # | Finding | Severity |
|---|---------|----------|
| C1 | The plan is built on "mass balance", which the EU says does not satisfy EUDR. The product must do segregation. | Critical |
| T1 | AI grading and SMS receipts are specified as instant, but intake is offline. Gemini and SMS both need a network. | Critical |
| P1 | Eight features, six routes, three languages and two messaging channels in 30 days for three builders is not achievable, and Week 4 lands on Christmas week. | Critical |
| P2 | The Ugandan exporter does not submit the Due Diligence Statement. The EU importer does. "1-click DDS" and "container clears customs" are overclaims. | Critical |
| R1 | No consent capture, no data-protection registration, and farmer PII plus photos are sent to third-party AI and SMS providers. | Critical |
| T2 | The schema blocks real cases: one phone per farmer globally, no tenant isolation, server-generated IDs on tables that are created offline. | High |
| T3 | Sender ID registration in Uganda takes two to three weeks, which is most of the pilot. OTP login and receipts depend on it. | High |
| P3 | Pilot languages do not match pilot sites. The Mbale/Bugisu partner's farmers speak Lumasaba, and the sample Kiswahili strings contain errors. | High |
| P4 | Pricing does not reconcile with the MRR target and ignores seasonal cash flow. | High |
| P5 | Phase 3 expansion lists Côte d'Ivoire and Ghana, which are cocoa origins, not coffee. | Medium |

---

## 1. Plan loopholes

### P1. The 30-day scope is not realistic for the team *(Critical, judgment)*

**Issue.** There are three builders (Noah, Eden, Saidi) and one partnerships lead. The locked scope is 8 features across 6 routes, in 3 languages, over SMS and WhatsApp, with offline sync, a PostGIS compliance engine and three separate AI workflows. Weeks 1 to 3 build everything, and Week 4 alone is for deploying to 3 organizations and mapping 500 plots. With a lock date of November 30, Week 4 runs December 22 to 28.

**Why it matters.** Mapping is the slow part, not the software. At a realistic 15 to 25 plots per agent per day, 500 plots needs about 25 agent-days. Squeezing that into one week that contains Christmas, during the Arabica and Robusta buying peak when partner staff are busiest, will miss. Every feature built in Week 3 also ships untested into the field.

**Fix.**
1. Split scope into three tiers. **P0** is the paid engine: farmer and plot registry with consent, offline intake, lots with segregation guard, EUDR GeoJSON pack, SMS receipts, OTP auth. **P1** ships only if P0 is in the field by day 18: Plant and Cherry Doctor, price board, collection centers, Sell Ready ping from the PWA. **P2** is deferred: harvest readiness estimator, voice copilot, WhatsApp bridge, inbound SMS, pest heatmap, AI ledger ingestion.
2. Ship the plot mapper to the field at the end of Week 1 so mapping runs for three weeks, not one.
3. Add a hypercare tail to January 16, 2027 so the pilot is judged on real buying days after the holidays.

*Applied in: ROADMAP.md, FEATURES.md.*

### P2. The exporter is not the EUDR "operator" *(Critical)*

**Issue.** The docs say the product exports files "ready for EU TRACES DDS submission" and Flow A ends with "Container clears EU customs. No rejection." Under EUDR the Due Diligence Statement is submitted in the EU Information System by the EU operator, meaning the importer who places coffee on the EU market. A Ugandan exporter has no account role there and cannot file it.

**Why it matters.** The promise made to the paying customer is one the product cannot keep. The exporter's real job is to hand its EU buyer a geolocation file and evidence that the buyer can upload and defend. Whether a container clears depends on the importer's due diligence and on the member-state authority.

**Fix.** Reposition the deliverable as a **Buyer-Ready EUDR Evidence Pack**: a GeoJSON file that conforms to the EU Information System file description (v1.3, May 2026), a plot-level screening report, a chain-of-custody ledger, and a legality checklist. Add the EU importer as a persona and give them a read-only share link. Remove the customs-clearance claim.

*Applied in: PRODUCT_PLAN.md, FEATURES.md, USER_FLOWS.md.*

### P3. Languages do not match the pilot sites *(High)*

**Issue.** The product supports English, Luganda and Kiswahili. One of three pilot partners is a Bugisu/Mbale Arabica union, where farmers speak Lumasaba (Lugisu). Kiswahili is not a first language for most Ugandan smallholders. The sample Kiswahili in USER_FLOWS.md also has errors: "kiwete" is not a word for grade, "Wasoko" is not "intake", and "mbuni" is the Kenyan trade term for dried cherry, used here for fresh cherry.

**Why it matters.** A receipt the farmer cannot read does not deliver the "fair weights" promise, and a wrong word on a payment receipt costs trust on the first day.

**Fix.** Make receipt and UI strings data, not code: a template catalogue keyed by language. Ship English and Luganda for the pilot. Add Lumasaba for the Mbale partner as soon as a paid native translator has reviewed it. Keep Kiswahili in the catalogue but mark it unreviewed and hold it for the Kenya and Tanzania phase. Never generate a receipt with an LLM. All strings need native review before first send.

*Applied in: FEATURES.md, TECH_STACK.md (schema: `message_templates`), USER_FLOWS.md.*

### P4. Pricing is underspecified and does not reconcile *(High, judgment)*

**Issue.** Tiers of $149, $499 and $1,500 per month plus $4 per MT are referenced, but only the $499 tier appears in the docs and no tier is defined. The MRR target of $7,500 from 15 organizations needs an average of $500, which means every customer on Growth or above. Meanwhile $4 per MT on the 5,000 MT target is $20,000 of usage revenue that the MRR target does not mention. $4 per MT is about $77 per container, which is small next to the value at risk, while a flat $499 every month is heavy for a cooperative with income in two harvest windows.

**Why it matters.** The fixed fee is priced for exporters and the usage fee is priced for nobody. Cooperatives, which hold the farmer relationships the product needs, are the least able to pay year-round.

**Fix.**
1. Define the tiers by farmer count and seats, and write them down.
2. Bill seasonally: annual contract, invoiced in harvest months, in UGX or USD.
3. Charge the per-MT fee only on tonnes that leave in an EUDR evidence pack, since that is where value is delivered, and test a higher figure with the pilot partners.
4. Add an exporter-sponsored plan so an exporter pays for the cooperatives and washing stations that supply it.
5. Set an SMS allowance per tier so farmer messaging cost is bounded.
6. Restate the revenue target as subscription MRR plus usage, separately.

Prices stay as hypotheses to validate with the three pilot partners before any invoice.

*Applied in: PRODUCT_PLAN.md (new Pricing section), ROADMAP.md.*

### P5. The geographic sequence has two errors *(Medium)*

**Issue.** Phase 3 lists Ethiopia, Côte d'Ivoire and Ghana. Côte d'Ivoire and Ghana are the two largest cocoa origins and minor coffee producers. Phase 2 (East Africa, months 4 to 9) also overlaps the months 2 to 6 goal of 15 paying Ugandan organizations.

**Why it matters.** Entering cocoa is a different product decision (different buyers, different national systems), and a four-person team cannot open three countries while still winning its first one.

**Fix.** Gate each phase on a metric, not a month. Phase 2 goes to Rwanda and Tanzania first, then Kenya, because Kenya's auction and factory system needs different lot logic. Phase 3 is coffee origins: Ethiopia (needs Amharic and Afaan Oromo), Burundi, DRC. List cocoa in Côte d'Ivoire and Ghana as an explicit, separate option that reuses the EUDR engine.

*Applied in: PRODUCT_PLAN.md, ROADMAP.md.*

### P6. Missing personas *(High)*

**Issue.** Five flows exist. Missing are: the **EU importer** who actually needs the evidence, the **organization admin** who invites users and sets prices, the **dry-mill operator** as distinct from the washing-station manager, the **certification or third-party auditor**, and the **MAAIF officer**.

**Why it matters.** There is no way to create an organization or add a user in the current spec, so the pilot cannot onboard anyone without database access. The importer is the reason the exporter pays.

**Fix.** Add an `org_admin` role with a minimal admin screen (users, collection centers, posted prices). Add a read-only importer share link for evidence packs. Document the auditor and MAAIF personas as post-pilot.

*Applied in: FEATURES.md, USER_FLOWS.md, TECH_STACK.md.*

### P7. The container metric is not reachable inside the window *(High, judgment)*

**Issue.** Month 1 requires one complete 19.2 MT container pack. At a typical 50 to 60 percent out-turn, 19.2 MT of green Robusta needs roughly 35 MT of kiboko. At 100 kg per delivery that is about 350 deliveries, every one from a mapped and screened plot, all hulled, graded and bagged within days of the app going live.

**Why it matters.** The headline proof point depends on milling logistics the team does not control.

**Fix.** Make the proof point a real segregated lot of any size whose pack passes two tests: it validates against the EU file description, and one EU buyer confirms it loads in the Information System's acceptance environment. A full container becomes the stretch goal.

*Applied in: PRODUCT_PLAN.md, ROADMAP.md.*

### P8. Government registration is a parallel system, not just an ID field *(High)*

**Issue.** MAAIF has been registering coffee farmers and mapping plots nationally since October 2024, with a target of 2.8 million farmers. The plan treats MAAIF only as a source of an ID number and a price feed.

**Why it matters.** If a farmer is already mapped by MAAIF, re-walking the plot wastes the scarcest pilot resource. If national registration becomes a condition of export, a tool that cannot exchange data with it is a dead end. It is also a positioning risk: a free national system weakens the case for paying, unless Mwanyi Ai does what the registry does not (intake, lots, segregation, evidence packs).

**Fix.** Store the MAAIF registration number as a first-class field. Add CSV import for existing farmer and plot lists (from MAAIF exports, certification files or partner spreadsheets). JohnPaul opens a conversation with MAAIF during the pilot about data exchange. Position the product as the commercial layer above the registry.

*Applied in: PRODUCT_PLAN.md, FEATURES.md.*

### P9. Smaller plan defects *(Medium)*

| Issue | Fix |
|-------|-----|
| PROJECT_STRUCTURE.md says "8 tables" and then lists 11. | Corrected. |
| The SMS example pays UGX 4,600 per kg for red cherry while the collection-center example posts 1,650. | Examples aligned. |
| "Specialty A" is assigned from one photo. Specialty status needs cupping, and a grade that sets payout will be disputed. | AI output renamed to a defect estimate. The clerk's grade is the grade of record. |
| "Fair weights" is promised, but the app cannot verify a scale. | Claim narrowed to "a receipt the farmer keeps". Scale verification date recorded per collection center. |
| Price board assumes a daily MAAIF district feed. No API is documented. | Manual entry by an admin, with source and date shown. |
| Pilot cost of $460 per month is not itemized. | Cost drivers listed. Figure marked as an estimate. |

*Applied in: PROJECT_STRUCTURE.md, USER_FLOWS.md, FEATURES.md, README.md.*

---

## 2. Tech stack loopholes

### T1. Instant AI grading and SMS receipts contradict offline-first *(Critical)*

**Issue.** Flow B is: weigh, photograph, AI grade, SMS receipt, all at the buying post, with the record saved offline. A Gemini call and an SMS both need connectivity. Offline, there is no AI grade and no SMS.

**Why it matters.** This is the core field workflow. As specified it works only where the offline design is not needed.

**Fix.** Make the clerk's grade and the on-screen receipt the transaction of record, available with no network. The receipt shows a short code the farmer can copy down. On sync, the server sends the SMS and runs the AI defect scan. The AI result is stored beside the clerk's grade as a quality-assurance signal, and large disagreements are surfaced to the manager. The AI never changes a payout after the fact.

*Applied in: FEATURES.md, USER_FLOWS.md, TECH_STACK.md.*

### T2. The schema blocks real cases *(High)*

| Issue | Why it matters | Fix |
|-------|----------------|-----|
| `farmers.phone_e164 UNIQUE NOT NULL` | Households share phones, some farmers have none, and one farmer sells to two organizations. | Phone nullable. Unique per organization. |
| `farmers` and `farm_plots` use server-generated IDs | Both are created offline in the field. | Client-generated UUIDv7 accepted on every offline-created table. |
| No tenant isolation | One missing `WHERE org_id` leaks a competitor's supplier list. | `org_id` on every tenant table plus Postgres row-level security. |
| `intake_receipts.agent_id` has no foreign key | Receipts cannot be tied to an accountable user. | FK to `users`. |
| `lot_lineage` allows both or neither source | Lineage can be silently broken. | CHECK that exactly one of parent lot or source receipt is set. |
| `coffee_lots.is_eudr_compliant` is a stored boolean | It can drift from the plots it summarizes. | Derived on read from lineage and plot status. A snapshot is stored only inside an issued pack. |
| No weight-conversion model | Cherry to parchment to green loses mass. Without expected yields, "balance" cannot be checked. | Input and output weights per lot, with out-turn compared to configurable bounds per form change. |
| `farm_plots.geom` accepts any geometry | A LineString or a self-intersecting polygon passes. | CHECK on geometry type. Validity enforced. `capture_accuracy_m` and capture method stored. |
| No record of the deforestation check itself | The status has no evidence behind it. | `plot_deforestation_checks` with provider, dataset version, result payload and timestamp. |
| No consent, audit, or message log | See R1 and S1. | `consent_records`, `audit_log`, `sms_messages`. |
| `uuid-ossp` | Unneeded. | `gen_random_uuid()` and client UUIDv7. |
| `users.role` lacks an admin | Nobody can manage the organization. | `org_admin` added. |

*Applied in: TECH_STACK.md (schema v2).*

### T3. Africa's Talking is right for SMS, wrong for the timeline and for WhatsApp *(High)*

**Issue.** Africa's Talking is a sound choice for Ugandan SMS, USSD and shortcodes. But alphanumeric sender IDs must be registered with each network through the provider, which sources put at two to three weeks, with a monthly fee per sender ID. Shortcodes for inbound SMS go through the UCC and take longer. Its WhatsApp product requires a verified Meta Business account and I could not confirm Ugandan availability.

**Why it matters.** OTP login is a Week 1 milestone and depends on SMS delivery. Inbound "Sell Ready" by SMS depends on a shortcode. WhatsApp depends on business verification that the company may not have started.

**Fix.**
1. Apply for the sender ID on day 1. This is a JohnPaul task, not an engineering task.
2. Put SMS behind a provider interface so a second provider can be swapped in.
3. In development and until the sender ID is live, OTPs are logged and pilot users can be issued a fixed enrolment code by their admin.
4. Defer inbound SMS and WhatsApp to after the pilot. When WhatsApp is added, compare Meta's Cloud API directly against a reseller.
5. Protect the OTP endpoint with per-phone and per-IP limits, because SMS pumping fraud is a direct cash cost.

*Applied in: TECH_STACK.md, ROADMAP.md.*

### T4. FastAPI off Cloudflare Workers is sound, with three adjustments *(Medium)*

**Issue.** The decision to run FastAPI in Docker on Railway or Render, because Workers cannot load Shapely and PyProj, is correct. Three details are not: GeoPandas is listed but not needed, since PostGIS and Shapely cover validation; no region is named; and "managed PostGIS" on Railway is a template without point-in-time recovery by default.

**Why it matters.** GeoPandas adds a large dependency and slow cold starts. Region decides latency from Uganda and where farmer data lives. EUDR evidence must be retained for five years, so backups are a compliance requirement.

**Fix.** Drop GeoPandas. Host API and database in the same EU region. Use a Postgres provider with PostGIS and point-in-time recovery, and test a restore before go-live.

*Applied in: TECH_STACK.md.*

### T5. Offline-first PWA is missing pieces *(High)*

**Issue.** Dexie.js and "background sync" are named. Missing are: a service-worker build tool (`next-pwa` is unmaintained), a fallback for browsers without the Background Sync API, persistent-storage requests, photo size control, an idempotent sync protocol, a conflict policy, and offline authentication.

**Why it matters.** Without persistent storage the browser may evict unsynced receipts when the phone is low on space. Without idempotency a flaky connection creates duplicate receipts. Without offline auth an agent whose session expires at a buying post cannot work.

**Fix.**
- Serwist for the service worker and precache.
- A sync outbox in Dexie, flushed on app open, on the `online` event, on a timer, and by Background Sync where it exists.
- `navigator.storage.persist()` requested at first login, with a visible "unsynced records" count.
- Photos resized to 1280 px JPEG before storage.
- Every write carries its client UUIDv7. The server upserts by ID, so replays are safe.
- Conflict policy: receipts are append-only. Farmer and plot edits are last-write-wins with an audit entry.
- Sessions last 30 days on a registered device. A local PIN unlocks the app offline.

*Applied in: TECH_STACK.md, FEATURES.md.*

### T6. Mapbox does not fit offline capture *(High)*

**Issue.** Mapbox GL JS on the web has no offline mode and its terms restrict tile caching. Satellite imagery is the part agents want and is metered.

**Why it matters.** The mapper is used exactly where there is no signal.

**Fix.** Capture needs GPS, not tiles: record the walked trace and show it on a plain canvas with a scale bar and live accuracy. For basemaps, use MapLibre GL with PMTiles, which can be cached per district. Satellite imagery is shown at HQ, online, for review.

*Applied in: TECH_STACK.md.*

### T7. The deforestation check has no named data source *(Critical)*

**Issue.** "Automated post-December 31, 2020 deforestation checks" appears five times with no dataset, provider or method.

**Why it matters.** It is the central compliance claim. A check with no stated basis cannot be defended to a buyer.

**Fix.** Screen each plot with FAO's open Whisp service, which runs convergence-of-evidence analysis across public forest and tree-cover datasets, and store the full response. Label the result as **risk screening** with statuses `not_screened`, `low_risk`, `needs_review`, `high_risk`. A person at the exporter resolves `needs_review`. Put the provider behind an interface. Add overlap detection between plots, and a check that the plot lies inside Uganda and outside gazetted protected areas where boundary data is available.

*Applied in: TECH_STACK.md, FEATURES.md.*

### T8. AI model and safety gaps *(High)*

**Issue.** Model names are pinned to Gemini 2.5. Its published retirement status is inconsistent as of this month and newer generations are current. Luganda output quality from general models is uneven. Advice may name chemicals.

**Why it matters.** A retired model ID is an outage. Wrong agronomy advice in a farmer's language is a harm, and recommending an unregistered pesticide is a legal exposure.

**Fix.** Models are configuration, not code, checked against the provider's deprecation page before go-live. AI calls sit behind one interface with a deterministic fallback. Diagnoses return a confidence value and anything below a threshold says "show this to your agronomist". Chemical advice is limited to an approved-products list maintained by the partner's agronomist. Until that list exists, the model gives cultural and organic measures only. Every AI output is labelled as advisory.

*Applied in: TECH_STACK.md, FEATURES.md.*

### T9. Security gaps *(Critical)* — see S1 below

### T10. Monorepo structure *(Medium)*

**Issue.** Migrations are listed in two places (`infra/database` and `apps/api/app/db`). There is no shared contract between the TypeScript client and the Python API. There is no CI. A placeholder `apps/mobile` exists.

**Why it matters.** Three builders working in parallel will drift on field names within a week, and two migration homes guarantee a schema fork.

**Fix.** One migration source: Alembic in `backend`. The API publishes OpenAPI, and the web app's types are generated from it. npm workspaces at the root. CI runs lint, type-check and tests for both apps. Remove `apps/mobile` until it is real. Add CODEOWNERS that mirrors the team split.

*Applied in: PROJECT_STRUCTURE.md.*

### S1. Security and data protection controls *(Critical)*

| Gap | Fix |
|-----|-----|
| Farmer PII and national ID numbers stored in plain text | Encrypt national ID at the application layer. Never send it to an AI provider or put it in an SMS. |
| Photos in R2 referenced by URL | Private bucket. Short-lived signed URLs only. |
| No audit trail | Append-only `audit_log` for every create, edit, export and share of farmer, plot, lot and pack data. |
| OTP endpoint is an open SMS trigger | Rate limits per phone and IP, hashed codes, 5-minute expiry, attempt cap. |
| Delivery-report and future payment callbacks | Secret path token plus source allow-list now. Signature verification and idempotency keys when mobile money arrives. |
| Evidence packs can be altered after export | Each pack stores a SHA-256 of its contents, and issued packs are immutable. |
| Secrets | Environment variables only. `.env.example` committed, `.env` ignored. |
| Retention | Evidence kept five years. Farmer PII removable on request where no export depends on it. |

*Applied in: TECH_STACK.md.*

---

## 3. Concept loopholes

### C1. "Mass balance" is the wrong model for EUDR *(Critical)*

**Issue.** The product's central noun is the "mass-balance lot tracker". In chain-of-custody language, mass balance means compliant and non-compliant material may be physically mixed as long as volumes reconcile on paper. The Commission's EUDR FAQ states that mass balance does not fulfil the regulation, and that commodities must be segregated from material of unknown origin at every stage. The plan half-knows this: it also says 5 percent of unmapped coffee spoils a container.

**Why it matters.** A buyer's compliance team that reads "mass balance" on the product page will stop reading. More seriously, a data model that only reconciles weights will happily produce a pack for a physically contaminated lot.

**Fix.** Rename and re-specify as **segregated lot tracking with weight reconciliation**:
1. Each lot carries an EUDR stream: `eudr_segregated` or `conventional`.
2. A segregated lot can only receive receipts from plots that are mapped and screened low-risk, or other segregated lots. The server enforces this. It is not a warning.
3. A lot that has received any other input is permanently `conventional`.
4. Weight reconciliation remains, as a fraud and loss control: outputs cannot exceed inputs, and out-turn outside expected bounds is flagged.

*Applied in: PRODUCT_PLAN.md, FEATURES.md, TECH_STACK.md, USER_FLOWS.md, README.md.*

### C2. EUDR has two pillars and the plan covers one *(High)*

**Issue.** EUDR requires that products are deforestation-free **and** produced in line with the relevant laws of the country of production, including land-use rights and labour rules. The plan covers only geolocation and deforestation.

**Why it matters.** An importer's due diligence will ask for legality evidence, and a pack without it is half a pack.

**Fix.** Add a short legality checklist per farmer (basis of land use, a declaration on labour, MAAIF registration number) and an organization-level document store for licences. Keep it to declarations and attachments in the pilot.

*Applied in: FEATURES.md, TECH_STACK.md.*

### C3. Dual-engine can produce a confusing product *(High, judgment)*

**Issue.** Six routes serve four audiences with different devices and goals. A buying agent sees market, planting and directory functions at once. A farmer is supposed to use `/planting` "limited", which implies a farmer login, on a smartphone many do not have.

**Why it matters.** The agent at a buying post has 30 seconds per farmer. Anything on screen that is not intake slows the line.

**Fix.** Navigation is decided by role. The agent's home screen is three large actions: Buy, Register farmer, Check a plant. HQ users get a desktop sidebar. Farmers do not log in during the pilot: they are reached by SMS, and the price board is a public page that needs no account. The "70/30" split is an internal resourcing rule, and it is removed from user-facing copy.

*Applied in: FEATURES.md, USER_FLOWS.md.*

### C4. "Free for farmers, paid by exporters" has costs and a conflict *(High, judgment)*

**Issue.** Farmer features cost money per use (SMS, AI calls) and scale with farmer count, not with revenue. And the data is collected by the exporter as a lock-in asset, while farmers are promised price transparency and choice.

**Why it matters.** Unbounded per-farmer cost against a flat subscription is a margin leak. The conflict surfaces the first time a farmer mapped by one exporter wants to sell to another.

**Fix.** SMS allowance per tier and per-farmer AI rate limits. Receipts are always sent, since they are the trust feature. State a data position in the contract and to farmers: the organization controls the records it collects, the farmer may get a copy of their own plot data on request, and no farmer data is sold. Drop the phrase "supply-side lock-in" from the positioning.

*Applied in: PRODUCT_PLAN.md.*

### C5. "No speculative marketplace" is defensible but needs sharper edges *(Medium)*

**Issue.** The price board, center locator and Sell Ready ping are a restricted marketplace. The rule that keeps it from becoming open is only in the risk table.

**Why it matters.** Paying exporters will ask precisely what a farmer can see about competitors.

**Fix.** State the rule as a product invariant: a farmer sees national indicative prices and only the centers of organizations they are registered with. Pings go only to those organizations. The public price board shows no organization names.

*Applied in: FEATURES.md, PRODUCT_PLAN.md.*

### R1. Regulatory gaps *(Critical)*

| Law or body | Gap | Fix |
|-------------|-----|-----|
| Data Protection and Privacy Act, 2019 and its 2021 Regulations | No consent record, no registration with the Personal Data Protection Office, no cross-border transfer basis, though data goes to EU hosting and to AI and SMS providers. | Recorded, spoken-language consent at farmer registration, stored with version and timestamp. Mwanyi Ai and each partner register with the PDPO. Data processing agreements with partners (partner as controller, Mwanyi Ai as processor) and with providers. A breach-notification procedure. |
| National Coffee Act and MAAIF | Farmers must be registered and buyers and processors licensed. | Store MAAIF registration number and the organization's licence number and expiry. |
| UCC | Sender ID and shortcode approval. | See T3. |
| Agricultural chemicals rules | AI may recommend unregistered products. | See T8. |
| Weights and measures | Trade scales must be verified. | Record the scale verification date per collection center. |
| EUDR record keeping | Five-year retention. | See S1. |

This is a gap list, not legal advice. A Ugandan lawyer should review the consent wording and the processing agreements before the first farmer is registered.

*Applied in: PRODUCT_PLAN.md, FEATURES.md, TECH_STACK.md.*

---

## What was checked and what was not

**Confirmed against sources.** EUDR application dates of 30 December 2026 (large and medium) and 30 June 2027 (micro and small) under Regulation (EU) 2025/2650. The point-under-4-hectares and polygon-at-or-above-4-hectares rule. That mass balance does not satisfy EUDR. That the EU Information System takes GeoJSON. MAAIF's national farmer registration. UCDA's merger into MAAIF. Sender ID registration timelines in Uganda.

**Not confirmed.** Africa's Talking WhatsApp availability in Uganda. The current retirement date of Gemini 2.5 models (sources disagree). Exact sender ID fees. Coffee out-turn ratios are typical industry figures and vary by lot. No pricing research with real buyers was done.

## Sources

- [European Commission: Regulation on Deforestation-free Products](https://environment.ec.europa.eu/topics/forests/deforestation/regulation-deforestation-free-products_en)
- [EY: EUDR application postponed to 30 December 2026](https://taxnews.ey.com/news/2026-0237-eu-deforestation-regulation-application-postponed-to-30-december-2026)
- [EU Information System: GeoJSON file description](https://eudr.webcloud.ec.europa.eu/tracesnt/help/eudr-documentation/operator/geojson-description.html)
- [EFI: Geolocation factsheet 2026](https://efi.int/sites/default/files/files/flegtredd/Sustainable-cocoa-programme/Factsheets/Geolocation_FactSheet-2026.pdf)
- [Farmerline: geolocation, traceability and the end of mass balance](https://farmerline.co/eudr-faq-deep-divegeolocation-traceability-and-the-end-of-mass-balance/)
- [Fairtrade: geolocation data requirements under EUDR](https://www.fairtrade.net/content/dam/fairtrade/global/fairthrive/Geolocation%20data%20requirements%20EUDR.pdf)
- [Nile Post: Uganda races to register 2.8 million coffee farmers](https://nilepost.co.ug/agriculture/261211/uganda-races-to-register-28-million-coffee-farmers-ahead-of-eu-deforestation-law?amp=1)
- [The Independent: Mbale farmer voices concerns ahead of EU deadline](https://www.independent.co.ug/mbale-farmer-voices-concerns-as-uganda-prepares-for-eu-coffee-compliance-deadline)
- [AHK: Uganda's coffee sector pushes toward EUDR compliance](https://kenia.ahk.de/en/across-eastern-africa/uganda/uganda-s-coffee-sector-pushes-toward-eudr-compliance-amid-funding-gaps-and-digital-advances)
- [Telerivet: sending SMS in Uganda, UCC registration and the DPPA](https://www.telerivet.com/blog/uganda-sms-compliance-ucc-dppa)
- [Africa's Talking help: WhatsApp](https://help.africastalking.com/en/articles/12381100-whatsapp)
- [Africa's Talking help: dedicated services in Uganda](https://help.africastalking.com/en/articles/2285788-how-long-does-it-take-to-raise-dedicated-services-in-uganda)
- [Google: Gemini API deprecations](https://ai.google.dev/gemini-api/docs/deprecations)
