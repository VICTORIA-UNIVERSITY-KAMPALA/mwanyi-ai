import { afterEach, describe, expect, it, vi } from "vitest";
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
import { homeFor, navFor, patchSession, shellNavFor } from "./session";
import { THEME_LABEL, canEditOwnName, nameProblem, pinChangeProblems, pinOk, profileFromMe, roleWords } from "./settings";
import { orderForSend, plotFromWire, sentBack, toCamel, toSnake, toWire } from "./sync";
import { sendResult, syncErrorReason, syncState, syncWhen, type SyncFacts } from "./sync-state";
import { parseTheme, resolveTheme, THEME_KEY, THEME_SCRIPT, type ThemeChoice } from "./theme";
import type { OutboxOp, Session } from "./types";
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

describe("the sync state of the chip and the menu", () => {
  // Local times, so the test reads the same in any time zone.
  const now = new Date(2026, 11, 10, 15, 30).getTime();
  const today = new Date(2026, 11, 10, 9, 5).getTime();
  const yesterday = new Date(2026, 11, 9, 18, 40).getTime();
  const facts = (over: Partial<SyncFacts> = {}): SyncFacts => ({
    online: true, demo: false, signedOut: false, waiting: 0, rejected: 0, loading: false, lastSyncAt: today, lastError: null, now, ...over,
  });

  it("says all sent only when the outbox is empty and a sync has finished", () => {
    const s = syncState(facts());
    expect(s.state).toBe("proven");
    expect(s.short).toBe("All sent");
    expect(s.long).toBe("Everything on this phone has reached the server.");
    expect(s.last).toBe("Last reached the server at 09:05.");
    expect(s.canSend).toBe(false);
  });
  it("does not claim anything was sent on a phone that never reached the server", () => {
    const s = syncState(facts({ lastSyncAt: null }));
    expect(s.state).toBe("neutral");
    expect(s.short).toBe("Nothing waiting");
    expect(s.long).toBe("Nothing is waiting on this phone. It has not brought down the records from the server yet.");
    expect(s.last).toBeNull();
  });
  it("does not say the server was never reached when no sync has finished: a send can go through before the first read does", () => {
    const s = syncState(facts({ lastSyncAt: null, lastError: { at: today, reason: syncErrorReason(0) } }));
    expect(`${s.short} ${s.long}`).not.toMatch(/not reached|has not reached/i);
  });
  it("never puts a not reached line under a proven line", () => {
    for (const lastSyncAt of [today, yesterday, null]) {
      const s = syncState(facts({ lastSyncAt }));
      if (s.state === "proven") expect(`${s.last} ${s.problem}`).not.toMatch(/not reached|not yet/i);
      else expect(s.last).toBeNull();
    }
  });
  it("names the day when the last sync was not today", () => {
    expect(syncWhen(today, now)).toBe("at 09:05");
    expect(syncWhen(yesterday, now)).toContain("9 Dec");
    expect(syncWhen(yesterday, now)).toContain("at 18:40");
    expect(syncState(facts({ lastSyncAt: yesterday })).last).toMatch(/^Last reached the server on .* at 18:40\.$/);
  });
  it("claims nothing while the phone is still being read", () => {
    const s = syncState(facts({ loading: true, lastSyncAt: null }));
    expect(s.state).toBe("neutral");
    expect(s.long).not.toMatch(/reached/);
    expect(s.last).toBeNull();
  });
  it("says demo in the chip and in the menu, and offers nothing to send", () => {
    const s = syncState(facts({ demo: true, lastSyncAt: null, waiting: 2, rejected: 1, lastError: { at: today, reason: "x" } }));
    expect(s.short).toBe("Demo");
    expect(s.long).toBe("Demo. Nothing is sent. 3 records stay on this phone.");
    expect(s.state).toBe("neutral");
    expect(s.canSend).toBe(false);
    expect(s.problem).toBeNull();
    expect(syncState(facts({ demo: true })).long).toBe("Demo. Nothing is sent.");
  });
  it("counts the waiting records as well when some were sent back, and gives a press", () => {
    const s = syncState(facts({ rejected: 2, waiting: 5 }));
    expect(s.state).toBe("refused");
    expect(s.short).toBe("2 sent back");
    expect(s.long).toBe("2 records were sent back by the server. 5 more are waiting to send.");
    expect(s.canSend).toBe(true);
    expect(s.advice).toMatch(/Send again/);
    const one = syncState(facts({ rejected: 1 }));
    expect(one.long).toBe("1 record was sent back by the server.");
    expect(one.canSend).toBe(true);
  });
  it("names the records sent back when there is no network or the session ran out", () => {
    const off = syncState(facts({ online: false, rejected: 1 }));
    expect(off.long).toBe("No network. 1 record was sent back by the server.");
    expect(off.advice).toBe("The reason is below. Tell your admin what it says.");
    expect(off.canSend).toBe(false);
    expect(syncState(facts({ online: false })).long).toBe("No network. Everything is saved on this phone.");
    const out = syncState(facts({ signedOut: true, waiting: 3, rejected: 1 }));
    expect(out.long).toBe("3 waiting to send. 1 record was sent back by the server. Sign in again to send.");
    expect(out.canSend).toBe(false);
  });
  it("says why the last try did not work", () => {
    const s = syncState(facts({ waiting: 4, lastError: { at: today, reason: syncErrorReason(0) } }));
    expect(s.state).toBe("waiting");
    expect(s.problem).toBe("The last try at 09:05 did not work. The server did not answer. This phone will try again on its own.");
    // With no network the long line already says why.
    expect(syncState(facts({ online: false, waiting: 4, lastError: { at: today, reason: "x" } })).problem).toBeNull();
  });
  it("puts a failed sync in plain words", () => {
    expect(syncErrorReason(401, "Invalid token")).toMatch(/sign in again/i);
    expect(syncErrorReason(503)).toMatch(/server had a fault/);
    expect(syncErrorReason(422, "Batch too large.")).toBe("The server said: Batch too large.");
    expect(syncErrorReason(404)).toBe("The server refused it. Tell your admin.");
    expect(syncErrorReason(null)).toMatch(/on this phone/);
  });
  it("answers a press on Send now with what happened", () => {
    expect(sendResult({ error: null, waiting: 0, rejected: 0 })).toEqual({ state: "proven", text: "Sent. All sent." });
    expect(sendResult({ error: null, waiting: 2, rejected: 0 }).text).toBe("2 still waiting to send. This phone will try again on its own.");
    expect(sendResult({ error: null, waiting: 2, rejected: 1 })).toEqual({ state: "refused", text: "1 record was sent back by the server. 2 still waiting to send." });
    expect(sendResult({ error: { at: now, reason: syncErrorReason(0) }, waiting: 2, rejected: 0 }).text).toMatch(/^Not sent\. The server did not answer\./);
  });
  it("lists the records sent back with the server's reason", () => {
    const base = { payload: {}, createdAt: 1, attempts: 1 };
    const ops: OutboxOp[] = [
      { ...base, id: "r1", type: "receipt", lastError: "rejected: net weight is more than gross weight" },
      { ...base, id: "f1", type: "farmer", lastError: "no result from server" },
      { ...base, id: "p1", type: "plot", lastError: null },
    ];
    expect(sentBack(ops)).toEqual([{ id: "r1", what: "receipt", why: "net weight is more than gross weight" }]);
  });
});

