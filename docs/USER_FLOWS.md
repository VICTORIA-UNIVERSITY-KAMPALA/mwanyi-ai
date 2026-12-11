# Mwanyi Ai — User Flows

**Version 1.3.** Amended December 8, 2026: the sample receipt follows the form and grade rules in [FEATURES.md](FEATURES.md), and the farmer flow shows what comes after the pilot. References like (D5) point to [AUDIT_2026-12-08.md](AUDIT_2026-12-08.md). Version 1.1 was amended after the loophole review; references like (T1) point to [LOOPHOLE_ANALYSIS.md](LOOPHOLE_ANALYSIS.md).

Example prices in this file are illustrative only.

## Flow A: Exporter Compliance Manager — Evidence Pack for an EU Buyer

**User:** Compliance manager at a mid-sized Ugandan exporter
**Goal:** Give the EU importer the geolocation file and evidence it needs to file its own Due Diligence Statement (P2)

1. **Open `/dashboard`** → mapping progress, lots by EUDR stream, plots needing review
2. **Resolve reviews** → for each plot marked `needs_review`, look at the screening evidence and decide, with a note
3. **Open the export lot in `/lots`** → check lineage:
   - Farm Receipt → Collection Batch → Dry Mill Lot → Export Lot
   - Every source is in the `eudr_segregated` stream. The system refused anything else at the time it was added. (C1)
   - Input and output weights reconcile
4. **Issue the evidence pack** → GeoJSON of plots, chain of custody, screening report, legality checklist, manifest with checksums
5. **Share with the buyer** → send the read-only link, or download the files
6. **Buyer uploads the GeoJSON** to the EU Information System and files the statement. That step, and customs clearance, belong to the buyer.

---

## Flow B: Washing Station / Buying Clerk — Offline Intake

**User:** Clerk at a washing station in Bugisu/Mbale
**Goal:** Record deliveries, pay on a grade, give the farmer a receipt, with or without network (T1)

1. **Open `/intake`** on an Android phone. The unsynced count shows at the top.
2. **Farmer arrives** → clerk:
   - Finds the farmer by name or phone, or registers them (Flow C, step 8)
   - Picks the plot. If the plot is unmapped or not `low_risk`, the screen says this delivery is conventional.
   - Picks coffee form
   - Enters gross weight, net weight (with reason if different), moisture %
   - Sets the grade: Premium, FAQ, Substandard or Ungraded. **This grade sets the price.**
   - Optionally photographs the sample tray
3. **Receipt on screen, at once, offline** → weight, grade, amount, and a receipt code such as `MBL-7K2Q`. The farmer can copy the code down.
4. **Record waits in the outbox** until the phone finds network.
5. **On sync** the server:
   - Sends the SMS receipt in the farmer's language, from a reviewed template:
     "Mwanyi Ai: 48.0 kg kiboko, grade Premium. UGX 276,000. Receipt MBL-7K2Q." (D5)
   - Runs the AI defect scan on the photo and stores it beside the clerk's grade. A large gap is flagged to the manager. The payout does not change.
6. **End of day** → manager groups receipts into a collection batch in `/lots`. Segregated and conventional receipts go to separate batches. The system refuses to mix them into a segregated batch.

---

## Flow C: Field Buying Agent & Agronomist

**User:** Field agent visiting collection centers and farms
**Goal:** Buy, map plots, and answer farmers' coffee questions with the Assistant

Home screen has three actions: **Buy**, **Register farmer**, **Ask the Assistant**. (C3; v1.4: the Assistant replaces "Check a plant")

### At the buying post
1. **Buy** → as Flow B
2. **Flag quality** → high moisture or defects: advise re-drying. The receipt records the deduction reason.

