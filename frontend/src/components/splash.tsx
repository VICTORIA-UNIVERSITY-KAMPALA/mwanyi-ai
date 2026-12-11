"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { M_HEART, M_LEGS, M_WIDTH, NAME_HEIGHT, NAME_REST, NAME_WIDTH } from "./logo-paths";

// The splash: the logo is stamped. See DESIGN.md, section 7.
// In: the two legs of the M rise, its green heart stamps down, then the M steps left and the rest of the
// name is uncovered beside it. It ends on the lockup, and stands still. Once, never looping.
// Out: when the app is ready, the entry runs back into the green heart, and the app opens out from it in a growing circle.
// The name is drawn from the font's outlines, so nothing on this screen waits for a font.
// Inline SVG and CSS only, so it shows from the first HTML, before any script runs, and works with no network.
// Use it for whole-app waits only: launch, first sign-in, after an update. Never inside a screen.

/** How far the M starts right of its place in the name, so that it stands in the centre on its own. */
const M_START = NAME_WIDTH / 2 - M_WIDTH / 2;

export function Splash({
  message, progress, cover = false, leaving = false,
}: {
  /** One plain line saying what is happening, for waits that go on. */
  message?: string;
  /** Real counts only. Shown as "done of total" with a thin line. */
  progress?: { done: number; total: number };
  /** Lie over the whole window instead of taking a place in the page. */
  cover?: boolean;
  /** The app is ready underneath: the logo folds back into its heart and the app opens out from it. */
  leaving?: boolean;
}) {
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : null;
  return (
    <div
      className={`splash flex flex-col overflow-hidden items-center justify-center bg-background p-6 text-foreground ${cover ? "fixed inset-0 z-50" : "relative min-h-dvh flex-1"} ${leaving ? "splash-leave" : ""}`}
      role="status" aria-live="polite" aria-hidden={leaving || undefined}
    >
      {/* The size follows the smaller side of the screen, so the name is large on a phone and on a desk alike. */}
      <svg viewBox={`0 0 ${NAME_WIDTH} ${NAME_HEIGHT}`} aria-hidden="true" className="splash-name h-auto w-[clamp(240px,62vmin,460px)] shrink-0 overflow-visible">
        <g className="splash-slide" style={{ "--m-start": `${M_START}px` } as CSSProperties}>
          <path className="splash-legs" d={M_LEGS} fill="currentColor" />
          <path className="splash-heart" d={M_HEART} fill="var(--proven)" />
          <path className="splash-rest" d={NAME_REST} fill="currentColor" />
        </g>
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
 * splash first finishes its entry, then leaves over it, so the logo is never cut off half stamped.
 * With `continued`, it takes over from a splash already showing and carries on from the same moment.
 */
/** The entry takes about 1.5 seconds; a short hold follows so the whole name is read. The splash stays this long, so it is never a flash. */
const SPLASH_MIN_MS = 1900;
/** The exit folds back into the heart and opens the app from it: 1.3 seconds. With less motion it only fades. */
const SPLASH_EXIT_MS = 1300;
const SPLASH_FADE_MS = 240;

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
    // The screen is ready. Let the entry finish first, unless the person asked for less motion.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wait = still ? 0 : Math.max(0, SPLASH_MIN_MS - (performance.now() - shownAt.current));
    const fade = setTimeout(() => setFading(true), wait);
    const end = setTimeout(() => setGone(true), wait + (still ? SPLASH_FADE_MS : SPLASH_EXIT_MS));
    return () => { clearTimeout(fade); clearTimeout(end); };
  }, [leaving]);

  if (gone) return null;
  return (
    <div ref={ref} className="contents">
      <Splash cover leaving={fading} />
    </div>
  );
}
