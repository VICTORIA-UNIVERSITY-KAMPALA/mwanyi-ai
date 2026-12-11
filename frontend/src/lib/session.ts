import type { Role, Session } from "./types";

const KEY = "mwanyi.session";
const PIN_KEY = "mwanyi.pin";
const LOCK_KEY = "mwanyi.unlockedAt";
const LOCK_AFTER_MS = 12 * 60 * 60 * 1000; // ask for the PIN again after 12 hours

/**
 * The session as stored on this phone, even when the server token has expired.
 * Use it for working offline: an agent whose token ran out in the field keeps buying,
 * behind the PIN, and signs in again when there is network.
 */
export function getStoredSession(): Session | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Session | null;
  } catch {
    return null;
  }
}

export function isExpired(s: Session): boolean {
  return new Date(s.expiresAt).getTime() < Date.now();
}

/** A session the server will still accept. Use it for every API call. */
export function getSession(): Session | null {
  const s = getStoredSession();
  return s && !isExpired(s) ? s : null;
}

export function setSession(s: Session): void {
  localStorage.setItem(KEY, JSON.stringify(s));
  localStorage.setItem(LOCK_KEY, String(Date.now()));
  window.dispatchEvent(new Event("mwanyi:session"));
}

/**
 * Changes facts about the person in the stored session: a name the server now gives, the phone number.
 * It does not touch the lock clock, so reading the profile never puts off the next PIN question,
 * and it cannot change who is signed in or for how long. Nothing happens when nobody is signed in,
 * or when someone else has signed in since the answer was asked for.
 */
export function patchSession(
  userId: string, patch: Partial<Omit<Session, "token" | "userId" | "orgId" | "expiresAt">>,
): Session | null {
  const s = getStoredSession();
  if (!s || s.userId !== userId) return null;
  const next: Session = { ...s, ...patch, token: s.token, userId: s.userId, orgId: s.orgId, expiresAt: s.expiresAt };
  const raw = JSON.stringify(next);
  if (raw === JSON.stringify(s)) return s;
  localStorage.setItem(KEY, raw);
  window.dispatchEvent(new Event("mwanyi:session"));
  return next;
}

export function clearSession(): void {
  localStorage.removeItem(KEY);
  localStorage.removeItem(LOCK_KEY);
  window.dispatchEvent(new Event("mwanyi:session"));
}

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The PIN only keeps a borrowed or lost phone from being used casually while offline.
 * It is not the security boundary: the server session is. A 4-digit PIN hashed on the
 * device can be brute-forced by anyone who can read the device storage.
 */
export async function setPin(pin: string, userId: string): Promise<void> {
  localStorage.setItem(PIN_KEY, await sha256(`${userId}:${pin}`));
}
export function hasPin(): boolean {
  return typeof localStorage !== "undefined" && !!localStorage.getItem(PIN_KEY);
}
export async function checkPin(pin: string, userId: string): Promise<boolean> {
  const ok = localStorage.getItem(PIN_KEY) === (await sha256(`${userId}:${pin}`));
  if (ok) localStorage.setItem(LOCK_KEY, String(Date.now()));
  return ok;
}
export function isLocked(): boolean {
  if (!hasPin()) return false;
  const at = Number(localStorage.getItem(LOCK_KEY) ?? 0);
  return Date.now() - at > LOCK_AFTER_MS;
}

export interface NavItem {
  href: string;
  key: "dashboard" | "intake" | "lots" | "farmers" | "planting" | "market" | "admin";
}

/** Navigation is decided by role. Nobody is shown a screen they cannot use. */
export function navFor(role: Role): NavItem[] {
  const all: Record<NavItem["key"], NavItem> = {
    dashboard: { href: "/dashboard", key: "dashboard" },
    intake: { href: "/intake", key: "intake" },
    lots: { href: "/lots", key: "lots" },
    farmers: { href: "/farmers", key: "farmers" },
    planting: { href: "/planting", key: "planting" },
    market: { href: "/market-board", key: "market" },
    admin: { href: "/admin", key: "admin" },
  };
  switch (role) {
    case "org_admin": return [all.dashboard, all.lots, all.farmers, all.market, all.admin];
    case "exporter_manager": return [all.dashboard, all.lots, all.farmers, all.market];
    case "mill_manager": return [all.dashboard, all.intake, all.lots, all.farmers, all.market];
    case "buying_agent":
    case "agronomist": return [all.intake, all.farmers, all.planting, all.market];
  }
}

/**
 * The shell shows the name at the top centre with two links on each side, so four at most.
 * Anything beyond four moves into the menu. Prices is a public page and is the first to move.
 */
export function shellNavFor(role: Role): { left: NavItem[]; right: NavItem[]; more: NavItem[] } {
  const all = navFor(role);
  const main = all.length > 4 ? all.filter((n) => n.key !== "market") : all;
  const four = main.slice(0, 4);
  return { left: four.slice(0, 2), right: four.slice(2, 4), more: all.filter((n) => !four.includes(n)) };
}

/**
 * The session of the person who can use the app on this phone: stored, and either still valid or
 * guarded by a PIN, so an agent working offline past the token's end keeps going behind the PIN.
 * The shell sends anyone else to sign in, so the sign-in page and "/" use this same test.
 */
export function usableSession(): Session | null {
  const s = getStoredSession();
  return s && (!isExpired(s) || hasPin()) ? s : null;
}

/**
 * Where a signed-in person lands: after signing in, on opening the app from its icon, and on "/".
 * It is the home screen for the role, never a form: a field agent opens on field home, not on Buy.
 */
export function homeFor(role: Role): string {
  return hubFor(role);
}

/** Where the name at the top centre leads: the hub screen for the role. */
export function hubFor(role: Role): string {
  return role === "buying_agent" || role === "agronomist" ? "/field" : "/dashboard";
}

export function isFieldRole(role: Role): boolean {
  return role === "buying_agent" || role === "agronomist";
}
