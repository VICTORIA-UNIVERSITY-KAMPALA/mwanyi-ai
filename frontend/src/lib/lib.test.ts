import { describe, expect, it } from "vitest";
import {
  areaHectares, averageFixes, checkPlot, distanceM, gradeAccuracy, polygonFromRing, selfIntersects, thin,
  type LngLat,
} from "./geo";
import { normalizeUgPhone } from "./phone";
import { intakeFieldErrors, likelyStream, receiptCode, totalUgx, validateIntake } from "./receipt";
import { homeFor, navFor, shellNavFor } from "./session";
import { orderForSend, plotFromWire, toCamel, toSnake, toWire } from "./sync";
import type { OutboxOp } from "./types";
import { uuidTimestamp, uuidv7 } from "./uuid";

// A 100 m x 100 m square near Mbale (1 ha). 1 degree of latitude is about 111,195 m.
const D = 100 / 111_195;
const LAT = 1.08, LNG = 34.17;
const DX = D / Math.cos((LAT * Math.PI) / 180);
const SQUARE: LngLat[] = [[LNG, LAT], [LNG + DX, LAT], [LNG + DX, LAT + D], [LNG, LAT + D]];

describe("uuidv7", () => {
  it("has version 7, the RFC variant, and embeds the time", () => {
    const now = 1_796_000_000_000;
    const id = uuidv7(now);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuidTimestamp(id)).toBe(now);
  });
  it("sorts by creation time and does not repeat", () => {
    const a = uuidv7(1000), b = uuidv7(2000);
    expect(a < b).toBe(true);
    expect(new Set(Array.from({ length: 500 }, () => uuidv7())).size).toBe(500);
  });
});

describe("geo", () => {
  it("measures a 1 ha square within 1 %", () => {
    expect(areaHectares(SQUARE)).toBeGreaterThan(0.99);
    expect(areaHectares(SQUARE)).toBeLessThan(1.01);
  });
  it("measures distance", () => {
    expect(distanceM(SQUARE[0], SQUARE[1])).toBeGreaterThan(99);
    expect(distanceM(SQUARE[0], SQUARE[1])).toBeLessThan(101);
  });
  it("detects a boundary that crosses itself", () => {
    expect(selfIntersects(SQUARE)).toBe(false);
    expect(selfIntersects([SQUARE[0], SQUARE[2], SQUARE[1], SQUARE[3]])).toBe(true);
  });
  it("grades GPS accuracy at the 10 m and 20 m thresholds", () => {
    expect(gradeAccuracy(6)).toBe("good");
    expect(gradeAccuracy(10)).toBe("good");
    expect(gradeAccuracy(14)).toBe("warn");
    expect(gradeAccuracy(20)).toBe("warn");
    expect(gradeAccuracy(21)).toBe("refuse");
  });
  it("averages fixes, trusting accurate ones more and ignoring unusable ones", () => {
    const avg = averageFixes([
      { lng: 34.0, lat: 1.0, accuracy: 4, at: 1 },
      { lng: 34.001, lat: 1.0, accuracy: 16, at: 2 },
      { lng: 40, lat: 9, accuracy: 300, at: 3 },
    ])!;
    expect(avg.lng).toBeGreaterThan(34.0);
    expect(avg.lng).toBeLessThan(34.0002);
    expect(averageFixes([{ lng: 34, lat: 1, accuracy: 50, at: 1 }])).toBeNull();
  });
  it("drops jitter points closer than 3 m", () => {
    const tiny = 1 / 111_195; // 1 m
    expect(thin([[LNG, LAT], [LNG, LAT + tiny], [LNG, LAT + 5 * tiny]])).toHaveLength(2);
  });
  it("closes the ring and rounds to six decimals", () => {
    const g = polygonFromRing(SQUARE);
    if (g.type !== "Polygon") throw new Error("expected polygon");
    const ring = g.coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(String(ring[1][0]).split(".")[1].length).toBeLessThanOrEqual(6);
  });
  it("accepts a good walked plot", () => {
    const c = checkPlot(polygonFromRing(SQUARE), null, 6);
    expect(c.ok).toBe(true);
    expect(c.areaHa).toBeCloseTo(1, 1);
  });
  it("refuses a point for 4 ha or more, a point with no area, and weak GPS", () => {
    const pt = { type: "Point" as const, coordinates: [LNG, LAT] as LngLat };
    expect(checkPlot(pt, 3.9, 8).ok).toBe(true);
    expect(checkPlot(pt, 4, 8).ok).toBe(false);
    expect(checkPlot(pt, null, 8).ok).toBe(false);
    expect(checkPlot(pt, 1, 25).ok).toBe(false);
    expect(checkPlot(pt, 1, 15).warnings).toHaveLength(1);
  });
  it("refuses geometry outside Uganda, crossing itself, or with too few corners", () => {
    expect(checkPlot({ type: "Point", coordinates: [36.8, -1.3] }, 1, 5).ok).toBe(false); // Nairobi
    expect(checkPlot(polygonFromRing([SQUARE[0], SQUARE[2], SQUARE[1], SQUARE[3]]), null, 5).ok).toBe(false);
    expect(checkPlot({ type: "Polygon", coordinates: [[SQUARE[0], SQUARE[1]]] }, null, 5).ok).toBe(false);
  });
});

