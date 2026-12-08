import type { CoffeeForm, Grade, RiskStatus } from "./types";

/** No 0/O, 1/I/L, 5/S, 2/Z, 8/B: a farmer copies this code down by hand. */
const ALPHABET = "34679ACDEFGHJKMNPQRTUVWXY";

export function receiptCode(prefix: string, rand: () => number = Math.random): string {
  let s = "";
  const buf = new Uint32Array(4);
  if (rand === Math.random && typeof crypto !== "undefined") {
    crypto.getRandomValues(buf);
    for (let i = 0; i < 4; i++) s += ALPHABET[buf[i] % ALPHABET.length];
  } else {
    for (let i = 0; i < 4; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  }
  return `${prefix.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) || "MWA"}-${s}`;
}

export function totalUgx(netKg: number, unitPriceUgx: number): number {
  return Math.round(netKg * unitPriceUgx);
}

export interface IntakeInput {
  grossKg: number;
  netKg: number;
  moisturePct: number | null;
  deductionReason: string;
  unitPriceUgx: number | null;
}

export type IntakeField = "gross" | "net" | "reason" | "moisture" | "price";

/** One message per field, so the screen can show each error beside the field it belongs to. */
export function intakeFieldErrors(i: IntakeInput): Partial<Record<IntakeField, string>> {
  const e: Partial<Record<IntakeField, string>> = {};
  if (!(i.grossKg > 0)) e.gross = "Enter the gross weight.";
  if (!(i.netKg > 0)) e.net = "Enter the net weight.";
  else if (i.netKg > i.grossKg) e.net = "Net weight cannot be more than gross weight.";
  if (i.grossKg > 0 && i.netKg > 0 && i.netKg < i.grossKg && !i.deductionReason.trim())
    e.reason = "Say why weight was deducted. The farmer sees this on the receipt.";
  if (i.moisturePct != null && (i.moisturePct < 0 || i.moisturePct > 80)) e.moisture = "Moisture must be between 0 and 80 %.";
  if (i.unitPriceUgx != null && i.unitPriceUgx < 0) e.price = "Price cannot be negative.";
  return e;
}

export function validateIntake(i: IntakeInput): string[] {
  return Object.values(intakeFieldErrors(i));
}

/**
 * What the clerk is told at the scale. The server decides the stream of record at sync;
 * this is the same rule applied to what the phone knows.
 */
export function likelyStream(plot: { riskStatus: RiskStatus } | null, consentGranted: boolean): "eudr_segregated" | "conventional" {
  return plot && plot.riskStatus === "low_risk" && consentGranted ? "eudr_segregated" : "conventional";
}

export const FORM_LABEL: Record<CoffeeForm, string> = {
  red_cherry: "Red cherry",
  kiboko: "Kiboko",
  parchment: "Parchment",
  green: "Green",
};

export const GRADE_LABEL: Record<Grade, string> = {
  premium: "Premium",
  faq: "FAQ",
  substandard: "Substandard",
  ungraded: "Ungraded",
};

const ugx = new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 });
export const fmtUgx = (n: number) => `UGX ${ugx.format(n)}`;
export const fmtKg = (n: number) => `${n.toFixed(1)} kg`;