describe("light and dark", () => {
  it("draws what was chosen, and follows this phone only when asked to", () => {
    expect(resolveTheme("light", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("dark", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("system", true)).toBe("dark");
  });
  it("reads nothing stored, or a word it does not know, as light", () => {
    expect(parseTheme(null)).toBe("light");
    expect(parseTheme(undefined)).toBe("light");
    expect(parseTheme("")).toBe("light");
    expect(parseTheme("Dark")).toBe("light");
    expect(parseTheme("auto")).toBe("light");
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("system")).toBe("system");
  });

  /** Runs the script from the head of the page against a made-up phone. Returns whether <html> ended up dark. */
  const runScript = (stored: string | null, systemDark: boolean, opts: { storageFails?: boolean; wasDark?: boolean } = {}) => {
    const classes = new Set<string>(opts.wasDark ? ["dark"] : []);
    const storage = {
      getItem: (key: string) => {
        if (opts.storageFails) throw new Error("storage is refused");
        return key === THEME_KEY ? stored : null;
      },
    };
    const doc = {
      documentElement: {
        classList: { toggle: (name: string, on: boolean) => { if (on) classes.add(name); else classes.delete(name); } },
      },
    };
    const media = (query: string) => ({ matches: query === "(prefers-color-scheme: dark)" && systemDark });
    new Function("localStorage", "document", "matchMedia", THEME_SCRIPT)(storage, doc, media);
    return classes.has("dark");
  };
  it("the script in the head agrees with resolveTheme for every stored value", () => {
    const stored: (string | null)[] = [null, "", "light", "dark", "system", "auto"];
    for (const raw of stored) {
      for (const systemDark of [false, true]) {
        const want = resolveTheme(parseTheme(raw), systemDark) === "dark";
        expect(runScript(raw, systemDark), `stored ${String(raw)}, phone ${systemDark ? "dark" : "light"}`).toBe(want);
      }
    }
  });
  it("the script takes the class away again when the choice is light", () => {
    expect(runScript("light", true, { wasDark: true })).toBe(false);
  });
  it("the script leaves the page light when this phone refuses storage", () => {
    expect(runScript("dark", true, { storageFails: true })).toBe(false);
  });
  it("keeps the three choices Settings offers", () => {
    const choices: ThemeChoice[] = ["light", "dark", "system"];
    expect(choices.map((c) => parseTheme(c))).toEqual(choices);
  });
});

describe("settings", () => {
  it("offers the three looks in the order Light, Dark, Same as this phone", () => {
    expect(Object.entries(THEME_LABEL)).toEqual([["light", "Light"], ["dark", "Dark"], ["system", "Same as this phone"]]);
  });
  it("says a role in plain words and never shows a code", () => {
    expect(roleWords("org_admin")).toBe("Admin");
    expect(roleWords("buying_agent")).toBe("Buying agent");
    expect(roleWords("mill_manager")).toBe("Mill or station manager");
    expect(roleWords("super_user")).toBe("Role not known");
    expect(roleWords(undefined)).toBe("Role not known");
  });
  it("lets only an admin change their own name", () => {
    expect(canEditOwnName("org_admin")).toBe(true);
    for (const role of ["exporter_manager", "mill_manager", "buying_agent", "agronomist"] as const) expect(canEditOwnName(role)).toBe(false);
  });
  it("takes a full name and refuses one that is too short or too long", () => {
    expect(nameProblem("Nakato Sarah")).toBeNull();
    expect(nameProblem("  Al  ")).toBe("Enter your full name.");
    expect(nameProblem("")).toBe("Enter your full name.");
    expect(nameProblem("a".repeat(200))).toBeNull();
    expect(nameProblem("a".repeat(201))).toMatch(/too long/);
  });
  it("takes a PIN of 4 to 6 digits and nothing else", () => {
    for (const ok of ["1234", "12345", "123456", "0000"]) expect(pinOk(ok)).toBe(true);
    for (const bad of ["", "123", "1234567", "12a4", "12 34", " 1234"]) expect(pinOk(bad)).toBe(false);
  });
  it("says what is wrong with a change of PIN, field by field", () => {
    expect(pinChangeProblems({ current: "1234", next: "5678", again: "5678" })).toEqual({});
    expect(pinChangeProblems({ current: "", next: "5678", again: "5678" })).toEqual({ current: "Enter the PIN you use now." });
    expect(pinChangeProblems({ current: "1234", next: "56", again: "56" })).toEqual({ next: "Use 4 to 6 digits." });
    expect(pinChangeProblems({ current: "1234", next: "1234", again: "1234" })).toEqual({ next: "This is the PIN you have now." });
    expect(pinChangeProblems({ current: "1234", next: "5678", again: "5679" })).toEqual({ again: "The two do not match." });
    // A wrong new PIN is said once, on its own field. The second field is not blamed for it.
    expect(pinChangeProblems({ current: "1234", next: "5", again: "" })).toEqual({ next: "Use 4 to 6 digits." });
  });
  it("asks for no PIN in use on a phone that has none", () => {
    expect(pinChangeProblems({ current: null, next: "5678", again: "5678" })).toEqual({});
    expect(pinChangeProblems({ current: null, next: "", again: "" })).toEqual({ next: "Use 4 to 6 digits." });
  });
  it("keeps what the server says about the person and leaves the rest as this phone has it", () => {
    expect(profileFromMe({
      id: "u1", full_name: "Nakato Sarah", phone_e164: "+256772123456", role: "org_admin", org_name: "Bugisu Co-op", receipt_prefix: "BUG",
    })).toEqual({ fullName: "Nakato Sarah", phone: "+256772123456", role: "org_admin", orgName: "Bugisu Co-op", orgPrefix: "BUG" });
    expect(profileFromMe({ id: "u1", full_name: "", role: "super_user", org_name: 7 })).toEqual({});
    expect(profileFromMe({})).toEqual({});
  });

  describe("the stored session", () => {
    afterEach(() => vi.unstubAllGlobals());
    const stored: Session = {
      token: "tok", userId: "u1", orgId: "o1", orgName: "Bugisu Co-op", orgPrefix: "BUG", fullName: "Nakato S",
      role: "org_admin", lang: "en", expiresAt: "2099-01-01T00:00:00.000Z",
    };
    /** A made-up phone: its storage, and how many times the shell was told the session changed. */
    const phone = (session: Session | null) => {
      const items = new Map<string, string>([["mwanyi.unlockedAt", "111"]]);
      if (session) items.set("mwanyi.session", JSON.stringify(session));
      const told = { times: 0 };
      vi.stubGlobal("localStorage", {
        getItem: (k: string) => items.get(k) ?? null,
        setItem: (k: string, v: string) => { items.set(k, v); },
        removeItem: (k: string) => { items.delete(k); },
      });
      vi.stubGlobal("window", { dispatchEvent: () => { told.times++; return true; } });
      return { items, told };
    };

    it("takes a new name and phone without touching the lock clock", () => {
      const { items, told } = phone(stored);
      const next = patchSession("u1", { fullName: "Nakato Sarah", phone: "+256772123456" });
      expect(next).toEqual({ ...stored, fullName: "Nakato Sarah", phone: "+256772123456" });
      expect(JSON.parse(items.get("mwanyi.session") ?? "null")).toEqual(next);
      expect(items.get("mwanyi.unlockedAt")).toBe("111");
      expect(told.times).toBe(1);
    });
    it("cannot change who is signed in or for how long", () => {
      phone(stored);
      const sly = { fullName: "X Y Z", token: "other", userId: "u2", orgId: "o2", expiresAt: "2100-01-01T00:00:00.000Z" } as Partial<Session>;
      const next = patchSession("u1", sly);
      expect(next).toMatchObject({ token: "tok", userId: "u1", orgId: "o1", expiresAt: stored.expiresAt, fullName: "X Y Z" });
    });
    it("does nothing when nobody is signed in, or when someone else has signed in since", () => {
      const none = phone(null);
      expect(patchSession("u1", { fullName: "Nakato Sarah" })).toBeNull();
      expect(none.items.has("mwanyi.session")).toBe(false);
      expect(none.told.times).toBe(0);
      const other = phone({ ...stored, userId: "u2" });
      expect(patchSession("u1", { fullName: "Nakato Sarah" })).toBeNull();
      expect(JSON.parse(other.items.get("mwanyi.session") ?? "null").fullName).toBe("Nakato S");
    });
    it("tells nobody when nothing changed", () => {
      const { told } = phone(stored);
      expect(patchSession("u1", { fullName: "Nakato S" })).toEqual(stored);
      expect(told.times).toBe(0);
    });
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

describe("assistant questions on the wire", () => {
  const base = { farmerId: "f1", plotId: null, language: "en" as const, recordedOfflineAt: "2026-12-11T08:00:00Z" };
  it("sends words alone as a copilot question with the farmer", () => {
    const op = { id: "s1", type: "planting_session", payload: { id: "s1", featureType: "agronomy_copilot", photoBlobId: null, userPrompt: "How long to dry kiboko?", ...base }, createdAt: 0, attempts: 0, lastError: null } as OutboxOp;
    const w = toWire(op);
    expect(w).toMatchObject({ type: "planting_session", feature_type: "agronomy_copilot", user_prompt: "How long to dry kiboko?", farmer_id: "f1", image_key: null });
  });
  it("sends words with a photo check, and null when there are none", () => {
    const op = { id: "s2", type: "planting_session", payload: { id: "s2", featureType: "disease_pest_scan", photoBlobId: "s2", ...base }, createdAt: 0, attempts: 0, lastError: null } as OutboxOp;
    expect(toWire(op, { photoKey: "k" })).toMatchObject({ feature_type: "disease_pest_scan", image_key: "k", user_prompt: null });
  });
});
