import { describe, expect, it } from "vitest";
import { comboKey, findFarmers, type ComboState } from "./combobox";
import { dialSelected, dialSlots, dialTurn, dialWraps } from "./dial";
import { fill, t } from "./i18n";
import { leavesPage } from "./leave";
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
    expect(homeFor("buying_agent")).toBe("/field");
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

describe("the dock as a dial", () => {
  // The ring as the shell builds it: the first two links, home, the last two links.
  const ring = (role: Parameters<typeof shellNavFor>[0]) => {
    const { left, right } = shellNavFor(role);
    return { hrefs: [...left.map((n) => n.href), homeFor(role), ...right.map((n) => n.href)], home: left.length };
  };
  /** The ring as it is drawn, left to right, with the item at `selected` in the middle. */
  const drawn = (items: string[], selected: number) => {
    const out: string[] = [];
    dialSlots(items.length, selected).forEach((slot, i) => { out[slot] = items[i]; });
    return out;
  };
  const five = ["a", "b", "HOME", "c", "d"];

  it("puts the selected item in the middle and keeps the others in the same cyclic order", () => {
    expect(drawn(five, 2)).toEqual(["a", "b", "HOME", "c", "d"]);
    expect(drawn(five, 0)).toEqual(["c", "d", "a", "b", "HOME"]);
    expect(drawn(five, 1)).toEqual(["d", "a", "b", "HOME", "c"]);
    expect(drawn(five, 3)).toEqual(["b", "HOME", "c", "d", "a"]);
    expect(drawn(five, 4)).toEqual(["HOME", "c", "d", "a", "b"]);
    for (let s = 0; s < 5; s++) {
      const slots = dialSlots(5, s);
      expect(slots[s]).toBe(2);
      expect([...slots].sort()).toEqual([0, 1, 2, 3, 4]);
      // Whatever is selected, each item's right-hand neighbour is the same one, round the ring.
      const order = drawn(five, s);
      for (let j = 0; j < 5; j++) expect(five[(five.indexOf(order[j]) + 1) % 5]).toBe(order[(j + 1) % 5]);
    }
  });

  it("turns the short way, never more than two slots", () => {
    expect(dialTurn(5, 2, 2)).toBe(0);
    expect(dialTurn(5, 2, 3)).toBe(1);
    expect(dialTurn(5, 2, 1)).toBe(-1);
    expect(dialTurn(5, 2, 4)).toBe(2);
    expect(dialTurn(5, 2, 0)).toBe(-2);
    expect(dialTurn(5, 4, 0)).toBe(1);
    for (let from = 0; from < 5; from++) {
      for (let to = 0; to < 5; to++) {
        const turn = dialTurn(5, from, to);
        expect(Math.abs(turn)).toBeLessThanOrEqual(2);
        const before = dialSlots(5, from), after = dialSlots(5, to);
        for (let i = 0; i < 5; i++) expect(after[i]).toBe((((before[i] - turn) % 5) + 5) % 5);
      }
    }
  });

  it("knows which items leave one end and come in at the other", () => {
    // Home to the next link on the right: only the item at the left end goes round.
    expect(dialWraps(5, 2, 3)).toEqual([true, false, false, false, false]);
    // Home to the far right link: the two on the left go round.
    expect(dialWraps(5, 2, 4)).toEqual([true, true, false, false, false]);
    expect(dialWraps(5, 2, 1)).toEqual([false, false, false, false, true]);
    expect(dialWraps(5, 3, 3)).toEqual([false, false, false, false, false]);
    for (let from = 0; from < 5; from++) {
      for (let to = 0; to < 5; to++) {
        // As many go round as the turn has slots, and the selected item never does.
        expect(dialWraps(5, from, to).filter(Boolean)).toHaveLength(Math.abs(dialTurn(5, from, to)));
        expect(dialWraps(5, from, to)[to]).toBe(false);
      }
    }
  });

  it("selects the item for the path, and home for a path that is not in the dock", () => {
    const field = ring("buying_agent");
    expect(field.hrefs).toEqual(["/intake", "/farmers", "/field", "/planting", "/market-board"]);
    expect(dialSelected(field.hrefs, field.home, "/field")).toEqual({ index: 2, current: true });
    expect(dialSelected(field.hrefs, field.home, "/intake")).toEqual({ index: 0, current: true });
    expect(dialSelected(field.hrefs, field.home, "/farmers/new")).toEqual({ index: 1, current: true });
    expect(dialSelected(field.hrefs, field.home, "/market-board")).toEqual({ index: 4, current: true });
    // A screen of another role, reached by its address: home stays in the middle and is not the current page.
    expect(dialSelected(field.hrefs, field.home, "/lots")).toEqual({ index: 2, current: false });
    // A path that only starts with the same letters is another screen.
    expect(dialSelected(field.hrefs, field.home, "/farmers-old")).toEqual({ index: 2, current: false });
  });

  it("lets home win where a link leads to the same screen, as Today does for the office roles", () => {
    for (const role of ["org_admin", "exporter_manager", "mill_manager"] as const) {
      const office = ring(role);
      expect(office.hrefs[0]).toBe(office.hrefs[office.home]);
      expect(dialSelected(office.hrefs, office.home, "/dashboard")).toEqual({ index: office.home, current: true });
    }
    const admin = ring("org_admin");
    expect(dialSelected(admin.hrefs, admin.home, "/admin")).toEqual({ index: 4, current: true });
    // Prices is in the menu for the org admin, not in the dock.
    expect(dialSelected(admin.hrefs, admin.home, "/market-board")).toEqual({ index: 2, current: false });
  });

  it("has a true middle for every role: two links on each side of home", () => {
    for (const role of ["org_admin", "exporter_manager", "mill_manager", "buying_agent", "agronomist"] as const) {
      const r = ring(role);
      expect(r.hrefs).toHaveLength(5);
      expect(dialSlots(r.hrefs.length, r.home)).toEqual([0, 1, 2, 3, 4]);
    }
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

describe("farmer search on Buy", () => {
  const all = [
    { fullName: "Nakato Sarah", phone: "+256772123456" },
    { fullName: "Wabwire John", phone: null },
    { fullName: "Namono Grace", phone: "+256701555000" },
    { fullName: "Nabirye Ruth", phone: "+256772999111" },
  ];
  const names = (typed: string, limit = 5) => findFarmers(all, typed, limit).rows.map((f) => f.fullName);

  it("waits for two letters of a name, then matches anywhere in it, in any case", () => {
    expect(findFarmers(all, "n", 5)).toEqual({ rows: [], total: 0, ready: false });
    expect(findFarmers(all, "  ", 5).ready).toBe(false);
    expect(names("na")).toEqual(["Nakato Sarah", "Namono Grace", "Nabirye Ruth"]);
    expect(names("JOHN")).toEqual(["Wabwire John"]);
    expect(names(" grace ")).toEqual(["Namono Grace"]);
  });
  it("finds a phone number the way it is said, though it is stored as +256", () => {
    expect(names("0772")).toEqual(["Nakato Sarah", "Nabirye Ruth"]);
    expect(names("0772 123")).toEqual(["Nakato Sarah"]);
    expect(names("0772-999-111")).toEqual(["Nabirye Ruth"]);
    expect(names("+256 701")).toEqual(["Namono Grace"]);
    expect(names("701555")).toEqual(["Namono Grace"]);
  });
  it("does not search on one or two digits, so it never says nobody was found too early", () => {
    expect(findFarmers(all, "07", 5).ready).toBe(false);
    expect(findFarmers(all, "077", 5).ready).toBe(false);
    expect(findFarmers(all, "0772", 5).ready).toBe(true);
  });
  it("says nobody was found only when enough was typed", () => {
    expect(findFarmers(all, "zz", 5)).toEqual({ rows: [], total: 0, ready: true });
    expect(findFarmers(all, "0888", 5)).toEqual({ rows: [], total: 0, ready: true });
    expect(findFarmers([], "na", 5)).toEqual({ rows: [], total: 0, ready: true });
  });
  it("cuts the list at the limit and still counts every match", () => {
    const cut = findFarmers(all, "na", 2);
    expect(cut.rows.map((f) => f.fullName)).toEqual(["Nakato Sarah", "Namono Grace"]);
    expect(cut.total).toBe(3);
  });
});

describe("combobox keys", () => {
  const s = (over: Partial<ComboState> = {}): ComboState => ({ count: 3, active: -1, shut: false, hasText: true, ...over });

  it("moves the mark down and up, and goes round at the ends", () => {
    expect(comboKey("ArrowDown", false, s())).toEqual({ do: "mark", index: 0 });
    expect(comboKey("ArrowDown", false, s({ active: 1 }))).toEqual({ do: "mark", index: 2 });
    expect(comboKey("ArrowDown", false, s({ active: 2 }))).toEqual({ do: "mark", index: 0 });
    expect(comboKey("ArrowUp", false, s())).toEqual({ do: "mark", index: 2 });
    expect(comboKey("ArrowUp", false, s({ active: 2 }))).toEqual({ do: "mark", index: 1 });
    expect(comboKey("ArrowUp", false, s({ active: 0 }))).toEqual({ do: "mark", index: 2 });
  });
  it("leaves the arrows to the field when there is no list", () => {
    expect(comboKey("ArrowDown", false, s({ count: 0 }))).toBeNull();
    expect(comboKey("ArrowUp", false, s({ count: 0 }))).toBeNull();
  });
  it("jumps to the first and last row only when a row is marked", () => {
    expect(comboKey("Home", false, s())).toBeNull();
    expect(comboKey("End", false, s())).toBeNull();
    expect(comboKey("Home", false, s({ active: 2 }))).toEqual({ do: "mark", index: 0 });
    expect(comboKey("End", false, s({ active: 0 }))).toEqual({ do: "mark", index: 2 });
  });
  it("takes the marked row on Enter, or the only row, and nothing else", () => {
    expect(comboKey("Enter", false, s({ active: 1 }))).toEqual({ do: "choose", index: 1 });
    expect(comboKey("Enter", false, s({ count: 1 }))).toEqual({ do: "choose", index: 0 });
    expect(comboKey("Enter", false, s())).toBeNull();
    expect(comboKey("Enter", false, s({ count: 0 }))).toBeNull();
    // A list closed with Escape shows no row, so Enter must not take one.
    expect(comboKey("Enter", false, s({ count: 1, shut: true }))).toBeNull();
  });
  it("closes the list on the first Escape and empties the field on the second", () => {
    expect(comboKey("Escape", false, s({ active: 1 }))).toEqual({ do: "shut" });
    expect(comboKey("Escape", false, s({ shut: true }))).toEqual({ do: "clear" });
    expect(comboKey("Escape", false, s({ count: 0 }))).toEqual({ do: "clear" });
    expect(comboKey("Escape", false, s({ count: 0, hasText: false }))).toBeNull();
  });
  it("shows a closed list again on the arrows", () => {
    expect(comboKey("ArrowDown", false, s({ shut: true }))).toEqual({ do: "mark", index: 0 });
    expect(comboKey("ArrowUp", false, s({ shut: true }))).toEqual({ do: "mark", index: 2 });
    expect(comboKey("ArrowDown", true, s({ shut: true }))).toEqual({ do: "open" });
    expect(comboKey("ArrowUp", true, s())).toEqual({ do: "shut" });
    expect(comboKey("ArrowDown", true, s())).toBeNull();
  });
  it("treats a mark past the end of a shorter list as no mark", () => {
    expect(comboKey("Enter", false, s({ count: 2, active: 4 }))).toBeNull();
    expect(comboKey("ArrowDown", false, s({ count: 2, active: 4 }))).toEqual({ do: "mark", index: 0 });
  });
  it("leaves every other key to the field", () => {
    for (const key of ["a", "Tab", "ArrowLeft", "ArrowRight", "Backspace", " "]) expect(comboKey(key, false, s({ active: 1 }))).toBeNull();
  });
});

describe("leaving a half-filled form", () => {
  const here = "http://localhost:3000/intake";
  const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  it("counts a plain press on a link to another screen", () => {
    expect(leavesPage({ href: "http://localhost:3000/farmers" }, plain, here)).toBe(true);
    expect(leavesPage({ href: "/field" }, plain, here)).toBe(true);
    expect(leavesPage({ href: "/intake/old", target: "_self" }, plain, here)).toBe(true);
  });
  it("does not count a link to the same screen", () => {
    expect(leavesPage({ href: "#main" }, plain, here)).toBe(false);
    expect(leavesPage({ href: "http://localhost:3000/intake/" }, plain, here)).toBe(false);
    expect(leavesPage({ href: "/intake?from=dock" }, plain, here)).toBe(false);
  });
  it("does not count a press that opens a new tab or saves a file, because the form stays", () => {
    expect(leavesPage({ href: "/farmers" }, { ...plain, ctrlKey: true }, here)).toBe(false);
    expect(leavesPage({ href: "/farmers" }, { ...plain, metaKey: true }, here)).toBe(false);
    expect(leavesPage({ href: "/farmers" }, { ...plain, shiftKey: true }, here)).toBe(false);
    expect(leavesPage({ href: "/farmers" }, { ...plain, button: 1 }, here)).toBe(false);
    expect(leavesPage({ href: "/farmers", target: "_blank" }, plain, here)).toBe(false);
    expect(leavesPage({ href: "/pack.pdf", download: true }, plain, here)).toBe(false);
  });
  it("leaves another site to the browser's own question", () => {
    expect(leavesPage({ href: "https://example.com/" }, plain, here)).toBe(false);
    expect(leavesPage({ href: "tel:+256772123456" }, plain, here)).toBe(false);
  });
});

describe("strings with counts", () => {
  it("puts the numbers where the braces are and leaves an unknown name alone", () => {
    expect(fill(t("buy.found.many"), { n: 3 })).toBe("3 farmers found.");
    expect(fill(t("buy.found.more"), { total: 12, n: 5 })).toBe("12 farmers match. The first 5 are shown. Type more to shorten the list.");
    expect(fill("{n} of {total}", { n: 1 })).toBe("1 of {total}");
  });
  it("falls back to English for a language that is not reviewed", () => {
    expect(t("leave.stay", "lg")).toBe(t("leave.stay", "en"));
  });
});
