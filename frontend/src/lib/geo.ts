/**
 * Plot capture geometry. Runs on the phone with no network and no map tiles.
 * The server repeats every check with Shapely and PostGIS. This is the first line, not the only one.
 */

export type LngLat = [number, number]; // GeoJSON order: longitude, latitude

export interface Fix {
  lng: number;
  lat: number;
  accuracy: number; // metres, as reported by the Geolocation API
  at: number;
}

export const ACCURACY_WARN_M = 10;
export const ACCURACY_REFUSE_M = 20;
export const POLYGON_REQUIRED_HA = 4;
/** Generous box around Uganda. The server checks the real boundary. */
export const UGANDA_BBOX = { minLng: 29.4, maxLng: 35.1, minLat: -1.6, maxLat: 4.3 };

const R = 6_371_008.8; // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180;

export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6; // six decimals, as the EU GeoJSON description asks
}

export function distanceM(a: LngLat, b: LngLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function inUganda([lng, lat]: LngLat): boolean {
  const b = UGANDA_BBOX;
  return lng >= b.minLng && lng <= b.maxLng && lat >= b.minLat && lat <= b.maxLat;
}

export type AccuracyGrade = "good" | "warn" | "refuse";
export function gradeAccuracy(m: number): AccuracyGrade {
  if (m > ACCURACY_REFUSE_M) return "refuse";
  if (m > ACCURACY_WARN_M) return "warn";
  return "good";
}

/**
 * Average several fixes into one position, weighting each by 1 / accuracy².
 * Phone GPS under tree canopy jumps around. Averaging a few seconds of fixes is steadier
 * than trusting any single one.
 */
export function averageFixes(fixes: Fix[]): Fix | null {
  const usable = fixes.filter((f) => f.accuracy > 0 && f.accuracy <= ACCURACY_REFUSE_M);
  if (usable.length === 0) return null;
  let w = 0, lng = 0, lat = 0;
  for (const f of usable) {
    const k = 1 / (f.accuracy * f.accuracy);
    w += k; lng += f.lng * k; lat += f.lat * k;
  }
  // accuracy of a weighted mean of independent readings
  const accuracy = Math.sqrt(1 / w);
  return { lng: lng / w, lat: lat / w, accuracy: Math.max(accuracy, 1), at: usable[usable.length - 1].at };
}

/** Project to local metres around the ring's centroid. Accurate to well under 1% for farm-sized shapes. */
function toLocalMetres(ring: LngLat[]): [number, number][] {
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const lng0 = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const kx = R * Math.cos(rad(lat0));
  return ring.map(([lng, lat]) => [rad(lng - lng0) * kx, rad(lat - lat0) * R]);
}

/** Area in hectares of an open or closed ring. */
export function areaHectares(ring: LngLat[]): number {
  const pts = toLocalMetres(openRing(ring));
  if (pts.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2 / 10_000;
}

export function openRing(ring: LngLat[]): LngLat[] {
  if (ring.length > 1) {
    const a = ring[0], b = ring[ring.length - 1];
    if (a[0] === b[0] && a[1] === b[1]) return ring.slice(0, -1);
  }
  return ring;
}

export function closeRing(ring: LngLat[]): LngLat[] {
  const o = openRing(ring);
  return o.length ? [...o, o[0]] : o;
}

function segmentsCross(p1: number[], p2: number[], p3: number[], p4: number[]): boolean {
  const d = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True if any two non-adjacent edges cross. A walked boundary that does this is not a valid polygon. */
export function selfIntersects(ring: LngLat[]): boolean {
  const pts = toLocalMetres(openRing(ring));
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // adjacent edges share a point
      if (segmentsCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Drop points closer than `minM` to the previous kept point, so a slow walk does not store thousands. */
export function thin(ring: LngLat[], minM = 3): LngLat[] {
  const out: LngLat[] = [];
  for (const p of ring) if (out.length === 0 || distanceM(out[out.length - 1], p) >= minM) out.push(p);
  return out;
}

export type PlotGeometry =
  | { type: "Point"; coordinates: LngLat }
  | { type: "Polygon"; coordinates: LngLat[][] };

export interface PlotCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
  areaHa: number;
}

/** The same rules the server enforces, so the agent hears about a problem while still standing on the plot. */
export function checkPlot(geom: PlotGeometry, declaredAreaHa: number | null, accuracyM: number | null): PlotCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  let areaHa = declaredAreaHa ?? 0;

  if (accuracyM != null) {
    const g = gradeAccuracy(accuracyM);
    if (g === "refuse") errors.push(`GPS accuracy is ${accuracyM.toFixed(0)} m. It must be ${ACCURACY_REFUSE_M} m or better. Move to open sky and try again.`);
    else if (g === "warn") warnings.push(`GPS accuracy is ${accuracyM.toFixed(0)} m. Under ${ACCURACY_WARN_M} m is better.`);
  }

  if (geom.type === "Point") {
    if (!inUganda(geom.coordinates)) errors.push("This point is outside Uganda.");
    if (!declaredAreaHa || declaredAreaHa <= 0) errors.push("Enter the plot area in hectares.");
    else if (declaredAreaHa >= POLYGON_REQUIRED_HA) errors.push(`Plots of ${POLYGON_REQUIRED_HA} ha or more must be walked as a boundary, not saved as a point.`);
  } else {
    const ring = openRing(geom.coordinates[0] ?? []);
    if (ring.length < 3) errors.push("A boundary needs at least 3 corners.");
    else {
      if (ring.some((p) => !inUganda(p))) errors.push("Part of this boundary is outside Uganda.");
      if (selfIntersects(ring)) errors.push("The boundary crosses itself. Walk it again without doubling back.");
      areaHa = areaHectares(ring);
      if (areaHa < 0.01) errors.push("The area is under 0.01 ha. Check that you walked the whole boundary.");
      if (areaHa > 100) warnings.push(`The area is ${areaHa.toFixed(1)} ha, which is large for one smallholder plot.`);
    }
  }
  return { ok: errors.length === 0, errors, warnings, areaHa };
}

export function polygonFromRing(ring: LngLat[]): PlotGeometry {
  return { type: "Polygon", coordinates: [closeRing(thin(ring)).map(([x, y]) => [round6(x), round6(y)] as LngLat)] };
}

export function pointFrom(fix: Fix): PlotGeometry {
  return { type: "Point", coordinates: [round6(fix.lng), round6(fix.lat)] };
}
