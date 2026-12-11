import type { PlotGeometry } from "./geo";

export type Role = "org_admin" | "exporter_manager" | "mill_manager" | "buying_agent" | "agronomist";
export type Lang = "en" | "lg";
export type CoffeeForm = "red_cherry" | "kiboko" | "parchment" | "green";
export type Grade = "premium" | "faq" | "substandard" | "ungraded";
export type RiskStatus = "not_screened" | "low_risk" | "needs_review" | "high_risk";
export type Stream = "eudr_segregated" | "conventional";
export type LandTenure = "owned" | "customary" | "leased" | "family" | "other";

export interface Farmer {
  id: string;
  fullName: string;
  phone: string | null;
  preferredLang: Lang;
  maaifRegistrationNo: string | null;
  landTenure: LandTenure | null;
  labourDeclaration: boolean | null;
  recordedOfflineAt: string;
}

export interface Consent {
  id: string;
  farmerId: string;
  textVersion: string;
  language: Lang;
  granted: boolean;
  method: "read_aloud" | "self_read" | "paper";
  recordedOfflineAt: string;
}

export interface Plot {
  id: string;
  farmerId: string;
  plotName: string;
  coffeeVariety: "robusta" | "arabica" | "mixed";
  areaHectares: number;
  geom: PlotGeometry;
  captureMethod: "walked_polygon" | "single_point";
  captureAccuracyM: number | null;
  riskStatus: RiskStatus; // set by the server after screening
  recordedOfflineAt: string;
}

export interface Receipt {
  id: string;
  receiptCode: string;
  farmerId: string;
  plotId: string | null;
  coffeeForm: CoffeeForm;
  grossWeightKg: number;
  netWeightKg: number;
  deductionReason: string | null;
  moisturePct: number | null;
  clerkGrade: Grade;
  unitPriceUgx: number | null;
  totalPaidUgx: number | null;
  streamHint: Stream; // what the phone told the clerk. The server sets the stream of record.
  photoBlobId: string | null;
  recordedOfflineAt: string;
}

export interface PlantingSession {
  id: string;
  farmerId: string | null;
  plotId: string | null;
  // A photo check, or a written question to the all-round Assistant (the server's "agronomy_copilot").
  featureType: "disease_pest_scan" | "agronomy_copilot";
  photoBlobId: string | null;
  // The words asked. With a photo they go with it; without one they are the whole question.
  userPrompt?: string | null;
  language: Lang;
  recordedOfflineAt: string;
  // filled after sync
  detectedCondition?: string | null;
  severityLevel?: "none" | "low" | "moderate" | "high" | null;
  confidence?: number | null;
  aiRecommendation?: string | null;
}

export interface SellReadyPing {
  id: string;
  farmerId: string;
  coffeeForm: CoffeeForm;
  estimatedKg: number;
  status: "open" | "scheduled" | "collected" | "cancelled";
  createdAt: string;
}

export interface PriceRow {
  id: string;
  district: string | null;
  coffeeType: "kiboko" | "faq" | "arabica_parchment";
  priceMinUgxPerKg: number;
  priceMaxUgxPerKg: number;
  source: string;
  validDate: string;
}

export type OpType = "farmer" | "consent" | "plot" | "receipt" | "planting_session" | "sell_ready_ping" | "photo";

/** Payload of a "photo" op: a photo still to upload and attach to a record the server already has. */
export interface PhotoOp {
  recordId: string;
  blobId: string;
  kind: "sample" | "planting";
}

export interface OutboxOp {
  id: string; // the record's own id: one op per record, so replays are idempotent
  type: OpType;
  payload: unknown;
  createdAt: number;
  attempts: number;
  lastError: string | null;
}

export interface Session {
  token: string;
  userId: string;
  orgId: string;
  orgName: string;
  orgPrefix: string;
  fullName: string;
  /** The number the person signs in with. Missing on a session stored before Settings existed, until the server is read. */
  phone?: string;
  role: Role;
  lang: Lang;
  expiresAt: string;
}
