"use client";

import { useAutoAnimate } from "@formkit/auto-animate/react";

/**
 * A list whose rows settle into place instead of jumping (DESIGN.md, section 4 "Lists" and section 7 "Lists settle"): a row that arrives slides in,
 * one that leaves (a record sent, a farmer filtered out) folds away, the rest close the gap.
 * Short, so a list used all day never feels slow. Off for people who ask for less motion (auto-animate does this itself).
 * Put the returned ref on the list element.
 */
export function useSettle<T extends HTMLElement>() {
  const [ref] = useAutoAnimate<T>({ duration: 160, easing: "cubic-bezier(0.2, 0.7, 0.1, 1)" });
  return ref;
}