describe("receipt", () => {
  it("makes a short code with no look-alike characters", () => {
    const code = receiptCode("Mbale Union");
    expect(code).toMatch(/^MBA-[34679ACDEFGHJKMNPQRTUVWXY]{4}$/);
    expect(receiptCode("")).toMatch(/^MWA-/);
  });
  it("computes the total", () => {
    expect(totalUgx(48, 1650)).toBe(79_200);
  });
  it("validates weights and asks for a deduction reason", () => {
    const ok = { grossKg: 50, netKg: 48, moisturePct: 12, deductionReason: "sack", unitPriceUgx: 1650 };
    expect(validateIntake(ok)).toEqual([]);
    expect(validateIntake({ ...ok, deductionReason: " " })).toHaveLength(1);
    expect(validateIntake({ ...ok, netKg: 51 })).toHaveLength(1);
    expect(validateIntake({ ...ok, grossKg: 0, netKg: 0 }).length).toBeGreaterThan(0);
    expect(validateIntake({ ...ok, moisturePct: 95 })).toHaveLength(1);
  });
  it("names the field each intake error belongs to", () => {
    const ok = { grossKg: 50, netKg: 48, moisturePct: 12, deductionReason: "sack", unitPriceUgx: 1650 };
    expect(intakeFieldErrors(ok)).toEqual({});
    expect(Object.keys(intakeFieldErrors({ ...ok, deductionReason: "" }))).toEqual(["reason"]);
    expect(Object.keys(intakeFieldErrors({ ...ok, netKg: 51 }))).toEqual(["net"]);
    expect(Object.keys(intakeFieldErrors({ ...ok, grossKg: 0, netKg: 0 }))).toEqual(["gross", "net"]);
    expect(Object.keys(intakeFieldErrors({ ...ok, moisturePct: 95, unitPriceUgx: -1 }))).toEqual(["moisture", "price"]);
  });
  it("calls a delivery segregated only with a low-risk plot and consent", () => {
    expect(likelyStream({ riskStatus: "low_risk" }, true)).toBe("eudr_segregated");
    expect(likelyStream({ riskStatus: "low_risk" }, false)).toBe("conventional");
    expect(likelyStream({ riskStatus: "not_screened" }, true)).toBe("conventional");
    expect(likelyStream({ riskStatus: "needs_review" }, true)).toBe("conventional");
    expect(likelyStream(null, true)).toBe("conventional");
  });
});

describe("phone", () => {
  it("normalizes Ugandan mobile numbers", () => {
    for (const n of ["0772123456", "772123456", "+256772123456", "256 772 123 456", "0772-123-456"])
      expect(normalizeUgPhone(n)).toBe("+256772123456");
    expect(normalizeUgPhone("12345")).toBeNull();
    expect(normalizeUgPhone("+254712345678")).toBeNull();
  });
});

