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
  "sync.rejected": "need attention",
  "sync.now": "Send now",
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

export function availableLanguages(): { code: Lang; name: string }[] {
  return (Object.keys(catalogue) as Lang[]).filter((c) => catalogue[c].reviewed).map((c) => ({ code: c, name: catalogue[c].name }));
}

/** Languages a farmer can be registered with. Receipts fall back to English until a template is reviewed. */
export const FARMER_LANGUAGES: { code: Lang; name: string }[] = [
  { code: "lg", name: "Luganda" },
  { code: "en", name: "English" },
];
