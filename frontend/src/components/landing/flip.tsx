"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useRef, useState, type ReactNode } from "react";

export interface Stage {
  /** One short word for the record, written on the desk beside it. */
  word: string;
  title: string;
  caption: string;
  record: ReactNode;
}

/**
 * The chain of custody, drawn as it sounds. Redone on 10 Dec 2026: the owner asked for a new concept for Story,
 * and turned down photos here (a sideways road of photo stops was tried and rejected the same day).
 *
 * The screen holds still while the page scrolls. The four records land on a desk one after another and stay
 * there, overlapping like real paperwork, each pinned at the top. A red thread runs from pin to pin, reaching the
 * next paper as it lands: by the end the plot, the receipt, the lot and the pack are tied in one line, which is
 * what the EUDR asks an exporter to show.
 *
 * Cost: one scroll listener and one state change per record (four in all). Only transform, opacity and the
 * thread's drawn length animate. Nothing is measured while the page scrolls.
 */

// Where each paper lies on the desk, as a share of the desk, and how it is turned. The pin is at the top middle.
const SPOTS = [
  { x: 2, y: 4, r: -4 },
  { x: 50, y: 0, r: 3 },
  { x: 6, y: 47, r: 2 },
  { x: 50, y: 41, r: -3 },
];
const PAPER_W = 46;

export function Flip({ stages }: { stages: Stage[] }) {
  const track = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  const last = stages.length - 1;
  const [at, setAt] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const next = Math.min(last, Math.max(0, Math.round(v * last)));
    setAt((was) => (was === next ? was : next));
  });
  const stage = stages[at];
  const pins = SPOTS.slice(0, stages.length).map((s) => [s.x + PAPER_W / 2, s.y + 2.5] as const);
  const thread = pins.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");

  return (
    <section
      ref={track} id="story" aria-labelledby="story-title" className="lp-desk"
      style={{ height: `${100 + stages.length * 22}dvh` }}
    >
      <div className="lp-desk-stage">
        <div className="lp-desk-words">
          <h2 id="story-title" className="lp-desk-title font-display">One delivery, four records, one thread</h2>
          <div className="lp-desk-say" aria-hidden="true">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={stage.title}
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
                transition={{ duration: 0.22, ease: [0.2, 0.7, 0.1, 1] }}
              >
                <p className="lp-desk-count font-mono">{`0${at + 1} / 0${stages.length}`}</p>
                <p className="font-display text-[clamp(26px,2.8vw,40px)] leading-[0.95]">{stage.title}</p>
                <p className="mt-2 max-w-[30rem] text-[15px] leading-[1.45] lg:text-[17px]">{stage.caption}</p>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* The desk. Decoration only: the list after it tells the same story to a screen reader. */}
        <div className="lp-desk-top" aria-hidden="true">
          {stages.map((s, i) => (
            <AnimatePresence key={s.title} initial={false}>
              {i <= at && (
                <motion.div
                  className="lp-desk-paper"
                  data-now={i === at ? "" : undefined}
                  style={{ left: `${SPOTS[i].x}%`, top: `${SPOTS[i].y}%`, width: `${PAPER_W}%`, zIndex: i + 1 }}
                  // A paper is dropped, not floated: it comes down a little turned and settles flat, without a bounce.
                  initial={{ opacity: 0, y: -50, rotate: SPOTS[i].r + 9, scale: 1.06 }}
                  animate={{ opacity: 1, y: 0, rotate: SPOTS[i].r, scale: 1 }}
                  exit={{ opacity: 0, y: -30 }}
                  transition={{ duration: 0.32, ease: [0.3, 0.7, 0.2, 1] }}
                >
                  <span className="lp-desk-pin" />
                  <span className="lp-desk-label font-mono">{s.word}</span>
                  <div className="lp-slip lp-desk-slip">{s.record}</div>
                </motion.div>
              )}
            </AnimatePresence>
          ))}
          {/* The thread, over the papers, from pin to pin. It reaches the next pin as that paper lands. */}
          <svg className="lp-desk-thread" viewBox="0 0 100 100" preserveAspectRatio="none">
            <motion.path
              d={thread} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"
              strokeLinecap="round" strokeLinejoin="round"
              initial={false} animate={{ pathLength: at / last }}
              transition={{ duration: 0.45, ease: [0.3, 0.7, 0.2, 1] }}
            />
          </svg>
        </div>

        <ol className="sr-only">
          {stages.map((s) => <li key={s.title}><strong>{s.title}.</strong> {s.caption}</li>)}
        </ol>
      </div>
    </section>
  );
}
