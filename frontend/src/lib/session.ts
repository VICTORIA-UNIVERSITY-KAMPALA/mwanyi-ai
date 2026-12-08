import type { Role, Session } from "./types";

const KEY = "mwanyi.session";
const PIN_KEY = "mwanyi.pin";
const LOCK_KEY = "mwanyi.unlockedAt";
const LOCK_AFTER_MS = 12 * 60 * 60 * 1000; // ask for the PIN again after 12 hours

export function getSession(): Session | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Session | null;
    if (!s || new Date(s.expiresAt).getTime() < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

export function setSession(s: Session): void {
  localStorage.setItem(KEY, JSON.stringify(s));
  localStorage.setItem(LOCK_KEY, String(Date.now()));
  window.dispatchEvent(new Event("mwanyi:session"));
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

export function homeFor(role: Role): string {
  return role === "buying_agent" || role === "agronomist" ? "/intake" : "/dashboard";
}

/** Where the name at the top centre leads: the hub screen for the role. */
export function hubFor(role: Role): string {
  return role === "buying_agent" || role === "agronomist" ? "/field" : "/dashboard";
}

export function isFieldRole(role: Role): boolean {
  return role === "buying_agent" || role === "agronomist";
}
