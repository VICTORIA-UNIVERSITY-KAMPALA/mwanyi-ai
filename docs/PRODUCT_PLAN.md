# Mwanyi Ai — Product Plan

**Version 1.3.** Amended December 8, 2026 after the Uganda research and documentation audit in [AUDIT_2026-12-08.md](AUDIT_2026-12-08.md), cited as (F1), (D1) and so on. v1.3 adds the national-registry position, the phased build, the hard problems and the open decisions. v1.2 (same day) added the buyer-utility positioning. Version 1.1 traced every change to [LOOPHOLE_ANALYSIS.md](LOOPHOLE_ANALYSIS.md), cited as (C1), (P2) and so on.

## In one paragraph

Mwanyi Ai is a phone app for the people who buy coffee in Uganda. It does their daily coffee math (moisture, out-turn, price, receipts, cash) and, as a side effect, records which farm every kilo came from. That record lets an exporter keep EU-bound coffee separate and hand its EU buyer the proof the EUDR requires. Once buyers use it daily, the same records power free help for farmers: weather and drying alerts, crop advice, and a map of buyers who choose to be listed.

## Positioning Statement

**For Ugandan coffee buyers — exporters, cooperative unions, washing stations, dry mills, and the village agents and hulleries who trade at the farm gate** who lose margin to manual out-turn and moisture math, disputed deductions, and paper records, **Mwanyi Ai** is a two-sided coffee trade and agronomy platform. It starts with transparent farm-gate pricing and a buyer ledger, adds plot-linked traceability and a buyer-ready EUDR evidence pack, and gives farmers an AI agronomy assistant from planting to harvest.

Mwanyi Ai sells to the economic buyer (exporters, cooperatives, washing stations and dry mills). Village agents and hulleries can use the pricing, out-turn and ledger utility standalone. Farmers pay nothing and get a receipt they can keep, a public price board, a verified collection-center map, and crop advice through their field agent.

## Vision

Every buyer on the platform knows what a kilo of coffee is worth at the farm gate. Every lot leaving a Mwanyi Ai customer for the EU carries a geolocation file and chain-of-custody record its importer can upload and defend, traced from farm receipt to export container. Every farmer in the supply shed gets a receipt for every delivery, a fair-price explanation, and agronomy advice in a language they read, from planting to the buyer's scale.

## Founding Team & Role Alignment

| Name | Role | Responsibility |
|------|------|---------------|
| **JohnPaul** | Founder | Exporter, dry-mill, and cooperative union partnerships in Kampala, Central Region, and Mbale/Bugisu. Field onboarding and pilot feedback. **Added:** SMS sender ID application on day 1, data-protection registration, MAAIF data-exchange conversation, translator sourcing. |
| **Noah** | Core-builder | Offline PWA & Field UX: Next.js App Router, Dexie.js sync outbox, plot capture, `/intake`, `/planting`, `/market-board` views. |
| **Eden Kiseka** | Core-builder | Backend, PostGIS & EUDR Engine: FastAPI, PostgreSQL/PostGIS schema, geometry validation, deforestation risk screening, segregated lot lineage, evidence packs. |
| **Saidi** | Core-builder | AI & Multilingual Comms: vision and agronomy prompts, message template catalogue, Africa's Talking SMS integration. |

## Status

**LOCKED FOR 30-DAY PILOT.** Date locked: November 30, 2026. Amended the same day (v1.1). v1.2 changes positioning and the post-pilot roadmap; the 30-day P0/P1/P2 set is unchanged. The pricing and buyer ledger engine is the first build after the pilot. Scope is tiered in [FEATURES.md](FEATURES.md).

## The Locked-In Problem

Ugandan coffee buyers — exporters, cooperatives, washing stations, dry mills, village agents and hulleries — lose margin and risk EU market lockout because they rely on:

- Paper receipts that can be altered
- Field tools that do not talk to each other
- No unified digital intake across thousands of smallholders
- No lot segregation at the dry mill
- No pre-harvest agronomic support
- No shared view of a fair farm-gate price between buyer, agent and farmer
- Manual out-turn and moisture math, and deductions the farmer cannot check
- No coordination with farmers on buying days

