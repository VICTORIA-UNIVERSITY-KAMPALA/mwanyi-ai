import { api, ApiError } from "./api";
import { db } from "./db";
import { getSession } from "./session";
import { syncErrorReason, type SyncError } from "./sync-state";
import type { Consent, Farmer, OutboxOp, PhotoOp, PlantingSession, Plot, PriceRow, Receipt, SellReadyPing } from "./types";

const BATCH = 25;
const PULL_CURSOR = "pullCursor";

/** One result per op, as returned by POST /v1/sync/push. */
interface PushResult {
  index: number;
  id: string | null;
  status: "created" | "updated" | "duplicate" | "rejected";
  errors: string[];
  warnings?: string[];
  data?: { receipt_code?: string };
}

/** How many times a photo upload is tried before the photo is given up and the reason shown. */
const PHOTO_TRIES = 20;

/** camelCase on the phone, snake_case on the wire. GeoJSON keeps its own key names. */
export function toSnake(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(toSnake);
  if (v && typeof v === "object" && !(v instanceof Blob)) {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>).map(([k, x]) => [
        k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
        k === "geom" || k === "geometry" ? x : toSnake(x),
      ]),
    );
  }
  return v;
}

export function toCamel(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(toCamel);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>).map(([k, x]) => [
        k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase()),
        k === "geom" || k === "geometry" ? x : toCamel(x),
      ]),
    );
  }
  return v;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Turn a local record into the flat operation the API expects (see GET /v1/sync/op-schema).
 * `consent` is the farmer's consent record: the server will not create a farmer without it.
 */
export function toWire(op: OutboxOp, extra: { consent?: Consent; photoKey?: string | null } = {}): Record<string, unknown> {
  switch (op.type) {
    case "farmer": {
      const f = op.payload as Farmer;
      return {
        type: "farmer", id: f.id, full_name: f.fullName, phone_e164: f.phone, preferred_lang: f.preferredLang,
        maaif_registration_no: f.maaifRegistrationNo, land_tenure: f.landTenure, labour_declaration: f.labourDeclaration,
        recorded_offline_at: f.recordedOfflineAt,
        consent: extra.consent ? consentWire(extra.consent) : null,
      };
    }
    case "consent": {
      const c = op.payload as Consent;
      return { type: "consent", farmer_id: c.farmerId, ...consentWire(c) };
    }
    case "plot": {
      const p = op.payload as Plot;
      return {
        type: "plot", id: p.id, farmer_id: p.farmerId, plot_name: p.plotName, coffee_variety: p.coffeeVariety,
        geometry: p.geom,
        // the server measures polygons itself; only a point needs a declared area
        declared_area_hectares: p.geom.type === "Point" ? p.areaHectares : null,
        capture_method: p.captureMethod, capture_accuracy_m: p.captureAccuracyM, recorded_offline_at: p.recordedOfflineAt,
      };
    }
    case "receipt": {
      const r = op.payload as Receipt;
      return {
        type: "intake_receipt", id: r.id, receipt_code: r.receiptCode, farmer_id: r.farmerId, plot_id: r.plotId,
        coffee_form: r.coffeeForm, gross_weight_kg: r2(r.grossWeightKg), net_weight_kg: r2(r.netWeightKg),
        deduction_reason: r.deductionReason, moisture_pct: r.moisturePct == null ? null : r2(r.moisturePct),
        clerk_grade: r.clerkGrade, sample_photo_key: extra.photoKey ?? null,
        unit_price_ugx: r.unitPriceUgx == null ? null : r2(r.unitPriceUgx),
        total_paid_ugx: r.totalPaidUgx == null ? null : r2(r.totalPaidUgx),
        recorded_offline_at: r.recordedOfflineAt,
      };
    }
    case "planting_session": {
      const s = op.payload as PlantingSession;
      return {
        type: "planting_session", id: s.id, farmer_id: s.farmerId, plot_id: s.plotId, feature_type: s.featureType,
        image_key: extra.photoKey ?? null, user_prompt: s.userPrompt ?? null, language: s.language,
        recorded_offline_at: s.recordedOfflineAt,
      };
    }
    case "sell_ready_ping": {
      const p = op.payload as SellReadyPing;
      return { type: "sell_ready_ping", id: p.id, farmer_id: p.farmerId, coffee_form: p.coffeeForm, estimated_kg: r2(p.estimatedKg) };
    }
    case "photo":
      // built in buildWire: it needs the uploaded key and, for planting, the stored session
      throw new Error("photo ops are built by buildWire");
  }
}

