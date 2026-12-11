/*
 * Leaving a half-filled form. The rule for which press on a link counts as leaving is kept here, away from
 * the page, so it can be tested. The question itself is in components/leave-guard.tsx.
 */

export type LinkFacts = { href: string; target?: string | null; download?: boolean };
export type PressFacts = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

const path = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

/**
 * True when this press on this link would swap the screen for another screen of the app, so that what is
 * typed on it would be lost. `here` is the address of the screen now.
 *
 * Not counted, because the screen stays as it is: a press that opens a new tab or window (a modifier key,
 * the middle button, a target), a download, and a link to a place on the same screen. A link to another
 * site is not counted either: the browser unloads the page for it and asks its own question.
 */
export function leavesPage(link: LinkFacts, press: PressFacts, here: string): boolean {
  if (press.button !== 0 || press.metaKey || press.ctrlKey || press.shiftKey || press.altKey) return false;
  if (link.download || (link.target && link.target !== "_self")) return false;
  let to: URL, from: URL;
  try {
    from = new URL(here);
    to = new URL(link.href, from);
  } catch {
    return false;
  }
  if (to.origin !== from.origin) return false;
  return path(to.pathname) !== path(from.pathname);
}
