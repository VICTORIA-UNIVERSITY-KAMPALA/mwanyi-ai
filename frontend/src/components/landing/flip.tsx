"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export interface Stage {
  /** One short word for the record. */
  word: string;
  title: string;
  caption: string;
  record: ReactNode;
}

/**
 * Each record holds the one before it. Redone on 10 Dec 2026, the fourth try that day: a record flip with photo
 * circles, a sideways road of photo stops and a desk tied with a red thread were all turned down.
 *
 * The page opens close on the plot. As it scrolls, the view pulls back: the plot turns out to sit inside the
 * receipt, the receipt inside the lot, the lot inside the sealed pack. It is the chain of custody as the EUDR
 * means it: nothing in the pack that cannot be opened back down to a plot.
 *
 * How: the four cards are nested in the page, each one shrunk into a marked place in the next. One transform
 * on the whole set moves the view from one card to the next, so the cards never change size themselves.
 * The camera eases between records; it does not follow the scroll pixel by pixel, so each record is read still.
 */

// Every card is the same size; a card sits inside its holder at K of that size, in the holder's lower right.
const W = 560;
const H = 400;
const K = 0.38;
const SLOT = { x: W - 20 - W * K, y: H - 20 - H * K };

export function Flip({ stages }: { stages: Stage[] }) {
  const track = useRef<HTMLElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  const last = stages.length - 1;
  const [at, setAt] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const next = Math.min(last, Math.max(0, Math.round(v * last)));
    setAt((was) => (was === next ? was : next));
  });

  // The cards are drawn at one size; the room they stand in shrinks them to fit a small window. Measured once
  // and again when the window changes size, never while scrolling.
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const el = room.current;
    if (!el) return;
    const measure = () => setFit(Math.min(1.35, el.clientWidth / (W + 16), el.clientHeight / (H + 16)));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // The outermost card is the last record. depth 0 = the pack, depth `last` = the plot.
  const depth = last - at;
  let ox = 0;
  let oy = 0;
  for (let d = 1; d <= depth; d++) {
    ox += K ** (d - 1) * SLOT.x;
    oy += K ** (d - 1) * SLOT.y;
  }
  const scale = K ** -depth;
  const stage = stages[at];

  // Build the cards from the inside out: the plot first, then each record holding the one before it.
  let inner: ReactNode = null;
  stages.forEach((s, i) => {
    const holds = inner;
    inner = (
      <div className="lp-nest-card" data-now={i === at ? "" : undefined} style={{ width: W, height: H }}>
        <p className="lp-nest-head font-mono">
          <span>{`0${i + 1}`}</span>
          <span>{s.word}</span>
        </p>
        <div className="lp-nest-record" data-alone={holds ? undefined : ""}>{s.record}</div>
        {holds && (
          <>
            <p className="lp-nest-holds font-mono" style={{ left: SLOT.x, top: SLOT.y - 22 }}>
              Holds the {stages[i - 1].word.toLowerCase()}
            </p>
            <div className="lp-nest-slot" style={{ left: SLOT.x, top: SLOT.y, width: W, height: H, scale: K }}>{holds}</div>
          </>
        )}
      </div>
    );
  });

  return (
    <section
      ref={track} id="story" aria-labelledby="story-title" className="lp-nest"
      style={{ height: `${100 + stages.length * 22}dvh` }}
    >
      <div className="lp-nest-stage">
        <h2 id="story-title" className="lp-nest-title font-display">Each record holds the one before it</h2>

        <div ref={room} className="lp-nest-room" aria-hidden="true">
          {/* scale does not change the box, so the box is sized by hand to the shrunk frame */}
          <div style={{ width: W * fit, height: H * fit }}>
          <div className="lp-nest-frame" style={{ width: W, height: H, scale: fit }}>
            <motion.div
              className="lp-nest-scene"
              initial={false}
              animate={{ x: -ox * scale, y: -oy * scale, scale }}
              transition={{ duration: 0.7, ease: [0.6, 0, 0.2, 1] }}
            >
              {inner}
            </motion.div>
          </div>
          </div>
        </div>

        <div className="lp-nest-say" aria-hidden="true">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={stage.title}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={{ duration: 0.22, delay: 0.2, ease: [0.2, 0.7, 0.1, 1] }}
            >
              <p className="font-display text-[clamp(24px,2.4vw,34px)] leading-[0.95]">{stage.title}</p>
              <p className="mt-2 max-w-[36rem] text-[15px] leading-[1.45] lg:text-[17px]">{stage.caption}</p>
            </motion.div>
          </AnimatePresence>
        </div>

        <ol className="sr-only">
          {stages.map((s) => <li key={s.title}><strong>{s.title}.</strong> {s.caption}</li>)}
        </ol>
      </div>
    </section>
  );
}
