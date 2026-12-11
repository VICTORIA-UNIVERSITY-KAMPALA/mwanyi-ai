import { t, type StringKey } from "./i18n";
import type { ThemeChoice } from "./theme";
import type { Role, Session } from "./types";

/*
 * The rules of the Settings screen (app/(app)/settings/page.tsx). Pure: no storage, no server, no screen.
 */

/** The three looks, in the order Settings offers them. Light is first because it is what a new phone gets. */
export const THEME_LABEL: Record<ThemeChoice, string> = {
  light: "Light",
  dark: "Dark",
  system: "Same as this phone",
};

const ROLES: readonly Role[] = ["org_admin", "exporter_manager", "mill_manager", "buying_agent", "agronomist"];

export function isRole(role: unknown): role is Role {
  return typeof role === "string" && (ROLES as readonly string[]).includes(role);
}

/** A role in plain words. A role this version does not know is said so, never shown as a code. */
export function roleWords(role: unknown): string {
  return isRole(role) ? t(`role.${role}` as StringKey) : "Role not known";
}

/**
 * Who can change their own name from this phone. Only an admin: the server has one route that changes a
 * name, and it is the admin's. Everyone else asks their admin.
 */
export function canEditOwnName(role: Role): boolean {
  return role === "org_admin";
}

/** What is wrong with a typed name, or null when it can be saved. The server takes 1 to 200 characters. */
export function nameProblem(name: string): string | null {
  const n = name.trim();
  if (n.length < 3) return "Enter your full name.";
  if (n.length > 200) return "That name is too long. Use 200 letters or fewer.";
  return null;
}

/** A PIN is 4 to 6 digits, the same rule as at sign-in. */
export function pinOk(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export type PinProblems = { current?: string; next?: string; again?: string };

/**
 * What is wrong with a change of PIN, field by field, before the PIN in use is checked against this phone.
 * `current` is null when this phone has no PIN yet, so there is none to ask for.
 */
export function pinChangeProblems(p: { current: string | null; next: string; again: string }): PinProblems {
  const out: PinProblems = {};
  if (p.current !== null && !p.current) out.current = "Enter the PIN you use now.";
  if (!pinOk(p.next)) out.next = "Use 4 to 6 digits.";
  else if (p.current !== null && p.next === p.current) out.next = "This is the PIN you have now.";
  if (!out.next && p.again !== p.next) out.again = "The two do not match.";
  return out;
}

/** What GET /v1/auth/me answers with. Every field is checked before it is kept. */
export type Me = {
  id?: unknown; full_name?: unknown; phone_e164?: unknown; role?: unknown; org_name?: unknown; receipt_prefix?: unknown;
};

const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);

/**
 * The facts about the person the server gave, as a change to the stored session. A field the server left
 * out, or a role this version does not know, is left as this phone has it.
 */
export function profileFromMe(me: Me): Partial<Pick<Session, "fullName" | "phone" | "role" | "orgName" | "orgPrefix">> {
  const out: Partial<Pick<Session, "fullName" | "phone" | "role" | "orgName" | "orgPrefix">> = {};
  const fullName = text(me.full_name), phone = text(me.phone_e164), orgName = text(me.org_name), orgPrefix = text(me.receipt_prefix);
  if (fullName) out.fullName = fullName;
  if (phone) out.phone = phone;
  if (orgName) out.orgName = orgName;
  if (orgPrefix) out.orgPrefix = orgPrefix;
  if (isRole(me.role)) out.role = me.role;
  return out;
}