function consentWire(c: Consent) {
  return {
    id: c.id, consent_text_version: c.textVersion, language: c.language, granted: c.granted, method: c.method,
    recorded_offline_at: c.recordedOfflineAt,
  };
}

type Upload = { key: string } | { wait: string };

/**
 * Upload a stored photo to its signed URL. A failure never loses the photo: it stays on the
 * phone and its own outbox op tries again on the next sync.
 */
async function uploadPhoto(blobId: string, kind: PhotoOp["kind"]): Promise<Upload> {
  const d = db();
  const photo = await d.photos.get(blobId);
  if (!photo) return { wait: "photo missing on this phone" };
  if (photo.uploadedKey) return { key: photo.uploadedKey };
  try {
    const { key, url } = await api<{ key: string; url: string }>("/v1/sync/upload-url", { method: "POST", json: { kind, content_type: "image/jpeg" } });
    const put = await fetch(url, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: photo.blob });
    if (!put.ok) return { wait: `photo upload failed (${put.status})` };
    await d.photos.update(blobId, { uploadedKey: key });
    return { key };
  } catch (e) {
    return { wait: e instanceof ApiError ? e.message : "photo upload failed, no network" };
  }
}

/** The key of a photo that is already uploaded, without touching the network. */
async function uploadedKey(blobId: string | null): Promise<string | null> {
  return blobId ? ((await db().photos.get(blobId))?.uploadedKey ?? null) : null;
}

/**
 * The wire op for an outbox op, or `{ wait }` when it cannot be sent yet.
 * Records go without waiting for their photo. The photo follows as its own op, so a slow
 * or failed upload never holds back a receipt.
 */
async function buildWire(op: OutboxOp): Promise<Record<string, unknown> | { wait: string }> {
  const d = db();
  switch (op.type) {
    case "farmer": {
      const consent = (await d.consents.where("farmerId").equals(op.id).toArray()).find((c) => c.granted);
      return toWire(op, { consent });
    }
    case "receipt":
      return toWire(op, { photoKey: await uploadedKey((op.payload as Receipt).photoBlobId) });
    case "planting_session":
      return toWire(op, { photoKey: await uploadedKey((op.payload as PlantingSession).photoBlobId) });
    case "photo": {
      const p = op.payload as PhotoOp;
      const up = await uploadPhoto(p.blobId, p.kind);
      if ("wait" in up) return up;
      if (p.kind === "sample") return { type: "intake_photo", id: p.recordId, sample_photo_key: up.key };
      // A planting session sent again with its key: the server fills in a missing image key.
      const s = await d.plantingSessions.get(p.recordId);
      if (!s) return { wait: "planting session missing on this phone" };
      return toWire({ ...op, type: "planting_session", id: s.id, payload: s }, { photoKey: up.key });
    }
    default:
      return toWire(op);
  }
}

/** The records an op needs the server to have first: a plot needs its farmer, a receipt its farmer and plot. */
export function parentsOf(op: OutboxOp): string[] {
  switch (op.type) {
    case "consent": return [(op.payload as Consent).farmerId];
    case "plot": return [(op.payload as Plot).farmerId];
    case "receipt": {
      const r = op.payload as Receipt;
      return r.plotId ? [r.farmerId, r.plotId] : [r.farmerId];
    }
    case "planting_session": {
      const s = op.payload as PlantingSession;
      return [s.farmerId, s.plotId].filter((x): x is string => !!x);
    }
    case "sell_ready_ping": return [(op.payload as SellReadyPing).farmerId];
    case "photo": return [(op.payload as PhotoOp).recordId];
    default: return [];
  }
}

