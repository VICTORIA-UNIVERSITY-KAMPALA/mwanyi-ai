"use client";

import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { PHOTOS } from "@/lib/photos.gen";
import { Word } from "./motion";

interface Shot {
  src: string;
  /** Every width of a photo made by scripts/photos/export.mjs. The four older files have one width each. */
  srcSet?: string;
  width: number;
  height: number;
  /** One plain line about what the photo shows. Only what is true of the photo. */
  caption: string;
}

// From the garden to the drying bed, in the order the season runs. No faces: the plants and the ground.
// The garden is by Kateregga1 on Wikimedia Commons (CC BY-SA 4.0, cropped to a square): coffee growing under
// bananas in Uganda, as its source page says. The other four are free under the Unsplash licence: Kia Sheikhy
// (Ibanda) and starkie_pics. Each line says only what its photo shows. Full credits are on /credits.
const SHOTS: Shot[] = [
  { src: PHOTOS.garden.src, srcSet: PHOTOS.garden.srcSet, width: PHOTOS.garden.width, height: PHOTOS.garden.height, caption: "Coffee under banana plants in a Ugandan garden. Its edge is walked once, and kept." },
  { src: "/images/coffee-tree.webp", width: 1100, height: 733, caption: "Coffee trees in Ibanda, Uganda." },
  { src: "/images/cherry-hanging.webp", width: 1100, height: 1650, caption: "Cherry still green on the branch." },
  { src: "/images/cherry-cluster.webp", width: 1100, height: 698, caption: "A green cluster. Cherry is picked red and weighed the same day." },
  { src: "/images/drying-beds.webp", width: 1100, height: 663, caption: "Cherry drying in the Ugandan sun before it goes to the mill." },
];

// The angle between two photos on the ring: a full turn shared by the five.
const STEP = 360 / SHOTS.length;

/**
 * The harvest ring. Restyled on 10 Dec 2026: the owner liked the wheel but asked for a different style of it.
 *
 * The screen holds still while the page scrolls past. The photo of the moment fills a large circle in the middle,
 * the other four sit in small circles on a ring around it, and the ring turns one fifth for each photo, so the
 * next one is always arriving at the top, where a cherry marks the turn. The line about the photo stands beside
 * the ring. Phones get the same ring, under the heading: the arc of the old wheel needed a wide window, the ring
 * fits any.
 *
 * Cost: one scroll listener; the ring moves by transform only, from one shared motion value. The large photo
 * and its line change state five times in all.
 */
export function Harvest() {
  const track = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  // Where the ring stands: 0 is the first photo at the top, SHOTS.length - 1 the last.
  const turn = useTransform(scrollYProgress, [0.04, 0.96], [0, SHOTS.length - 1], { clamp: true });
  const [at, setAt] = useState(0);
  useMotionValueEvent(turn, "change", (v) => {
    const next = Math.round(v);
    setAt((was) => (was === next ? was : next));
  });
  // A visitor who asks for less motion does not see the ring turn: it steps from photo to photo.
  const still = useReducedMotion();
  const stepped = useTransform(turn, (v) => Math.round(v));
  const shown = still ? stepped : turn;
  const shot = SHOTS[at];

  return (
    <section
      ref={track} id="harvest" aria-labelledby="harvest-title" className="lp-wheel"
      style={{ "--wheel-steps": SHOTS.length } as CSSProperties}
    >
      <div className="lp-wheel-stage">
        <div className="lp-wheel-text">
          <h2 id="harvest-title" className="lp-wheel-title font-display"><Word>From the garden</Word></h2>
          <div className="lp-wheel-say" aria-hidden="true">
            {/* The line arrives whole, with a short rise, never letter by letter. */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={at} className="lp-wheel-caption"
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                transition={{ duration: 0.2, ease: [0.2, 0.7, 0.1, 1] }}
              >
                {shot.caption}
              </motion.p>
            </AnimatePresence>
          </div>
          <p className="lp-wheel-credit">
            Photos: Kateregga1, CC BY-SA 4.0, Wikimedia Commons, cropped. Kia Sheikhy and starkie_pics, Unsplash.{" "}
            <Link href="/credits" className="underline underline-offset-2">All photo credits</Link>
          </p>
        </div>

        {/* The ring. Decoration only: the list below says the same to everyone. */}
        <div className="lp-wheel-ring" aria-hidden="true">
          <span className="lp-wheel-rim" />
          <span className="lp-wheel-mark" />
          <AnimatePresence initial={false}>
            <motion.span
              key={shot.src} className="lp-wheel-hub"
              initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.36, ease: [0.2, 0.7, 0.1, 1] }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
              <img src={shot.src} srcSet={shot.srcSet} sizes="(min-width: 960px) 28vw, 56vw" alt="" width={shot.width} height={shot.height} decoding="async" />
            </motion.span>
          </AnimatePresence>
          {SHOTS.map((s, i) => <Spoke key={s.src} shot={s} i={i} turn={shown} />)}
        </div>

        {/* What a screen reader gets: the five photos' lines, in order. */}
        <ol className="sr-only">
          {SHOTS.map((s) => <li key={s.src}>{s.caption}</li>)}
        </ol>
      </div>
    </section>
  );
}

/** One small circle on the ring. It goes round with the ring and stays upright; the one at the top is the next. */
function Spoke({ shot, i, turn }: { shot: Shot; i: number; turn: MotionValue<number> }) {
  const angle = useTransform(turn, (v) => (i - v) * STEP);
  const upright = useTransform(angle, (a) => -a);
  // The photo of the moment is in the middle, so its own small circle fades out at the top and comes back after.
  const opacity = useTransform(turn, (v) => Math.min(1, 0.25 + Math.abs(i - v) * 0.9));
  return (
    <motion.span className="lp-wheel-spoke" style={{ rotate: angle }}>
      <motion.span className="lp-wheel-dot" style={{ rotate: upright, opacity }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
        <img src={shot.src} srcSet={shot.srcSet} sizes="(min-width: 960px) 9vw, 17vw" alt="" width={shot.width} height={shot.height} loading="lazy" decoding="async" />
      </motion.span>
    </motion.span>
  );
}
