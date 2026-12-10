"use client";

import { useEffect } from "react";
import "./press.css";

// What counts as something a person can press.
const PRESSABLE = "a[href], button, summary, label, [role='button'], [role='option'], input[type='checkbox'], input[type='radio']";

/**
 * Every press is answered. Where the finger or pointer lands on something that can be pressed,
 * a small cut mark opens and fades, and a phone that can gives one short tap.
 * It is the same everywhere, so people learn that the product heard them, even with a slow network.
 * It draws nothing for people who ask for less motion, and nothing on a control that is switched off.
 */
export function PressMark() {
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      const hit = e.target.closest(PRESSABLE);
      if (!hit || hit.matches(":disabled, [aria-disabled='true']")) return;
      // Touch only: a mouse has its own click. Not every phone has this, so it may do nothing.
      if (e.pointerType === "touch") navigator.vibrate?.(8);
      if (still.matches) return;
      const mark = document.createElement("span");
      mark.className = "press-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.style.left = `${e.clientX}px`;
      mark.style.top = `${e.clientY}px`;
      mark.addEventListener("animationend", () => mark.remove(), { once: true });
      document.body.append(mark);
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);
  return null;
}