const LABEL: Record<OutboxOp["type"], string> = {
  farmer: "farmer", consent: "consent", plot: "plot", receipt: "receipt",
  planting_session: "question to the Assistant", sell_ready_ping: "sell-ready ping", photo: "photo",
};

/**
 * Put waiting ops in an order the server can accept: every record after the records it needs.
 * The server runs one batch in order, so a parent placed earlier in the same batch is enough.
 *
 * `ops` is every op still in the outbox, oldest first. Returns the ops that can go now, in
 * order, and for each op that cannot, the reason. An op waits while a record it needs is
 * rejected or held; it goes as soon as that record is fixed and sent. Editing a farmer gives
 * its op a newer createdAt than its plots, which is why order by time alone is not enough.
 */
export function orderForSend(ops: OutboxOp[], skip: Set<string>): { ready: OutboxOp[]; waiting: Map<string, string> } {
  const byId = new Map(ops.map((o) => [o.id, o]));
  const ready: OutboxOp[] = [];
  const placed = new Set<string>();
  const waiting = new Map<string, string>();

  // Why an op cannot go, or null when it can. A parent that is not in the outbox is already on the server.
  const blocker = (op: OutboxOp, seen: Set<string>): string | null => {
    for (const pid of parentsOf(op)) {
      const parent = byId.get(pid);
      if (!parent || placed.has(pid)) continue;
      const name = LABEL[parent.type];
      if (isRejected(parent)) return `waiting for the ${name} it belongs to, which was not accepted. Fix that first.`;
      if (skip.has(pid) || seen.has(pid)) return `waiting for the ${name} it belongs to.`;
      const why = blocker(parent, new Set(seen).add(op.id));
      if (why) return `waiting for the ${name} it belongs to.`;
      place(parent);
    }
    return null;
  };
  const place = (op: OutboxOp) => { if (!placed.has(op.id)) { placed.add(op.id); ready.push(op); } };

  for (const op of ops) {
    if (placed.has(op.id) || isRejected(op) || skip.has(op.id)) continue;
    const why = blocker(op, new Set());
    if (why) waiting.set(op.id, why); else place(op);
  }
  return { ready, waiting };
}

/** After the server accepts a record, queue its photo if the photo did not go with it. */
async function queuePhoto(op: OutboxOp, wire: Record<string, unknown>): Promise<void> {
  const blobId = op.type === "receipt" ? (op.payload as Receipt).photoBlobId
    : op.type === "planting_session" ? (op.payload as PlantingSession).photoBlobId : null;
  const sentKey = op.type === "receipt" ? wire.sample_photo_key : wire.image_key;
  if (!blobId || sentKey) return;
  const payload: PhotoOp = { recordId: op.id, blobId, kind: op.type === "receipt" ? "sample" : "planting" };
  await db().outbox.put({ id: `photo:${op.id}`, type: "photo", payload, createdAt: Date.now(), attempts: 0, lastError: null });
}

/** Keep the phone's copy of a receipt in step with the code the server gave it. */
async function applyResult(op: OutboxOp, r: PushResult): Promise<void> {
  const code = r.data?.receipt_code;
  if (op.type === "receipt" && code && code !== (op.payload as Receipt).receiptCode) {
    await db().receipts.update(op.id, { receiptCode: code });
  }
}

export interface SyncOutcome {
  pushed: number;
  rejected: number;
  remaining: number;
  error: string | null;
  /** Things the server changed or noted, such as a receipt code it had to renumber. */
  warnings: string[];
}

export const SYNC_WARNINGS = "syncWarnings";

let running: Promise<SyncOutcome> | null = null;