describe("roles", () => {
  it("gives field roles the field screens only", () => {
    const keys = navFor("buying_agent").map((n) => n.key);
    expect(keys).toEqual(["intake", "farmers", "planting", "market"]);
    expect(keys).not.toContain("admin");
    expect(homeFor("buying_agent")).toBe("/intake");
  });
  it("gives only the org admin the admin screen", () => {
    expect(navFor("org_admin").map((n) => n.key)).toContain("admin");
    expect(navFor("exporter_manager").map((n) => n.key)).not.toContain("admin");
    expect(navFor("mill_manager").map((n) => n.key)).not.toContain("admin");
    expect(homeFor("exporter_manager")).toBe("/dashboard");
  });

  it("gives the shell two links each side of the name and puts the rest in the menu", () => {
    for (const role of ["org_admin", "exporter_manager", "mill_manager", "buying_agent", "agronomist"] as const) {
      const s = shellNavFor(role);
      expect(s.left).toHaveLength(2);
      expect(s.right).toHaveLength(2);
      expect([...s.left, ...s.right, ...s.more].map((n) => n.key).sort()).toEqual(navFor(role).map((n) => n.key).sort());
    }
    expect(shellNavFor("org_admin").right.map((n) => n.key)).toContain("admin");
    expect(shellNavFor("org_admin").more.map((n) => n.key)).toEqual(["market"]);
  });
});

describe("wire format", () => {
  it("converts key case both ways and leaves GeoJSON untouched", () => {
    const geom = { type: "Point", coordinates: [34.17, 1.08] };
    const wire = toSnake({ fullName: "A", recordedOfflineAt: "x", geom, nested: { plotId: 1 } }) as Record<string, unknown>;
    expect(wire).toEqual({ full_name: "A", recorded_offline_at: "x", geom, nested: { plot_id: 1 } });
    expect(toCamel(wire)).toEqual({ fullName: "A", recordedOfflineAt: "x", geom, nested: { plotId: 1 } });
  });
});

describe("sync operations", () => {
  const base = { createdAt: 1, attempts: 0, lastError: null };
  it("sends a new farmer with consent embedded, because the server refuses one without", () => {
    const farmer = { id: "f1", fullName: "Nambozo Grace", phone: null, preferredLang: "lg", maaifRegistrationNo: null, landTenure: "customary", labourDeclaration: true, recordedOfflineAt: "2026-12-01T08:00:00Z" };
    const consent = { id: "c1", farmerId: "f1", textVersion: "v1", language: "en" as const, granted: true, method: "read_aloud" as const, recordedOfflineAt: "2026-12-01T08:00:00Z" };
    const w = toWire({ ...base, id: "f1", type: "farmer", payload: farmer }, { consent });
    expect(w).toMatchObject({ type: "farmer", id: "f1", full_name: "Nambozo Grace", phone_e164: null });
    expect(w.consent).toMatchObject({ id: "c1", granted: true, consent_text_version: "v1" });
  });
  it("sends receipts as intake_receipt with two-decimal numbers", () => {
    const r = { id: "r1", receiptCode: "MBA-7K4Q", farmerId: "f1", plotId: null, coffeeForm: "red_cherry", grossWeightKg: 50.004, netWeightKg: 48.126, deductionReason: "sack", moisturePct: 12.345, clerkGrade: "faq", unitPriceUgx: 1650, totalPaidUgx: 79408, streamHint: "conventional", photoBlobId: null, recordedOfflineAt: "2026-12-01T08:00:00Z" };
    const w = toWire({ ...base, id: "r1", type: "receipt", payload: r });
    expect(w).toMatchObject({ type: "intake_receipt", net_weight_kg: 48.13, moisture_pct: 12.35, clerk_grade: "faq", sample_photo_key: null });
    // the phone's guess about the stream is never sent: the server decides it
    expect(w).not.toHaveProperty("stream_hint");
    expect(w).not.toHaveProperty("eudr_stream");
  });
  it("declares an area only for point plots", () => {
    const plot = { id: "p1", farmerId: "f1", plotName: "Home", coffeeVariety: "arabica", areaHectares: 1.2, captureMethod: "single_point", captureAccuracyM: 6, riskStatus: "not_screened", recordedOfflineAt: "x", geom: { type: "Point", coordinates: [34.17, 1.08] } };
    expect(toWire({ ...base, id: "p1", type: "plot", payload: plot }).declared_area_hectares).toBe(1.2);
    const poly = { ...plot, captureMethod: "walked_polygon", geom: polygonFromRing(SQUARE) };
    expect(toWire({ ...base, id: "p1", type: "plot", payload: poly }).declared_area_hectares).toBeNull();
  });
  it("reads plots back, with decimals that arrive as strings", () => {
    const p = plotFromWire({ id: "p1", farmer_id: "f1", plot_name: null, coffee_variety: null, area_hectares: "1.2000", geometry: { type: "Point", coordinates: [34.17, 1.08] }, capture_method: "single_point", capture_accuracy_m: "6.00", eudr_risk_status: "low_risk", recorded_offline_at: "x" });
    expect(p.areaHectares).toBe(1.2);
    expect(p.captureAccuracyM).toBe(6);
    expect(p.riskStatus).toBe("low_risk");
  });
});

