"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useRef, useState, type ReactNode } from "react";

export interface Stage {
  /** One short word, set huge behind the record. */
  word: string;
  title: string;
  caption: string;
  record: ReactNode;
  /** The ground of the stage while this record shows. */
  tone: "cream" | "sand" | "green" | "ink";
  /** Where this record is made, seen through a circle behind the slip. Wide windows only. */
  photo: { src: string; width: number; height: number };
}

/**
 * The record flip. The screen stays still while the page scrolls past: the record in the middle swaps,
 * the giant word behind it changes, and the ground changes colour. One delivery, four records.
 *
 * Cost: one scroll listener that Motion runs off the main layout, one state change per stage (four in all),
 * and only transform and opacity animate. Nothing here measures or lays out the page while it scrolls.
 *
 * Length: the section is 1.75 windows for four records (it was 3.55), so the screen is held for 0.75 of a window.
 * The first record is read while the screen arrives and the last while it leaves, so those two get half the
 * held scroll of the two in the middle: the records change at 1/6, 1/2 and 5/6 of the way, and each middle
 * record stays for a quarter of a window of scrolling.
 */
export function Flip({ stages }: { stages: Stage[] }) {
  const track = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  const [at, setAt] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const next = Math.min(stages.length - 1, Math.max(0, Math.round(v * (stages.length - 1))));
    setAt((was) => (was === next ? was : next));
  });
  const stage = stages[at];

  return (
    <section
      ref={track} id="story" aria-labelledby="story-title" className="lp-flip"
      style={{ height: `${100 + stages.length * 18.75}dvh` }}
    >
      <div className="lp-flip-stage" data-tone={stage.tone}>
        <div className="lp-flip-top">
          {/* The heading of the screen, in the stencil face like every other heading, kept small: the giant word is the picture. */}
          <h2 id="story-title">One delivery, four records</h2>
          {/* A short stem with one cherry for each record. A cherry ripens when its record has been reached.
              This is the only mark of how far along the page is. Nothing on the page is counted in numbers. */}
          <p className="lp-flip-stem" aria-hidden="true">
            {stages.map((st, i) => <i key={st.title} data-ripe={i <= at ? "" : undefined} />)}
          </p>
        </div>

        {/* The word stands behind the record. The record is a solid slip, so no letter shows through it. */}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.p
            key={stage.word} aria-hidden="true" className="lp-flip-word font-display"
            initial={{ opacity: 0, y: "18%" }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: "-18%" }}
            transition={{ duration: 0.28, ease: [0.2, 0.7, 0.1, 1] }}
          >
            {stage.word}
          </motion.p>
        </AnimatePresence>

        {/* Where the record is made: the hills, the sacks at the buying post, the machines, the ship.
            A circle cut off by the window's edge, behind the slip. It changes with the record. */}
        <AnimatePresence initial={false}>
          <motion.div
            key={stage.photo.src} aria-hidden="true" className="lp-flip-photo"
            initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.2, 0.7, 0.1, 1] }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
            <img src={stage.photo.src} alt="" width={stage.photo.width} height={stage.photo.height} decoding="async" />
          </motion.div>
        </AnimatePresence>

        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={stage.title} aria-hidden="true" className="lp-slip lp-flip-record"
            initial={{ opacity: 0, scale: 0.86, rotate: 5, y: 40 }} animate={{ opacity: 1, scale: 1, rotate: -2, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, rotate: -8, y: -40 }}
            transition={{ type: "spring", stiffness: 240, damping: 24 }}
          >
            {stage.record}
          </motion.div>
        </AnimatePresence>

        <div className="lp-flip-foot" aria-hidden="true">
          <p className="font-display text-[26px] leading-none lg:text-[34px]">{stage.title}</p>
          <p className="max-w-[34rem] text-[15px] leading-[1.45] lg:text-[17px]">{stage.caption}</p>
        </div>

        {/* Everything above changes as the page moves, so it is hidden from a screen reader. This is the same story, whole. */}
        <ol className="sr-only">
          {stages.map((s) => <li key={s.title}><strong>{s.title}.</strong> {s.caption}</li>)}
        </ol>
      </div>
    </section>
  );
}