/**
 * Drain the outbox, oldest first, in batches.
 *
 * - Every op carries the record's client UUIDv7. The server upserts by ID, so sending
 *   the same op twice (a dropped response, a retry) cannot create a duplicate.
 * - created, updated and duplicate all mean the server has the record: the op is removed.
 * - rejected means the server will never accept it as it is. The op is kept with the
 *   reason so a person can see and fix it. It is not retried automatically.
 * - A network failure leaves everything in place for the next run.
 */
export function syncNow(): Promise<SyncOutcome> {
  if (running) return running;
  running = run().finally(() => { running = null; });
  return running;
}

export const isRejected = (o: OutboxOp) => !!o.lastError?.startsWith("rejected:");

/** The records the server sent back, each with what it is and the reason the server gave. */
export function sentBack(ops: OutboxOp[]): { id: string; what: string; why: string }[] {
  return ops.filter(isRejected).map((o) => ({ id: o.id, what: LABEL[o.type], why: (o.lastError ?? "").replace(/^rejected:\s*/, "") }));
}

/**
 * Put the records the server sent back into the queue again, for one more try. Only a person asks for
 * this, with "Send again" in the menu. If the server still refuses one, it is marked as sent back again.
 */
export async function retryRejected(): Promise<void> {
  const d = db();
  const back = (await d.outbox.toArray()).filter(isRejected);
  await Promise.all(back.map((o) => d.outbox.update(o.id, { lastError: null })));
}

/** The meta key of the last sync that did not finish: a SyncError, with the time and a plain reason. */
export const SYNC_ERROR = "lastSyncError";

async function run(): Promise<SyncOutcome> {
  const d = db();
  const out: SyncOutcome = { pushed: 0, rejected: 0, remaining: 0, error: null, warnings: [] };
  const session = getSession();
  if (!session) return { ...out, remaining: await d.outbox.count(), error: "Sign in to sync." };
  // A demo sign-in has no server to send to (app/login/page.tsx). It does not try, so it records no failure.
  if (session.token === "demo") return { ...out, remaining: await d.outbox.count(), error: "Demo. Nothing is sent." };
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { ...out, remaining: await d.outbox.count() };

  // Ops that cannot go in this run (a photo that would not upload). Skipped until the next run.
  const held = new Set<string>();
  try {
    for (;;) {
      const { ready, waiting } = orderForSend(await d.outbox.orderBy("createdAt").toArray(), held);
      for (const [id, why] of waiting) {
        // not counted as an attempt: the op itself is fine, it goes once its parent does
        await d.outbox.update(id, { lastError: why });
        held.add(id);
      }
      const candidates = ready.slice(0, BATCH);
      if (candidates.length === 0) break;
      // One at a time, so photo uploads do not compete for a weak connection.
      const ops: OutboxOp[] = [];
      const wire: Record<string, unknown>[] = [];
      for (const op of candidates) {
        // a parent that could not be built in this batch holds its children back too
        if (parentsOf(op).some((p) => held.has(p))) { held.add(op.id); continue; }
        const w = await buildWire(op);
        if ("wait" in w && typeof w.wait === "string") {
          held.add(op.id);
          const attempts = op.attempts + 1;
          const lastError = attempts >= PHOTO_TRIES ? `rejected: ${w.wait}. Tried ${attempts} times.` : w.wait;
          await d.outbox.update(op.id, { attempts, lastError });
          continue;
        }
        ops.push(op); wire.push(w);
      }
      if (ops.length === 0) continue;
      const res = await api<{ results: PushResult[] }>("/v1/sync/push", { method: "POST", json: { ops: wire } });
      let progressed = false;
      const refused = new Set<string>();
      for (let i = 0; i < ops.length; i++) {
        const op = ops[i];
        const r = res.results.find((x) => x.index === i) ?? res.results.find((x) => x.id === op.id);
        if (r?.warnings?.length) out.warnings.push(...r.warnings);
        const parentRefused = parentsOf(op).find((p) => refused.has(p));
        if (r?.status === "rejected") refused.add(op.id);
        if (r?.status === "rejected" && parentRefused) {
          // Rejected only because its parent was. Keep it: it goes again once the parent is fixed.
          const parent = ops.find((o) => o.id === parentRefused);
          await d.outbox.update(op.id, { lastError: `waiting for the ${parent ? LABEL[parent.type] : "record"} it belongs to, which was not accepted. Fix that first.` });
          held.add(op.id); progressed = true;
        } else if (r && r.status !== "rejected") {
          await applyResult(op, r);
          await queuePhoto(op, wire[i]);
          await d.outbox.delete(op.id); out.pushed++; progressed = true;
        } else if (r) {
          await d.outbox.update(op.id, { attempts: op.attempts + 1, lastError: `rejected: ${r.errors.join(" ") || "not accepted"}` });
          out.rejected++; progressed = true;
        } else {
          await d.outbox.update(op.id, { attempts: op.attempts + 1, lastError: "no result from server" });
        }
      }
      if (!progressed) break; // nothing moved: stop and try again later instead of spinning
    }
    if (out.warnings.length) {
      const old = ((await d.meta.get(SYNC_WARNINGS))?.value as string[] | undefined) ?? [];
      await d.meta.put({ key: SYNC_WARNINGS, value: [...old, ...out.warnings].slice(-20) });
    }
    await pull();
    await d.meta.put({ key: "lastSyncAt", value: Date.now() });
    await d.meta.delete(SYNC_ERROR);
  } catch (e) {
    out.error = e instanceof ApiError ? e.message : "Sync failed.";
    // Kept so the menu can say why, also for a run nobody pressed for. Cleared by the next run that finishes.
    const failed: SyncError = { at: Date.now(), reason: e instanceof ApiError ? syncErrorReason(e.status, e.message) : syncErrorReason(null) };
    try { await d.meta.put({ key: SYNC_ERROR, value: failed }); } catch { /* the reason is a convenience; the outbox is untouched */ }
  }
  out.remaining = await d.outbox.count();
  return out;
}

