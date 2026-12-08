"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PLANT } from "./logo";

// The splash: the mark grows. See DESIGN.md, section 7.
// A line of ground draws, the plant rises out of it, it sways once as it settles, and a wave flows out from it.
// The mark stands alone in the centre: no name, so nothing on this screen waits for a font.
// Inline SVG and CSS only, so it shows from the first HTML, before any script runs, and works with no network.
// Use it for whole-app waits only: launch, first sign-in, after an update. Never inside a screen.

export function Splash({
  message, progress, cover = false, leaving = false,
}: {
  /** One plain line saying what is happening, for waits that go on. */
  message?: string;
  /** Real counts only. Shown as "done of total" with a thin line. */
  progress?: { done: number; total: number };
  /** Lie over the whole window instead of taking a place in the page. */
  cover?: boolean;
  /** The app is ready underneath: fade away. */
  leaving?: boolean;
}) {
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null;
  return (
    <div
      className={`splash flex flex-col overflow-hidden items-center justify-center bg-background p-6 text-foreground ${cover ? "fixed inset-0 z-50" : "relative min-h-dvh flex-1"} ${leaving ? "splash-leave" : ""}`}
      role="status" aria-live="polite" aria-hidden={leaving || undefined}
    >
      {/* The wave: once the plant stands, two rings flow from its centre out past the edges of the screen. */}
      <span aria-hidden="true" className="splash-wave" />
      <span aria-hidden="true" className="splash-wave splash-wave-2" />
      {/* The size follows the smaller side of the screen, so the mark is large on a phone and on a desk alike. */}
      <svg viewBox="0 0 256 256" fill="none" aria-hidden="true" className="size-[clamp(144px,34vmin,240px)] shrink-0 overflow-visible">
        <path className="splash-ground" d="M56 236H200" pathLength={1} stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
        <path className="splash-plant" d={PLANT} fill="var(--proven)" />
      </svg>
      <div className="absolute inset-x-6 bottom-[12dvh] mx-auto flex max-w-xs flex-col items-center gap-2 text-center">
        {message ? (
          <p>
            {message}
            {progress && <> <span className="num font-mono">{progress.done} of {progress.total}</span></>}
          </p>
        ) : (
          <>
            <span className="sr-only">Opening Mwanyi Ai</span>
            {/* A wait with no end must say so. This line stays hidden for six seconds, then appears. */}
            <p className="splash-late">Still opening. Check the network, then reload.</p>
          </>
        )}
        {pct !== null && (
          <div className="relative h-0.5 w-full bg-border" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <span className="absolute inset-y-0 left-0 bg-foreground" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

/** When a page last handed the splash on to the next screen, in page time. */
export const handover = { at: -Infinity };

/** How long the first splash has been on screen, so a second one can join it mid-growth. */
function splashAge(): number {
  const painted = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
  return Math.max(0, performance.now() - painted);
}

/**
 * The splash over a screen that is getting ready. It covers the window. When the screen is ready the
 * splash first finishes growing, then fades away over it, so the mark is never cut off half drawn.
 * With `continued`, it takes over from a splash already showing and carries on from the same moment.
 */
/** The growth takes about 1.7 seconds and the wave after it about 1.1. The splash stays this long, so it is seen whole and is never a flash. */
const SPLASH_MIN_MS = 2800;

export function SplashVeil({ leaving, continued = false }: { leaving: boolean; continued?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const shownAt = useRef(0);
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);

  useLayoutEffect(() => {
    // Before the first paint: start every part of the drawing as far along as the splash it replaces.
    const age = continued ? splashAge() : 0;
    shownAt.current = performance.now() - age;
    if (continued) ref.current?.style.setProperty("--splash-at", `${-Math.round(age)}ms`);
  }, [continued]);

  useEffect(() => {
    if (!leaving) return;
    // The screen is ready. Let the plant finish growing first, unless the person asked for less motion.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wait = still ? 0 : Math.max(0, SPLASH_MIN_MS - (performance.now() - shownAt.current));
    const fade = setTimeout(() => setFading(true), wait);
    const end = setTimeout(() => setGone(true), wait + 200);
    return () => { clearTimeout(fade); clearTimeout(end); };
  }, [leaving]);

  if (gone) return null;
  return (
    <div ref={ref} className="contents">
      <Splash cover leaving={fading} />
    </div>
  );
}