The result: they cannot stop moisture and defect downgrades at the mill, cannot prove which plots a lot came from, and cannot give an EU buyer the plot-level geolocation that buyer must file.

The "15 to 30 percent margin loss" figure from v1.0 is an unverified estimate. The pilot measures it per partner before it is used in sales material.

### EUDR timeline and what it requires

- Large and medium EU operators and traders: **December 30, 2026**. The Commission's simplification package of May 4, 2026 kept this date and did not reopen the regulation's text.
- Micro and small EU operators: **June 30, 2027**
- Soluble coffee and coffee extracts: sources disagree on whether they apply from December 30, 2026 or December 30, 2027. Check the final delegated act before quoting a date. (F8)
- The EU buys about 65% of Uganda's coffee. Uganda exported about 8.8 million bags in the twelve months to early 2026.
- **Uganda is rated "standard risk"** in the EU country benchmarking, not low risk. EU importers buying Ugandan coffee must do full due diligence, including a risk assessment. This makes plot-level evidence from the exporter more valuable. (F7)
- **Regulation (EU) 2025/2650** removed the duty for downstream EU operators and traders to file their own statements. Only the operator who first places the coffee on the EU market files. (F7)

Three points the v1.0 plan had wrong or incomplete:

1. **Who files.** The Due Diligence Statement is filed in the EU Information System by the EU operator (the importer). The Ugandan exporter supplies the geolocation data and evidence. Mwanyi Ai's deliverable is that supply. (P2)
2. **Segregation, not mass balance.** The Commission's FAQ says mass balance does not fulfil EUDR. Coffee for the EU must be kept physically separate from coffee of unknown origin at every stage. (C1)
3. **Two pillars.** Products must be deforestation-free after December 31, 2020 **and** legally produced under Ugandan law. (C2)

## Strategic Architecture: Dual-Engine Decision

The split below is an internal resourcing rule. It does not appear in user-facing copy, where users see only the screens for their role. (C3)

| Engine | Focus | What It Solves | Who Pays |
|--------|-------|---------------|----------|
| **Primary (70%)** | Buyer Utility & Trade | Farm-gate pricing, moisture and out-turn math, export-parity support, buyer purchasing ledger, first-mile intake, segregated lot tracking, EUDR evidence packs | Exporters, cooperative unions, washing stations, dry mills; village agents and hulleries via a standalone utility |
| **Secondary (30%)** | Farmer AI & Agronomy | Planting windows, weather and drying alerts, leaf and berry diagnosis, harvest timing, verified center map | Included in the subscription; free to farmers |
| **Bridge** | Farmer Directory | National indicative prices, verified public collection centers, "Sell Ready" ping | Free |

## Phased build (v1.3)

Buyers come first because they feel the pain every day and they pay. Farmer features come second and are fed by the buyer records.

| Phase | What ships | Why in this order |
|-------|-----------|-------------------|
| **Pilot (locked)** | P0 in [FEATURES.md](FEATURES.md): farmer and plot registry, offline intake and receipts, segregated lots, evidence pack, org admin | Already scaffolded. Proves the evidence pack. |
| **1. Buyer utility** | Moisture and payable weight, out-turn by species, itemized receipts, purchasing ledger, agent price limits and cash float, export-parity calculator | Daily use at the hullery and buying post. This is where segregation fails today, so recording it here is what makes traceability real. |
| **2. Farmer alerts and data** | Weather and dry-season alerts by SMS to farmers already in buyers' records. Agents' plant photos collected and labelled. | Cheap, real-time, no hardware. Builds the Ugandan dataset the crop doctor needs. |
| **3. Farmer AI and buyer map** | Crop doctor trained on Ugandan photos. Opt-in map of buyers and collection centers. Sell Ready by SMS. | Needs the data from Phase 2 and enough buyers on the platform to be worth showing. |
| **Hardware** | Bluetooth scales and moisture meters (buyer side). Farm sensors such as soil sensors and weather stations that feed the Coffee Assistant (farmer side). | Only when a paying customer asks for it. |

