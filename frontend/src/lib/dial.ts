/**
 * The dock is a dial (DESIGN.md, "Navigation"): a fixed ring of places, and the selected one sits in the
 * middle slot. The ring never changes its order, it only turns. These are the rules, with no screen in them,
 * so they can be tested. The drawing is Dock in components/app-shell.tsx.
 *
 * The ring is the order in the document: the first links, home, the last links. A slot is a place on the
 * screen, counted from the left end. The middle slot is the one with as many slots on each side.
 */

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** The slot of each ring item, in ring order, when the item at `selected` sits in the middle. */
export function dialSlots(count: number, selected: number): number[] {
  const mid = Math.floor(count / 2);
  return Array.from({ length: count }, (_, i) => mod(i - selected + mid, count));
}

/**
 * The shortest turn from one selection to another, in slots. Positive: every item moves towards the left end.
 * With five places it is never more than two slots either way.
 */
export function dialTurn(count: number, from: number, to: number): number {
  const mid = Math.floor(count / 2);
  return mod(to - from + mid, count) - mid;
}

/**
 * Which ring items leave one end and come in at the other during a turn, in ring order.
 * Such an item must not slide across the whole dock: it goes out at its end and comes in at the far one.
 */
export function dialWraps(count: number, from: number, to: number): boolean[] {
  const turn = dialTurn(count, from, to);
  return dialSlots(count, from).map((slot) => slot - turn < 0 || slot - turn > count - 1);
}

/**
 * Which ring item is selected for a path. `hrefs` is the ring and `home` is the place of home in it.
 * Home wins on its own path, also when another item leads to the same screen. A screen under an item
 * (a farmer's own page under Farmers) selects that item. A path outside the ring keeps home in the middle,
 * and then nothing is the current page.
 */
export function dialSelected(hrefs: readonly string[], home: number, pathname: string): { index: number; current: boolean } {
  const at = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  if (at(hrefs[home])) return { index: home, current: true };
  const index = hrefs.findIndex((href, i) => i !== home && at(href));
  return index < 0 ? { index: home, current: false } : { index, current: true };
}
