"use client";

import { useEffect, useRef, useState } from "react";
import type { ButtonHTMLAttributes, KeyboardEvent } from "react";
import { Button } from "./ui";

/** True for `ms` after it is set, then false again. */
function useTimedFlag(ms: number): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(id);
  }, [on, ms]);
  return [on, setOn];
}

/**
 * Press and hold to confirm something that cannot be undone. Letting go early cancels.
 * Works with a finger, a mouse, and Space or Enter held on the keyboard.
 * Spread `handlers` on the button, draw the fill while `holding`, and say so while `letGo`.
 */
export function useHold(onConfirm: () => void, { ms = 900, off = false }: { ms?: number; off?: boolean } = {}) {
  const [holding, setHolding] = useState(false);
  const [letGo, setLetGo] = useTimedFlag(2500);
  const confirm = useRef(onConfirm);
  useEffect(() => { confirm.current = onConfirm; });

  useEffect(() => {
    if (!holding) return;
    const id = setTimeout(() => {
      setHolding(false);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(15);
      confirm.current();
    }, ms);
    return () => clearTimeout(id);
  }, [holding, ms]);

  const start = () => { if (!off) { setLetGo(false); setHolding(true); } };
  const cancel = () => { if (holding) { setHolding(false); setLetGo(true); } };

  return {
    holding,
    letGo,
    ms,
    handlers: {
      onPointerDown: start,
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onBlur: cancel,
      onKeyDown: (e: KeyboardEvent) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) start(); },
      onKeyUp: cancel,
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
