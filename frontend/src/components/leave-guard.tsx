"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { t } from "@/lib/i18n";
import { leavesPage } from "@/lib/leave";
import { Label } from "./hub";

/*
 * Asking before a half-filled form is left. See DESIGN.md, "Pop-up".
 *   - A form says it holds unsaved work with useLeaveGuard(dirty, title, body).
 *   - Reload, closing the tab and a link to another site ask through the browser's own box. Its words are not ours.
 *   - Links inside the shell ask through LeaveDialog. The shell catches them with guardLinks, so a link needs
 *     nothing of its own: any <a href> or next/link inside the shell is covered.
 *   - Anything that leaves without a link (router.push from a button, signing out) calls askToLeave first.
 *   - The browser's Back (the back gesture on Android too) asks through LeaveDialog as well. Next.js has no
 *     way to stop a step back, so a dirty form puts one more entry with the same address into the history.
 *     The first step back then lands on the same screen, the form stays, and the question is asked.
 * Not covered: a jump of more than one step through the history, a second step back while the question is
 * open, the PIN lock and a session that runs out.
 *
 * The state lives in this module and the question travels as a window event, as in notes.tsx,
 * so a page needs no provider around it.
 */

type Words = { title: string; body: string };
type Ask = { words: Words; go: () => void; stay?: () => void };

const EVENT = "mwanyi:leave";
/** Marks the history entry a dirty form adds for itself, so it is never added twice. */
const HELD = "mwanyiLeave";
/** True from the moment a form takes its added entry out again until that step back has landed. */
let undoing = false;
/** The form that holds unsaved work now, in its own words. Null when nothing would be lost. */
let guard: Words | null = null;
/** How many LeaveDialogs are on the page. With none, nobody could answer, so nothing is asked. */
let dialogs = 0;
/** True only while a link the person chose to follow is pressed again, so that press is let through. */
let passing = false;
/** Soft navigation, lent by LeaveDialog for the rare link that has left the page before the answer came. */
let push: ((href: string) => void) | null = null;

/**
 * Asks before leaving, when a half-filled form is open. Returns true when it asked: the caller must then
 * not leave. `go` runs later, and only if the person chooses to leave. Returns false when nothing would be
 * lost: the caller leaves as usual.
 *
 *   if (!askToLeave(() => router.push(href))) router.push(href);
 *
 * `stay` runs if the person chooses to stay. Only the step back needs it.
 */
export function askToLeave(go: () => void, stay?: () => void): boolean {
  if (!guard || !dialogs) return false;
  window.dispatchEvent(new CustomEvent<Ask | null>(EVENT, { detail: { words: guard, go, stay } }));
  return true;
}

/**
 * The shell's capture handler for presses: onClickCapture={guardLinks} on the frame.
 * A press on a link that would swap the screen is held back while a form is half filled, and the question
 * is asked. If the person chooses to leave, the same link is pressed again and passes, so its own onClick
 * and the way it navigates (push or replace, scroll) stay exactly as the link was written.
 */
export function guardLinks(e: MouseEvent<HTMLElement>) {
  if (!guard || passing || !(e.target instanceof Element)) return;
  const link = e.target.closest<HTMLAnchorElement>("a[href]");
  if (!link) return;
  const facts = { href: link.href, target: link.getAttribute("target"), download: link.hasAttribute("download") };
  if (!leavesPage(facts, e, window.location.href)) return;
  const go = () => {
    if (!link.isConnected) { push?.(link.pathname + link.search + link.hash); return; }
    passing = true;
    try { link.click(); } finally { passing = false; }
  };
  if (!askToLeave(go)) return;
  // Held back here, before the link's own handlers: they run when the link is pressed again.
  e.preventDefault();
  e.stopPropagation();
}

/**
 * While `dirty`, leaving asks first. Call it in the form's page, above any early return.
 * `title` says what is not saved and `body` says what would be lost.
 */