## Hard problems we have not solved (v1.3)

These came out of the December 8 strategy discussion. Each needs an answer before the phase it affects.

1. **The buyer map can work against the people who pay.** Middlemen earn partly because farmers do not know prices, and exporters do not want rivals' prices shown beside theirs. A public map helps farmers but can push away buyers. Proposed answer: buyers and centers are listed only if they opt in, as free advertising for supply.
2. **Village agents rarely pay for software.** The payer is the hullery or exporter. Agents use the app because their buyer requires it for cash control and EUDR records.
3. **Two-sided marketplaces are hard to start.** Neither side joins without the other. The marketplace waits until about 50 buyers use the app daily.
4. **Many farmers do not use smartphone apps.** Farmer features go through SMS, voice or the agent's phone first.
5. **The scope is too big for four people.** The concept holds nine or more products. The phases above are the order; nothing starts before the phase before it is in daily use.
6. **The government is building the registry.** See "Relationship to the national registry" below.

## How the Platform Serves Both Audiences

### Smallholder farmers (free)
- **A receipt they keep.** An SMS receipt for every delivery in English or Luganda, with Lumasaba added for the Mbale partner after native review. Sent when the agent's phone syncs. The agent's screen shows a receipt code at the scale.
- **A fair-price explanation.** A public price board with indicative farmgate ranges, source and date shown, and a receipt that itemizes moisture and conversion deductions instead of hiding them.
- **A verified center map (Phase 3).** Locations, buying days, accepted forms and posted prices for collection centers whose organization has opted in.
- **The Coffee Assistant (v1.4).** An all-round coffee helper, not only a photo checker: growing, plant health, harvest and drying, quality, prices and selling, asked through their field agent in the pilot. Weather, dry-season and drying alerts by SMS (Phase 2). Leaf and berry diagnosis retrained on Ugandan photos and harvest timing (Phase 3). Later, readings from third-party farm sensors such as soil sensors give the Assistant each farm's own conditions, so its advice is accurate to that plot. Farmers do not sign in to the app in the pilot. (D8)
- **A quality coach (Phase 3).** Advice tied to the farmer's own receipts: "your last three deliveries lost weight to moisture; dry two more days". No standalone farmer app has these records, which is why this is the farmer feature we can do better than others.

### Exporters, cooperative unions, mill managers and hulleries (paid)
- **Pricing and margin control.** Farm-gate pricing, moisture-to-weight deductions, two-stage out-turn, export-parity support and a purchasing ledger with weighted average cost, agent float and price limits.
- **Buyer-ready EUDR evidence.** Plot geolocation, deforestation risk screening, legality checklist and chain of custody per lot, exported as a file the EU importer can load.
- **Margin protection.** Moisture and defect capture at intake, and a guard that stops unmapped coffee entering an EU-bound lot.
- **Supply-shed visibility.** Buying volumes by agent, mapping progress, and disease reports across the farmer network.

### Village agents and hulleries (standalone utility)
- The pricing, out-turn, receipt and purchasing-ledger tools can be used without the full EUDR lot workflow. This is a candidate entry tier; packaging and price are to be tested with pilot partners.

### EU importers (not a customer, a beneficiary)
- A read-only link to the evidence pack for the lots they buy. They are the reason the exporter pays. (P6)

## Go-to-market and marketplace boundary (v1.2)

- **Primary paying customers stay the B2B trade:** exporters, cooperative unions, washing stations and dry mills. They pay for pricing control, traceability and evidence.
- **Village agents and hulleries get standalone pricing utility.** They can use the pricing, out-turn, receipt and ledger tools without managing EUDR lots. This is how the platform earns daily use at the farm gate before the full compliance workflow.
- **Farmers can see verified nearby collection centers on a map (Phase 3, opt-in).** A center appears only if its organization opts in. The map shows center name, location, buying days, accepted forms and posted prices. It does not show organization identity, farmer records, plot data or another organization's lots. In the pilot, centers are visible only to signed-in staff of their own organization. (D1)
- **EUDR sourcing stays restricted.** Only coffee from registered, mapped, consented plots can enter a segregated lot. The map is a directory, not an open marketplace: no bidding, no cross-organization selling, no anonymous offers.
- **This amends the v1.1 C5 invariant.** Center locations and posted prices become public; organization identity, farmer records and Sell Ready stay restricted.

