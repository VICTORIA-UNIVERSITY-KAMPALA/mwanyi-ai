import type { Farmer } from "./types";

/*
 * The logic of a field that searches a list as you type (WAI-ARIA 1.2 combobox, editable, with a listbox,
 * manual selection). Nothing here touches the page, so every rule can be tested. The field itself is in
 * app/(app)/intake/page.tsx.
 */

export type Found<T> = {
  /** The rows to show, at most `limit`. */
  rows: T[];
  /** How many farmers match in all. More than `rows.length` means the list was cut. */
  total: number;
  /** False while too little is typed to search. "No farmer found" may be said only when this is true. */
  ready: boolean;
};

/**
 * The farmers whose name or phone holds what was typed.
 * A name needs two letters. A phone number needs three digits, and may be typed the way people say it:
 * numbers are stored as +256772..., so a leading 0 is dropped and spaces and dashes are ignored.
 */
export function findFarmers<T extends Pick<Farmer, "fullName" | "phone">>(all: T[], typed: string, limit: number): Found<T> {
  const q = typed.trim().toLowerCase();
  const none: Found<T> = { rows: [], total: 0, ready: false };
  let hits: T[];
  if (/^[\d\s+()-]+$/.test(q)) {
    const digits = q.replace(/\D/g, "").replace(/^0/, "");
    if (digits.length < 3) return none;
    hits = all.filter((f) => (f.phone ?? "").replace(/\D/g, "").includes(digits));
  } else {
    if (q.length < 2) return none;
    hits = all.filter((f) => f.fullName.toLowerCase().includes(q));
  }
  return { rows: hits.slice(0, limit), total: hits.length, ready: true };
}

export type ComboState = {
  /** How many rows match what is typed, whether the list is shown or not. */
  count: number;
  /** The marked row, or -1 when none is marked. */
  active: number;
  /** Escape closed the list for what is typed now. */
  shut: boolean;
  /** The field holds some text. */
  hasText: boolean;
};

export type ComboMove =
  /** Mark this row. It also shows the list if Escape had closed it. */
  | { do: "mark"; index: number }
  /** Show the list again and mark nothing. */
  | { do: "open" }
  /** Close the list and keep what is typed. */
  | { do: "shut" }
  /** Take this row. */
  | { do: "choose"; index: number }
  /** Empty the field. */
  | { do: "clear" };

/**
 * What a key does in the field. Null means the key is not ours: the field handles it as any text field
 * would (the caret moves, Tab leaves, Enter does nothing).
 */
export function comboKey(key: string, alt: boolean, s: ComboState): ComboMove | null {
  const n = s.count;
  const open = !s.shut && n > 0;
  // A marked row can be past the end for a moment, when the list has just become shorter.
  const active = s.active < n ? s.active : -1;
  switch (key) {
    case "ArrowDown":
      if (!n) return null;
      if (alt) return open ? null : { do: "open" };
      return { do: "mark", index: open && active < n - 1 ? active + 1 : 0 };
    case "ArrowUp":
      if (!n) return null;
      if (alt) return open ? { do: "shut" } : null;
      return { do: "mark", index: open && active > 0 ? active - 1 : n - 1 };
    // With no row marked, Home and End move the caret in the field as usual.
    case "Home":
      return open && active >= 0 ? { do: "mark", index: 0 } : null;
    case "End":
      return open && active >= 0 ? { do: "mark", index: n - 1 } : null;
    case "Enter":
      if (!open) return null;
      if (active >= 0) return { do: "choose", index: active };
      // One match leaves nothing to choose between, so Enter takes it.
      return n === 1 ? { do: "choose", index: 0 } : null;
    case "Escape":
      if (open) return { do: "shut" };
      return s.hasText ? { do: "clear" } : null;
    default:
      return null;
  }
}
