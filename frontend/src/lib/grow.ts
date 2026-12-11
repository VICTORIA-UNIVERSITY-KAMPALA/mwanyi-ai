import { flushSync } from "react-dom";

/**
 * Opens something out of the thing that was pressed (DESIGN.md, "Motion"): the pressed row grows into the
 * screen it opens, instead of the screen swapping at once. Uses the browser's view transitions; where they
 * are missing, or the reader asks for less motion, the change simply happens.
 *
 * Mark the element the change opens with `data-grow` (one per screen). `from` is what was pressed.
 * Going back passes no `from`: the screen fades and the list fades in (it does not shrink into its row).
 */
export function grow(update: () => void, from?: Element | null): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!doc.startViewTransition || still) { update(); return; }
  const source = from instanceof HTMLElement ? from : null;
  if (source) source.style.viewTransitionName = "grow";
  const t = doc.startViewTransition(() => {
    if (source) source.style.viewTransitionName = "";
    flushSync(update);
    const target = document.querySelector<HTMLElement>("[data-grow]");
    if (target && source) target.style.viewTransitionName = "grow";
  });
  void t.finished.finally(() => {
    document.querySelectorAll<HTMLElement>("[data-grow]").forEach((el) => { el.style.viewTransitionName = ""; });
  });
}