### On farm visits: the Coffee Assistant (v1.4)
3. **Ask the Assistant** (P1) → a written question on anything about coffee (growing, plant health, harvest and drying, quality, prices, selling), or a photo of leaves, berries or twigs. Quick topics: Prices, Drying, Sick plant, Selling, Quality.
4. Online: an answer in seconds. Offline: the question or photo queues and the answer arrives after sync. The conversation stays on the phone.
5. Answers use what the app knows about this farmer (receipts and deductions, posted prices, the forecast, and in future farm sensor readings) and say which records they used.
6. For a photo, the answer names the likely condition (Coffee Leaf Rust, Coffee Berry Disease, Black Coffee Twig Borer), a severity and a confidence. Low confidence says "show this to your agronomist". Chemical products appear only if they are on the partner's approved list. (T8)
7. The session is logged against the plot for the organization.

### Registering and mapping
7. **Register farmer** → read the consent text aloud in the farmer's language and record the answer. No consent, no record. (R1)
8. Enter name, phone if they have one, language, MAAIF registration number, land-use basis.
9. **Capture the plot** → walk the boundary. The screen shows the trace, live GPS accuracy and area. No map tiles are needed. (T6)
   - Polygon is the default for all plots and required at 4 ha and above
   - A single point is allowed under 4 ha, with declared area
   - Capture warns above 10 m accuracy and refuses above 20 m
10. **Sync** → server validates the geometry, flags overlaps, and runs deforestation risk screening.

---

## Flow D: Smallholder Farmer — Free Access

**User:** Smallholder with 0.5–3 ha and a feature phone or basic Android
**Goal:** A receipt for every sale, a fair idea of the price, crop help

No login is needed in the pilot. (C3)

1. **Sells coffee** → sees the receipt on the agent's screen and can note the receipt code.
2. **Gets an SMS receipt** when the agent's phone syncs, in English or Luganda (Lumasaba once reviewed).
3. **Checks the price board** → a public web page with national indicative farmgate ranges, source and date. It shows no buyer names. (C5)
4. **Asks the agent to raise a "Sell Ready" ping** (P1) → "about 100 kg kiboko". It goes only to the organization the farmer is registered with.
5. **Gets coffee advice** through the agent's Assistant: plant health, drying, quality, prices and selling. Later, directly, and with readings from sensors on their own farm.
6. **Can ask for a copy** of their own profile and plot data from their organization. (C4)

Sell Ready by SMS and WhatsApp advice come after the pilot. (T3)

**After the pilot (v1.3):**
7. **Gets weather and dry-season alerts by SMS** for their plot's location, such as a rain warning while kiboko is drying. (Phase 2)
8. **Gets quality advice tied to their own receipts**, such as how to cut moisture deductions. (Phase 3)
9. **Sees nearby collection centers on a public map**, only for centers whose organization has opted in. (Phase 3)

---

## Flow E: Language Switcher

**User:** Any staff user
**Goal:** Use the app in their language

1. **Tap the language selector** → English or Luganda in the pilot.
2. UI strings switch. They come from a string catalogue, one file per language.
3. SMS receipts follow the **farmer's** preferred language, from the template catalogue.
4. A language is offered only after a native speaker has reviewed its strings. The Kiswahili samples in v1.0 of this file contained errors and were removed. Kiswahili ships with the Kenya and Tanzania phase. (P3)

---

## Flow F: Organization Admin — Setup (new, P6)

**User:** Operations lead at a partner organization
**Goal:** Get the team working on day one

1. **Sign in** with the phone number Mwanyi Ai enrolled.
2. **Invite users** → phone, name, role.
3. **Add collection centers** → name, district, location, buying days, accepted forms, scale verification date.
4. **Post prices** per center and coffee form.
5. **Import existing farmer lists** by CSV. (P8)
6. **Watch device status** → which agents have unsynced records.

---

## Flow G: EU Importer — Receiving Evidence (new, P6)

**User:** Compliance officer at an EU coffee importer
**Goal:** Get plot geolocation and supporting evidence for a purchase

1. **Opens the share link** from the exporter. No account needed. The link expires.
2. **Sees** lot summary, plot count, weights, screening summary, and the manifest checksum.
3. **Downloads** the GeoJSON and supporting files.
4. **Uploads** the GeoJSON to the EU Information System as part of their own statement.
