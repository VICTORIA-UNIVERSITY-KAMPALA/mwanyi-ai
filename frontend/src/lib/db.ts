import Dexie, { type Table } from "dexie";
import type {
  Consent, Farmer, OpType, OutboxOp, PlantingSession, Plot, PriceRow, Receipt, SellReadyPing,
} from "./types";

export interface PhotoBlob {
  id: string;
  blob: Blob;
  uploadedKey: string | null;
}

export interface Meta {
  key: string;
  value: unknown;
}

/**
 * Everything the field app needs with no network.
 * Every write goes to its table AND to the outbox in one transaction, so a record
 * can never exist locally without also being queued for the server.
 */
class MwanyiDB extends Dexie {
  farmers!: Table<Farmer, string>;
  consents!: Table<Consent, string>;
  plots!: Table<Plot, string>;
  receipts!: Table<Receipt, string>;
  plantingSessions!: Table<PlantingSession, string>;
  pings!: Table<SellReadyPing, string>;
  prices!: Table<PriceRow, string>;
  photos!: Table<PhotoBlob, string>;
  outbox!: Table<OutboxOp, string>;
  meta!: Table<Meta, string>;

  constructor() {
    super("mwanyi");
    this.version(1).stores({
      farmers: "id, fullName, phone, maaifRegistrationNo",
      consents: "id, farmerId",
      plots: "id, farmerId, riskStatus",
      receipts: "id, farmerId, plotId, receiptCode, recordedOfflineAt",
      plantingSessions: "id, farmerId, recordedOfflineAt",
      pings: "id, farmerId, status",
      prices: "id, coffeeType, validDate",
      photos: "id",
      outbox: "id, type, createdAt",
      meta: "key",
    });
  }
}

let _db: MwanyiDB | null = null;
export function db(): MwanyiDB {
  if (!_db) _db = new MwanyiDB();
  return _db;
}

/** Ops that save a record of their own. A "photo" op is queued by sync, never saved here. */
type RecordOp = Exclude<OpType, "photo">;

const TABLE: Record<RecordOp, "farmers" | "consents" | "plots" | "receipts" | "plantingSessions" | "pings"> = {
  farmer: "farmers",
  consent: "consents",
  plot: "plots",
  receipt: "receipts",
  planting_session: "plantingSessions",
  sell_ready_ping: "pings",
};

/** Save a record and queue it for sync, atomically. */
export async function saveAndQueue<T extends { id: string }>(type: RecordOp, record: T): Promise<void> {
  const d = db();
  const table = d[TABLE[type]] as unknown as Table<T, string>;
  await d.transaction("rw", table, d.outbox, async () => {
    await table.put(record);
    await d.outbox.put({ id: record.id, type, payload: record, createdAt: Date.now(), attempts: 0, lastError: null });
  });
}

/** Save several records of different kinds in one transaction (farmer + consent + plot at registration). */
export async function saveManyAndQueue(items: { type: RecordOp; record: { id: string } }[]): Promise<void> {
  const d = db();
  await d.transaction("rw", [d.farmers, d.consents, d.plots, d.receipts, d.plantingSessions, d.pings, d.outbox], async () => {
    let t = Date.now();
    for (const { type, record } of items) {
      await (d[TABLE[type]] as unknown as Table<{ id: string }, string>).put(record);
      // createdAt increases so the outbox drains in dependency order: farmer, consent, plot
      await d.outbox.put({ id: record.id, type, payload: record, createdAt: t++, attempts: 0, lastError: null });
    }
  });
}

/** Resize to at most 1280 px on the long side before storing. Phone photos are 3 to 12 MB otherwise. */
export async function storePhoto(id: string, file: Blob, maxPx = 1280, quality = 0.8): Promise<void> {
  let blob = file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", quality));
  } catch {
    // keep the original if the browser cannot decode it
  }
  await db().photos.put({ id, blob, uploadedKey: null });
}

/** Ask the browser not to evict our data when the phone runs low on space. */
export async function requestPersistence(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
