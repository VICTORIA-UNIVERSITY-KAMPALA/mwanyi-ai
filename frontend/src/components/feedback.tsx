"use client";

import clsx from "clsx";
import type { ReactNode } from "react";
import "./feedback.css";

/*
 * How a button answers a press that takes time or is refused. See DESIGN.md, sections 4 and 7,
 * and the audit of 9 December, U3.
 *   - Working: one arc turns beside the busy word.
 *   - Done: a check draws itself, once, then the button settles back or the next screen arrives.
 *   - Refused: the control that was refused shakes once, sideways.
 * None of this is used on the Buy form, except the check on its Save button.
 */

/** True when the person asked the device for less motion. */
export function lessMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A refusal shakes the control that was refused: once, sideways, 240 ms, easing out.
 * Call it when the server or a rule says no. Never call it for a lost connection, which is not a refusal.
 * It does nothing for people who ask for less motion: the words and the dashed line still say what happened.
 */
export function shake(el: Element | null | undefined) {
  if (!el || lessMotion() || typeof el.animate !== "function") return;
  // A second refusal while the first shake still runs starts over. Two shakes never run on top of each other.
  for (const a of el.getAnimations()) if (a.id === "refused") a.cancel();
  const run = el.animate(
    [0, -6, 5, -3, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
    { duration: 240, easing: "cubic-bezier(0.2, 0.7, 0.1, 1)" },
  );
  run.id = "refused";
}

/** How long a drawn check stays before the next screen takes its place: the 240 ms of drawing, then a short rest. */
const CHECK_MS = 480;

/**
 * Resolves when the drawn check has been seen. Await it between the save and the next screen.
 * It waits the same time for people who ask for less motion. For them the check does not draw, it is simply
 * there, and it must still be seen: the state changes even when nothing moves.
 */
export function checkSeen(): Promise<void> {
  return new Promise((done) => setTimeout(done, CHECK_MS));
}

// One place on the page that a screen reader listens to. It is kept outside every screen,
// so a result is still read out when the screen that caused it has already gone.
let speaker: HTMLElement | null = null;
let speakLater: ReturnType<typeof setTimeout> | undefined;

/**
 * Says a result aloud to a screen reader, politely, after what it is reading now.
 * Use it when the screen changes at the moment of the result, so a status line on that screen would be lost.
 */
export function announce(text: string) {
  if (typeof document === "undefined") return;
  if (!speaker || !speaker.isConnected) {
    speaker = document.createElement("div");
    speaker.setAttribute("role", "status");
    speaker.className = "sr-only";
    document.body.append(speaker);
  }
  const el = speaker;
  // A region that has only just been added, or that holds the same words, is not read again.
  // So it is emptied first and the words are put in a moment later.
  el.textContent = "";
  clearTimeout(speakLater);
  speakLater = setTimeout(() => { el.textContent = text; }, 100);
}

/** Working: one arc that turns. It stands still for people who ask for less motion, and the word beside it says the same. */
export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      className={clsx("shrink-0 animate-spin motion-reduce:animate-none", className)}
    >
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.5" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Done: a check that draws itself, once, when it is first put on the page. It takes the text colour unless a class
 * gives it another. To draw it again, put a new one on the page (give it a new key).
 */
export function DrawnCheck({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={clsx("shrink-0", className)}>
      <path className="fb-check" d="M4 12.5l5.5 5.5L20 6.5" pathLength={1} stroke="currentColor" strokeWidth="2.8" />
    </svg>
  );
}

/**
 * Shows one of several lines in the same place. The place is as large as the largest line,
 * so nothing around it moves when the words change. The lines not shown are hidden from screen readers too.
 */
export function Swap<K extends string>({ show, lines, className }: { show: K; lines: Record<K, ReactNode>; className?: string }) {
  return (
    <span className={clsx("grid", className)}>
      {(Object.entries(lines) as [K, ReactNode][]).map(([k, line]) => (
        <span key={k} className={clsx("col-start-1 row-start-1", k !== show && "invisible")}>{line}</span>
      ))}
    </span>
  );
}