interface WireFarmer {
  id: string; full_name: string; phone_e164: string | null; preferred_lang: string; maaif_registration_no: string | null;
  land_tenure: Farmer["landTenure"]; labour_declaration: boolean | null; recorded_offline_at: string;
}
interface WirePlot {
  id: string; farmer_id: string; plot_name: string | null; coffee_variety: Plot["coffeeVariety"] | null; area_hectares: string | number;
  geometry: Plot["geom"]; capture_method: string; capture_accuracy_m: string | number | null; eudr_risk_status: Plot["riskStatus"];
  recorded_offline_at: string;
}
interface WirePrice {
  id?: string; district: string | null; coffee_type: PriceRow["coffeeType"]; price_min_ugx_per_kg: string | number;
  price_max_ugx_per_kg: string | number; source: string; valid_date: string;
}
interface WireSession {
  id: string; detected_condition: string | null; severity_level: PlantingSession["severityLevel"]; confidence: string | number | null;
  ai_recommendation: string | null;
}

export const farmerFromWire = (f: WireFarmer): Farmer => ({
  id: f.id, fullName: f.full_name, phone: f.phone_e164, preferredLang: f.preferred_lang === "en" ? "en" : "lg",
  maaifRegistrationNo: f.maaif_registration_no, landTenure: f.land_tenure, labourDeclaration: f.labour_declaration,
  recordedOfflineAt: f.recorded_offline_at,
});

export const plotFromWire = (p: WirePlot): Plot => ({
  id: p.id, farmerId: p.farmer_id, plotName: p.plot_name ?? "", coffeeVariety: p.coffee_variety ?? "mixed",
  areaHectares: Number(p.area_hectares), geom: p.geometry,
  captureMethod: p.capture_method === "single_point" ? "single_point" : "walked_polygon",
  captureAccuracyM: p.capture_accuracy_m == null ? null : Number(p.capture_accuracy_m), riskStatus: p.eudr_risk_status,
  recordedOfflineAt: p.recorded_offline_at,
});

