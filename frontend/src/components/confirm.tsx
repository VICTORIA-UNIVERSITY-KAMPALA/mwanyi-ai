"use client";

import { useEffect, useRef, useState } from "react";
import type { ButtonHTMLAttributes, KeyboardEvent } from "react";
import { Button } from "./ui";

/** True for `ms` after it is set, then false again. */
export function useTimedFlag(ms: number): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(id);
  }, [on, ms]);
  return [on, setOn];
}

// A click that comes this soon after a hold began or ended belongs to that hold. It is not a press of its own.
const SAME_PRESS_MS = 500;

/**
 * Press and hold to confirm something that cannot be undone. Letting go early cancels.
 * Works with a finger, a mouse, and Space or Enter held on the keyboard.
 * Spread `handlers` on the button, draw the fill while `holding`, and say so while `letGo`.
 *
 * A screen reader or a switch presses with no hold in it. For those the first press asks (`asked` is true
 * for six seconds, and the screen says "press again") and the second press confirms.
 * One hold confirms once: the timer ends, `onConfirm` runs, and nothing more runs until a new hold is begun.
 * Pass `off` while the work is under way, so a new hold cannot begin before the first one is answered.
 */
export function useHold(onConfirm: () => void, { ms = 900, off = false }: { ms?: number; off?: boolean } = {}) {
  const [held, setHeld] = useState(false);
  const [letGo, setLetGo] = useTimedFlag(2500);
  const [asked, setAsked] = useTimedFlag(6000);
  const confirm = useRef(onConfirm);
  const offNow = useRef(off);
  // When a hold last began or ended, so the click that the browser sends after it can be told apart from a press.
  const touched = useRef(0);
  useEffect(() => { confirm.current = onConfirm; offNow.current = off; });

  // Switched off in the middle of a hold: the hold stops counting at once and cannot confirm.
  const holding = held && !off;

  useEffect(() => {
    if (!holding) return;
    const id = setTimeout(() => {
      setHeld(false);
      if (offNow.current) return;
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(15);
      confirm.current();
    }, ms);
    return () => clearTimeout(id);
  }, [holding, ms]);

  const start = () => {
    touched.current = performance.now();
    if (offNow.current) return;
    setLetGo(false); setAsked(false); setHeld(true);
  };
  const cancel = () => {
    touched.current = performance.now();
    // A hold that was switched off part way is still let go here. Otherwise it would start counting again,
    // with nobody holding, as soon as the button was switched back on.
    if (held) setHeld(false);
    if (holding) setLetGo(true);
  };
  const holdKey = (e: KeyboardEvent) => e.key === " " || e.key === "Enter";

  return {
    holding,
    letGo,
    asked,
    ms,
    handlers: {
      // Only the main button of a mouse, or a finger or pen, begins a hold. A right click opens nothing and holds nothing.
      onPointerDown: (e: { button: number }) => { if (e.button === 0) start(); },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onBlur: cancel,
      onKeyDown: (e: KeyboardEvent) => {
        if (!holdKey(e)) return;
        // The key must not also click the button. A held key repeats, and every repeat would be a click.
        e.preventDefault();
        if (e.repeat) touched.current = performance.now(); else start();
      },
      onKeyUp: (e: KeyboardEvent) => {
        if (holdKey(e)) e.preventDefault();
        cancel();
      },
      onClick: () => {
        if (performance.now() - touched.current < SAME_PRESS_MS || offNow.current) return;
        // No hold came before this click, so it is from a screen reader or a switch. The second such press confirms.
        if (asked) { setAsked(false); confirm.current(); } else { setLetGo(false); setAsked(true); }
      },
      // A long press on a phone must not open the system menu.
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    },
  };
}

/** The fill that grows while the button is held. It is a timer, so it runs at a steady speed. */
export function HoldFill({ holding, ms }: { holding: boolean; ms: number }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 origin-left bg-background opacity-25"
      style={{ scale: holding ? "1 1" : "0 1", transition: `scale ${holding ? `${ms}ms linear` : "var(--t-quick) var(--ease)"}` }}
    />
  );
}

/** Copies `text` and says so in its label. */
export function CopyButton({
  text, label = "Copy", ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "children"> & { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "refused">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const id = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(id);
  }, [state]);

  return (
    <Button
      {...props}
      type="button"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setState("copied"); }
        catch { setState("refused"); }
      }}
    >
      <span aria-live="polite">
        {state === "copied" ? "Copied" : state === "refused" ? "Could not copy. Select the link instead." : label}
      </span>
    </Button>
  );
}
