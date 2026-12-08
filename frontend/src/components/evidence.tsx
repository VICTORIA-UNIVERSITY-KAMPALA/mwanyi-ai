"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import type { PlotGeometry } from "@/lib/geo";

/*
 * The evidence is the ornament. See DESIGN.md, section 4.
 * Everything drawn here comes from a real record: a plot boundary, a day's receipts, a figure.
 * Nothing in this file is decoration that could be shown without data.
 */

/** Latitude and longitude as an inscription, six decimals, the way the EU asks for them. */
export function fmtCoord([lng, lat]: [number, number]): string {
  return `${Math.abs(lat).toFixed(6)} ${lat < 0 ? "S" : "N"}, ${Math.abs(lng).toFixed(6)} ${lng < 0 ? "W" : "E"}`;
}

/** The first coordinate of a plot, for the inscription under its shape. */
export function plotAnchor(geom: PlotGeometry): [number, number] {
  return geom.type === "Point" ? geom.coordinates : geom.coordinates[0][0];
}

/**
 * A plot drawn as line art. A walked boundary is its real outline, scaled to fit.
 * A single point is a small cross inside a ring: it says "we know where, not yet what shape".
 */
export function PlotShape({
  geom, size = 40, draw = false, className, label,
}: { geom: PlotGeometry; size?: number; draw?: boolean; className?: string; label?: string }) {
  let body;
  if (geom.type === "Polygon" && geom.coordinates[0]?.length >= 3) {
    const ring = geom.coordinates[0];
    const lat0 = ring[0][1];
    const k = Math.cos((lat0 * Math.PI) / 180);
    const pts = ring.map(([lng, lat]) => [lng * k, -lat] as const);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const w = Math.max(...xs) - minX || 1e-9, h = Math.max(...ys) - minY || 1e-9;
    const s = 84 / Math.max(w, h);
    const ox = (100 - w * s) / 2, oy = (100 - h * s) / 2;
    const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${(ox + (x - minX) * s).toFixed(1)} ${(oy + (y - minY) * s).toFixed(1)}`).join(" ") + " Z";
    body = <path d={d} pathLength={1} className={draw ? "plot-draw" : undefined} />;
  } else {
    body = (
      <>
        <circle cx="50" cy="50" r="40" pathLength={1} className={draw ? "plot-draw" : undefined} strokeDasharray={draw ? undefined : "5 6"} />
        <path d="M50 38v24M38 50h24" />
      </>
    );
  }
  return (
    <svg
      width={size} height={size} viewBox="0 0 100 100" fill="none" stroke="currentColor"
      strokeWidth={size >= 64 ? 2.5 : 4} strokeLinejoin="miter"
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={clsx("shrink-0", className)}
    >
      {body}
    </svg>
  );
}

/** One mark per receipt, as tall as its weight. A day's buying, read like a ledger margin. */
export function Ticks({ values, className }: { values: number[]; className?: string }) {
  if (values.length === 0) return null;
  const shown = values.slice(-28);
  const max = Math.max(...shown);
  return (
    <div aria-hidden="true" className={clsx("flex h-9 items-end gap-[3px]", className)}>
      {shown.map((v, i) => (
        <span
          key={i} className="tick w-[3px] bg-current"
          style={{ height: `${Math.max(12, (v / max) * 100)}%`, animationDelay: `${200 + i * 30}ms` }}
        />
      ))}
    </div>
  );
}

/** Counts up to a real figure, once per change. Instant when the user asks for less motion. */
export function useCountUp(target: number, ms = 900): number {
  const [value, setValue] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dur = still ? 1 : ms;
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - (1 - p) ** 3;
      setValue(a + (target - a) * eased);
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}