## Farmer data position (C4, R1)

- The buying organization is the data controller for records it collects. Mwanyi Ai is its processor.
- Consent is recorded at registration, read out in the farmer's language.
- A farmer can get a copy of their own profile and plot data from their organization on request.
- Farmer data is never sold and never shown to another organization.
- A farmer sees national prices and verified public center locations. Personal records, plot data, organization identity and Sell Ready stay limited to the organization(s) the farmer is registered with. (C5, v1.2)

## Pricing (hypotheses to validate with pilot partners) (P4)

| Tier | Monthly | For | Includes |
|------|---------|-----|----------|
| **Starter** | $149 | A washing station or primary cooperative, up to 1,000 farmers | 5 seats, intake, registry, lots, 2,000 SMS a month |
| **Growth** | $499 | A cooperative union or mid-size exporter, up to 10,000 farmers | 25 seats, evidence packs, planting hub, 10,000 SMS a month |
| **Enterprise** | $1,500 | Large exporters, multiple supply sheds | Unlimited seats, importer share links, CSV/ERP exchange, support terms |
| **Usage** | $4 per MT | All tiers | Charged only on tonnes issued in an EUDR evidence pack |

Rules:
- Annual contract, invoiced in the customer's harvest months, in UGX or USD.
- **Sponsored plan:** an exporter can pay for the cooperatives and washing stations that supply it.
- **Standalone buyer utility:** village agents and hulleries can buy the pricing, out-turn and ledger tools without the full compliance workflow. Price and packaging are to be tested with pilot partners.
- SMS beyond the allowance is billed at cost. Receipts are never cut off.
- Pilot partners pay nothing for 30 days and are asked for a signed intent to convert on first accepted pack.

None of these prices has been tested with a buyer. The pilot includes a pricing interview with each partner.

## Success Metrics

### Month 1 (Pilot proof, measured at January 16, 2027) (P1, P7)
- 3 active Ugandan buying organizations
- ≥500 plots mapped with valid geometry and recorded consent
- ≥1 evidence pack for a real segregated lot that validates against the EU GeoJSON file description and that one EU buyer confirms loads in the Information System's acceptance environment
- Stretch: one full 19.2 MT container pack
- ≥50 planting hub sessions (was 150; the hub is P1)

### Operational speed and reliability
- Under 30 seconds median to log an intake offline
- ≥99% of offline records synced within 24 hours of the device regaining network
- Zero receipts lost

### Months 2–6 (Commercial traction)
- 15+ paying organizations in Uganda
- ≥5,000 MT traced, of which the EUDR-pack share is reported separately
- ≥$7,500 subscription MRR. Usage revenue is reported separately.
- ≥40% of registered farmers have received at least one SMS receipt
- Measured change in moisture and defect rejections at pilot mills against their own baseline

## Geographic Expansion Roadmap (P5)

Each phase opens on a gate, not a date.

| Phase | Region | Gate to open | Focus |
|-------|--------|-------------|-------|
| Phase 1 | Uganda | — | 3 pilot partners, 500+ plots, first accepted evidence pack |
| Phase 2 | Rwanda, Tanzania, then Kenya | 10 paying Ugandan organizations and one renewal | Washing stations (Rwanda), AMCOS unions (Tanzania). Kenya last, since its auction and factory system needs different lot logic. Kiswahili reviewed by native speakers. |
| Phase 3 | Ethiopia, Burundi, DRC | Two Phase 2 countries live | Coffee origins. Ethiopia needs Amharic and Afaan Oromo. |
| Option | Côte d'Ivoire, Ghana | Separate decision | These are cocoa origins. The EUDR engine applies, but buyers and national systems differ. |
| Phase 4 | Vietnam, Colombia, Honduras | Phase 3 live | Partner-led |