describe("orderForSend", () => {
  const op = (id: string, type: OutboxOp["type"], payload: object, createdAt: number, lastError: string | null = null): OutboxOp =>
    ({ id, type, payload: { id, ...payload }, createdAt, attempts: 0, lastError });

  it("sends a farmer before its plot even when the farmer was edited later", () => {
    const plot = op("p1", "plot", { farmerId: "f1" }, 1);
    const farmer = op("f1", "farmer", {}, 2);
    const { ready, waiting } = orderForSend([plot, farmer], new Set());
    expect(ready.map((o) => o.id)).toEqual(["f1", "p1"]);
    expect(waiting.size).toBe(0);
  });

  it("orders a whole chain: farmer, plot, receipt", () => {
    const receipt = op("r1", "receipt", { farmerId: "f1", plotId: "p1" }, 1);
    const plot = op("p1", "plot", { farmerId: "f1" }, 2);
    const farmer = op("f1", "farmer", {}, 3);
    expect(orderForSend([receipt, plot, farmer], new Set()).ready.map((o) => o.id)).toEqual(["f1", "p1", "r1"]);
  });

  it("holds children of a rejected farmer instead of sending them to fail", () => {
    const farmer = op("f1", "farmer", {}, 1, "rejected: phone in use");
    const plot = op("p1", "plot", { farmerId: "f1" }, 2);
    const ping = op("s1", "sell_ready_ping", { farmerId: "f1" }, 3);
    const other = op("f2", "farmer", {}, 4);
    const { ready, waiting } = orderForSend([farmer, plot, ping, other], new Set());
    expect(ready.map((o) => o.id)).toEqual(["f2"]);
    expect([...waiting.keys()]).toEqual(["p1", "s1"]);
    expect(waiting.get("p1")).toMatch(/not accepted/);
  });

  it("holds a receipt whose plot is held for this run", () => {
    const plot = op("p1", "plot", { farmerId: "f1" }, 1);
    const receipt = op("r1", "receipt", { farmerId: "f1", plotId: "p1" }, 2);
    const { ready, waiting } = orderForSend([plot, receipt], new Set(["p1"]));
    expect(ready).toEqual([]);
    expect(waiting.has("r1")).toBe(true);
  });

  it("sends records whose parents are already on the server", () => {
    const receipt = op("r1", "receipt", { farmerId: "f9", plotId: null }, 1);
    expect(orderForSend([receipt], new Set()).ready.map((o) => o.id)).toEqual(["r1"]);
  });
});
