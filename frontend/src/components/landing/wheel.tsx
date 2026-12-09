"use client";

import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useRef, useState, type CSSProperties } from "react";
import { Word } from "./motion";

interface Shot {
  src: string;
  width: number;
  height: number;
  /** One plain line about what the photo shows. Only what is true of the photo. */
  caption: string;
}

// From the garden to the drying bed, in the order the season runs. No faces: the plants and the ground.
// The four Uganda photos are free under the Unsplash licence: Kia Sheikhy (Ibanda) and starkie_pics.
const SHOTS: Shot[] = [
  { src: "/images/farm-hillside.webp", width: 960, height: 1705, caption: "A coffee garden on a hillside. Its edge is walked once, and kept." },
  { src: "/images/coffee-tree.webp", width: 1100, height: 733, caption: "Coffee trees in Ibanda, western Uganda." },
  { src: "/images/cherry-hanging.webp", width: 1100, height: 1650, caption: "Cherry still green on the branch, weeks before the harvest." },
  { src: "/images/cherry-cluster.webp", width: 1100, height: 698, caption: "A cluster ripening. It is picked red and weighed the same day." },
  { src: "/images/drying-beds.webp", width: 1100, height: 663, caption: "Cherry drying in the Ugandan sun before it goes to the mill." },
];

// The angle between two photos on the wheel. Small, so the wheel reads as a long branch, not a dial.
const STEP = 25;

/**
 * The harvest wheel. On a wide window the screen holds still while the page scrolls past, and the photos
 * turn along a great arc, each hanging from it by a cherry. The one at the top stands straight and full size,
 * and its line stands under the wheel. On a phone the arc flattens into a row the thumb swipes.
 *
 * Cost: one scroll listener; each photo moves by transform and opacity only, from one shared motion value,
 * so nothing re-renders while the page scrolls. The caption changes state five times in all.
 *
 * Length: on a wide window the section is 1.75 windows for five photos (it was 3.8). See .lp-wheel in landing.css.
 */
export function Harvest() {
  const track = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  // Where the wheel stands: 0 is the first photo at the top, SHOTS.length - 1 the last.
  const turn = useTransform(scrollYProgress, [0.04, 0.96], [0, SHOTS.length - 1], { clamp: true });
  const [at, setAt] = useState(0);
  useMotionValueEvent(turn, "change", (v) => {
    const next = Math.round(v);
    setAt((was) => (was === next ? was : next));
  });
  // A visitor who asks for less motion does not see the wheel turn: it stands still on one photo and changes
  // to the next at the same points on the page, the way the record flip changes.
  const still = useReducedMotion();
  const stepped = useTransform(turn, (v) => Math.round(v));
  const shown = still ? stepped : turn;

  return (
    <section
      ref={track} id="harvest" aria-labelledby="harvest-title" className="lp-wheel"
      style={{ "--wheel-steps": SHOTS.length } as CSSProperties}
    >
      <div className="lp-wheel-stage">
        <h2 id="harvest-title" className="lp-head"><Word>From the garden</Word></h2>

        {/* Wide windows: the arc. Decoration only: the row below says the same to everyone. */}
        <div className="lp-wheel-arc" aria-hidden="true">
          <span className="lp-wheel-rim" />
          {SHOTS.map((s, i) => <Spoke key={s.src} shot={s} i={i} turn={shown} />)}
        </div>

        <div className="lp-wheel-say" aria-hidden="true">
          {/* The line arrives whole, with a short rise. It is never written out letter by letter: a visitor
              who stops between two photos must not be left reading half a sentence. */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={at} className="lp-wheel-caption"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={{ duration: 0.2, ease: [0.2, 0.7, 0.1, 1] }}
            >
              {SHOTS[at].caption}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* Phones: the same photos in a row on a twig, swiped sideways. This is also what a screen reader gets. */}
        <ol className="lp-wheel-row">
          {SHOTS.map((s) => (
            <li key={s.src} className="lp-wheel-item">
              <span aria-hidden="true" className="lp-wheel-cherry" />
              {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
              <img src={s.src} alt="" width={s.width} height={s.height} loading="lazy" decoding="async" />
              <p>{s.caption}</p>
            </li>
          ))}
        </ol>
        <p className="lp-wheel-credit">Photos of Ibanda and the drying beds: Kia Sheikhy and starkie_pics, on Unsplash.</p>
      </div>
    </section>
  );
}

/** One photo on the wheel: a spoke from the hub below the screen, a cherry on the rim, the photo hanging from it. */
function Spoke({ shot, i, turn }: { shot: Shot; i: number; turn: MotionValue<number> }) {
  const rotate = useTransform(turn, (v) => (i - v) * STEP);
  const scale = useTransform(turn, (v) => 1 - Math.min(Math.abs(i - v), 2.5) * 0.17);
  const opacity = useTransform(turn, (v) => 1 - Math.max(0, Math.abs(i - v) - 1.4) * 0.9);
  return (
    <motion.span className="lp-wheel-spoke" style={{ rotate, opacity }}>
      <span className="lp-wheel-cherry" />
      <motion.span className="lp-wheel-photo" style={{ scale }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
        <img src={shot.src} alt="" width={shot.width} height={shot.height} loading="lazy" decoding="async" />
      </motion.span>
    </motion.span>
  );
}