export const priceFromWire = (p: WirePrice): PriceRow => ({
  // the public price row carries no id, so one is built from what makes it unique
  id: p.id ?? `${p.coffee_type}|${p.district ?? ""}|${p.valid_date}`, district: p.district, coffeeType: p.coffee_type, priceMinUgxPerKg: Number(p.price_min_ugx_per_kg),
  priceMaxUgxPerKg: Number(p.price_max_ugx_per_kg), source: p.source, validDate: p.valid_date,
});

/** Bring down farmers, plots (with their risk status), consents and prices changed since the last pull. */
async function pull(): Promise<void> {
  const d = db();
  const cursor = ((await d.meta.get(PULL_CURSOR))?.value as string | undefined) ?? "";
  const res = await api<{
    cursor: string; farmers: WireFarmer[]; plots: WirePlot[]; prices: WirePrice[];
    consents: { id: string; farmer_id: string; consent_text_version: string; language: string; granted: boolean; method: Consent["method"]; recorded_offline_at: string; withdrawn_at: string | null }[];
  }>(`/v1/sync/pull${cursor ? `?since=${encodeURIComponent(cursor)}` : ""}`);

  // Never overwrite a record that still has an unsent local change.
  const pending = new Set((await d.outbox.toArray()).map((o) => o.id));
  const fresh = <T extends { id: string }>(rows: T[]) => rows.filter((r) => !pending.has(r.id));

  await d.transaction("rw", d.farmers, d.plots, d.consents, d.prices, d.meta, async () => {
    await d.farmers.bulkPut(fresh(res.farmers.map(farmerFromWire)));
    await d.plots.bulkPut(fresh(res.plots.map(plotFromWire)));
    await d.consents.bulkPut(fresh(res.consents.map((c): Consent => ({
      id: c.id, farmerId: c.farmer_id, textVersion: c.consent_text_version, language: c.language === "lg" ? "lg" : "en",
      granted: c.granted && !c.withdrawn_at, method: c.method, recordedOfflineAt: c.recorded_offline_at,
    }))));
    await d.prices.bulkPut(res.prices.map(priceFromWire));
    await d.meta.put({ key: PULL_CURSOR, value: res.cursor });
  });

  await pullPlantingAnswers();
}

/** Fill in the Assistant's answers to photos and written questions sent earlier. */
async function pullPlantingAnswers(): Promise<void> {
  const d = db();
  const waiting = (await d.plantingSessions.toArray()).filter((s) => !s.aiRecommendation);
  if (waiting.length === 0) return;
  try {
    const rows = await api<WireSession[]>("/v1/planting/sessions?limit=50");
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const s of waiting) {
      const r = byId.get(s.id);
      if (r?.ai_recommendation) {
        await d.plantingSessions.update(s.id, {
          detectedCondition: r.detected_condition, severityLevel: r.severity_level,
          confidence: r.confidence == null ? null : Number(r.confidence), aiRecommendation: r.ai_recommendation,
        });
      }
    }
  } catch {
    // answers are a convenience; a failure here must not fail the sync
  }
}

/**
 * Start syncing on every trigger we can get. Background Sync exists only in Chromium,
 * so it is one trigger among several, never the only one.
 */
export function startAutoSync(onChange: (o: SyncOutcome) => void): () => void {
  const go = () => { void syncNow().then(onChange); };
  const onVisible = () => { if (document.visibilityState === "visible") go(); };
  window.addEventListener("online", go);
  document.addEventListener("visibilitychange", onVisible);
  const timer = window.setInterval(go, 60_000);
  go();
  return () => {
    window.removeEventListener("online", go);
    document.removeEventListener("visibilitychange", onVisible);
    window.clearInterval(timer);
  };
}