export function useLeaveGuard(dirty: boolean, title: string, body: string) {
  useEffect(() => {
    if (!dirty) return;
    const mine: Words = { title, body };
    guard = mine;
    const here = window.location.href;
    // Set once the person has chosen to leave by a step back, so the browser does not ask a second time
    // when that step unloads the page.
    let leaving = false;
    // One more entry with this address. The state is Next's own with a mark added, so Next treats the step
    // back from it as a return to this same screen and the form stays as it is.
    const hold = () => {
      if (window.location.href !== here || window.history.state?.[HELD]) return;
      window.history.pushState({ ...window.history.state, [HELD]: true }, "", here);
    };
    hold();
    const onBack = () => {
      // The step back that takes the added entry out after a save, arriving after the form is dirty again.
      if (undoing) { undoing = false; hold(); return; }
      // A jump to another screen cannot be held. The form goes, and the cleanup below closes the question.
      if (window.location.href !== here || window.history.state?.[HELD]) return;
      const go = () => { leaving = true; window.history.back(); };
      // The entry is added again only when the person presses Stay. Chrome steps over an entry that a page
      // adds with no press, so one added here, at once, would not hold the next step back.
      if (!askToLeave(go, hold)) go();
    };
    window.addEventListener("popstate", onBack);
    const onUnload = (e: BeforeUnloadEvent) => {
      if (leaving) return;
      e.preventDefault();
      // Older Android browsers ask only when this old field is set.
      e.returnValue = "1";
    };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("popstate", onBack);
      if (guard !== mine) return;
      guard = null;
      // Saved, and still on this screen: take the added entry out again, so the next step back leaves at
      // once. Asked a moment later, because the guard may only be changing its words, and then it stays.
      queueMicrotask(() => {
        if (guard || window.location.href !== here || !window.history.state?.[HELD]) return;
        undoing = true;
        window.addEventListener("popstate", () => setTimeout(() => { undoing = false; }), { once: true });
        window.history.back();
      });
      // Saved, or the form is gone: a question still on the screen has nothing left to ask.
      window.dispatchEvent(new CustomEvent<Ask | null>(EVENT, { detail: null }));
    };
  }, [dirty, title, body]);
}

/**
 * The one place the question shows. Rendered once, by the shell, inside the scaled frame.
 * A pop-up: it takes the centre and the rest dims. The safe choice is the button and has the focus;
 * leaving is the plain link. Escape and a press on the dimmed ground both mean stay.
 */
export function LeaveDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [ask, setAsk] = useState<Ask | null>(null);

  // What to do on Stay, for the question on the screen now. A ref, because closing the dialog also reports
  // a stay, a moment later, and by then the answer has been given.
  const onStay = useRef<(() => void) | null>(null);

  useEffect(() => {
    const on = (e: Event) => {
      const detail = (e as CustomEvent<Ask | null>).detail;
      onStay.current = detail?.stay ?? null;
      setAsk(detail);
    };
    window.addEventListener(EVENT, on);
    dialogs++;
    push = (href) => router.push(href);
    return () => { window.removeEventListener(EVENT, on); dialogs--; push = null; };
  }, [router]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ask && !d.open) d.showModal();
    if (!ask && d.open) d.close();
  }, [ask]);

  const stay = () => {
    const then = onStay.current;
    onStay.current = null;
    setAsk(null);
    then?.();
  };
  const leave = () => {
    const go = ask?.go;
    onStay.current = null;
    // Closed first, so nothing lies over the link when it is pressed again.
    ref.current?.close();
    setAsk(null);
    go?.();
  };

  return (
    <dialog
      ref={ref} role="alertdialog" className="pop" aria-labelledby="leave-title" aria-describedby="leave-body"
      onClose={stay}
      onClick={(e) => { if (e.target === ref.current) stay(); }}
    >
      {ask && (
        <div className="flex flex-col items-center gap-5 text-center">
          <Label>{t("leave.label")}</Label>
          <h2 id="leave-title" className="text-[32px] leading-[1.05] sm:text-[40px]">{ask.words.title}</h2>
          <p id="leave-body">{ask.words.body}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button" autoFocus
              className="min-tap inline-flex items-center rounded-md bg-primary-foreground px-6 font-semibold text-primary"
              onClick={stay}
            >
              {t("leave.stay")}
            </button>
            <button type="button" className="min-tap px-2 underline underline-offset-4 hover:no-underline" onClick={leave}>
              {t("leave.go")}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
