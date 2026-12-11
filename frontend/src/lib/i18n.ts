import type { Lang } from "./types";

/**
 * UI strings. English is the source.
 *
 * A language appears in the switcher only when `reviewed` is true, meaning a native
 * speaker has checked every string. Luganda is wired in but not reviewed, so it is not
 * offered yet. Do not fill it with machine translation: a wrong word on a payment
 * screen costs trust on day one (see LOOPHOLE_ANALYSIS P3).
 */
const en = {
  "nav.dashboard": "Today",
  "nav.intake": "Buy",
  "nav.lots": "Lots",
  "nav.farmers": "Farmers",
  "nav.planting": "Assistant",
  "nav.market": "Prices",
  "nav.admin": "Admin",
  "sync.allSent": "All sent",
  "sync.waiting": "waiting to send",
  "sync.offline": "No network. Records are saved on this phone.",
  "sync.now": "Send now",
  // The rule for these lines is in lib/sync-state.ts.
  "sync.again": "Send again",
  "sync.proven": "Everything on this phone has reached the server.",
  "sync.never.short": "Nothing waiting",
  "sync.never": "Nothing is waiting on this phone. It has not brought down the records from the server yet.",
  "sync.demo": "Demo. Nothing is sent.",
  "sync.demo.short": "Demo",
  "sync.checking": "Checking this phone.",
  "menu.settings": "Settings",
  // The Assistant (app/(app)/planting/page.tsx).
  "assistant.today": "Today",
  "assistant.yesterday": "Yesterday",
  // A person's role, as the menu and Settings say it.
  "role.org_admin": "Admin",
  "role.exporter_manager": "Exporter manager",
  "role.mill_manager": "Mill or station manager",
  "role.buying_agent": "Buying agent",
  "role.agronomist": "Agronomist",
  // The farmer field on Buy. {n} and {total} are counts: fill them with fill().
  "buy.found.one": "1 farmer found.",
  "buy.found.many": "{n} farmers found.",
  "buy.found.more": "{total} farmers match. The first {n} are shown. Type more to shorten the list.",
  // The question asked before leaving a half-filled form (components/leave-guard.tsx).
  "leave.label": "Before you leave",
  "leave.stay": "Stay and finish",
  "leave.go": "Leave without saving",
  "leave.receipt.title": "This receipt is not saved.",
  "leave.receipt.body": "What you typed for this receipt will be lost if you leave now.",
  "leave.farmer.title": "This farmer is not saved.",
  "leave.farmer.body": "What you recorded for this farmer will be lost if you leave now.",
  "leave.name.title": "Your name is not saved.",
  "leave.name.body": "The name you typed will be lost if you leave now.",
  // Settings (app/(app)/settings/page.tsx).
  "settings.sound": "Sound when a receipt is saved",
  "settings.pin": "Change the PIN",
  "register.saveFailed": "The farmer was not saved. Try again. If it keeps failing, the phone may be out of storage.",
  "register.capturing": "Finish the plot capture, or stop it, before you save.",
  "consent.text":
    "We are recording your name, phone number and the location of your coffee plot. " +
    "Your buyer uses this to show that your coffee was not grown on land cleared of forest after 2020, " +
    "so that it can be sold in Europe. Your buyer keeps this record. It is not sold to anyone. " +
    "You can ask your buyer for a copy at any time, and you can ask for it to be removed. " +
    "Do you agree?",
  "consent.version": "2026-11-draft-1",
} as const;

export type StringKey = keyof typeof en;

const catalogue: Record<Lang, { reviewed: boolean; name: string; strings: Partial<Record<StringKey, string>> }> = {
  en: { reviewed: true, name: "English", strings: en },
  lg: { reviewed: false, name: "Luganda", strings: {} },
};

export function t(key: StringKey, lang: Lang = "en"): string {
  const c = catalogue[lang];
  return (c.reviewed ? c.strings[key] : undefined) ?? en[key];
}

/**
 * Puts counts into a string that names them in braces, such as "{n} farmers found."
 * The whole sentence stays one string, so a translator can put the number where the language wants it.
 */
export function fill(text: string, values: Record<string, number | string>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

export function availableLanguages(): { code: Lang; name: string }[] {
  return (Object.keys(catalogue) as Lang[]).filter((c) => catalogue[c].reviewed).map((c) => ({ code: c, name: catalogue[c].name }));
}

/** Languages a farmer can be registered with. Receipts fall back to English until a template is reviewed. */
export const FARMER_LANGUAGES: { code: Lang; name: string }[] = [
  { code: "lg", name: "Luganda" },
  { code: "en", name: "English" },
];