## Relationship to the national registry (P8)

UCDA was dissolved into MAAIF, whose coffee department now licenses buyers, processors and exporters and publishes prices as the Coffee Directorate. MAAIF has registered coffee farmers and mapped plots since October 2024 and has tendered a second phase to map 1.2 million coffee farms for a national EUDR traceability system. The Commissioner for Coffee Development has said Uganda approved **five traceability service providers** and called approval a requirement for exporters selling to the EU. (F9)

What this means for Mwanyi Ai:

- **We do not compete on mapping.** Import MAAIF farmer and plot data first. Walk a plot only where MAAIF has none.
- **We are the transaction layer above the registry:** buying, receipts, moisture and out-turn, segregated lots and the evidence pack. The registry does none of these.
- **Approval is a gate.** Before the first paid evidence pack we must know whether exporters must use an approved provider. If they must, Mwanyi Ai applies for approval or partners with an approved provider. This is the most important open question in the plan.
- The MAAIF registration number stays a first-class field, CSV import stays, and data exchange with MAAIF stays a partnership goal.

Registration counts are uncertain: sources give between about 500,000 and 1.25 million farmers registered in 2026.

## Regulatory checklist before the first farmer is registered (R1)

- [ ] Ask MAAIF's coffee department whether exporters must use an approved traceability provider, and what approval takes (F9)
- [ ] Consent wording reviewed by a Ugandan lawyer and translated
- [ ] Mwanyi Ai registered with the Personal Data Protection Office. The application needs a cross-border transfer undertaking (hosting is in the EU) and an information security policy. The fee is about UGX 100,000 a year and approval takes 4–7 working days. (F11)
- [ ] Data processing agreement signed with each pilot partner
- [ ] Partner's MAAIF licence number on file
- [ ] SMS sender ID application submitted through Africa's Talking

## Out of Scope for MVP

- Open farmer-to-buyer marketplace, bidding or cross-organization selling. The verified center map is a directory, not a marketplace. Farmers never see another organization's farmer or lot data. (C5, v1.2)
- Payment escrow and mobile money disbursement (Phase 2+)
- Physical logistics and warehousing (Phase 3+)
- Consumer retail app (Phase 4+)
- Filing a Due Diligence Statement on anyone's behalf

---

## Open decisions for the founders (v1.3)

1. Apply to become an approved traceability provider, or partner with one?
2. Should the buyer map be opt-in only, as proposed?
3. Move moisture and payable weight and the itemized receipt into the pilot? They reuse the intake form and are the daily-use features. (D7)
4. ~~Pause the planting hub beyond the photo queue until a buyer is paying?~~ Decided December 11, 2026 (Noah): no. The Assistant is all-round and its written questions are in the pilot as P1. Buyers and exporters stay the first side, farmers the second.
5. Which pilot partners? Pick from Central and Eastern Robusta and Bugisu Arabica, which are harvesting in December and January. Masaka and Western Robusta's main season is May to August. (F10)

## Changelog

- **v1.4 — December 11, 2026:** The farmer-side assistant is the Coffee Assistant, an all-round coffee helper; written questions in the pilot (P1). Farm sensors added as future context for its advice. Open decision 4 closed. Order of the two sides restated: buyers and exporters first, farmers second.
- **v1.3 — December 8, 2026:** Added the one-paragraph summary, the phased build, the hard problems and the open decisions. Rewrote the national registry section (approved providers, UCDA in MAAIF). Added standard-risk benchmarking and Regulation 2025/2650. Marked the soluble-coffee date as unverified. Made the center map opt-in and post-pilot. Added the approval question and PDPO documents to the regulatory checklist. Sources are in [AUDIT_2026-12-08.md](AUDIT_2026-12-08.md).
- **v1.2 — December 8, 2026:** Repositioned around buyer utility and pricing; added the pricing and buyer ledger direction; set the go-to-market boundary (B2B customers, standalone agent/hullery utility, public verified center map, restricted EUDR sourcing); expanded Phase 2 farmer scope.
- **v1.1 — November 30, 2026:** Loophole review amendments.
