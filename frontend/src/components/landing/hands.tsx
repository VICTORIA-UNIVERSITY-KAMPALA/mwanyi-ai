"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useRef, useState, type ReactNode } from "react";
import { Word } from "./motion";

/*
 * Four hands, one record. Redone on 10 Dec 2026, twice: four text columns under a twig, then four photo strips,
 * were both "basic" to the owner, and the strips repeated photos used elsewhere on the page.
 *
 * Now the record itself is the picture: one tag, the kind tied to a sack, hangs from the twig. The screen holds
 * still while the page scrolls, and each pair of hands leaves its mark on the tag in turn: the garden a round
 * stamp around the plot, the buying post a weight stamp, the office a red wax seal, Europe an oval "opened".
 * The marks stay, so by the end the tag carries all four: one record, four hands. No photo, so nothing repeats.
 *
 * The record is an example, and the tag says so. Phones get the same screen, the tag above the words; it holds
 * one screen, so the section is no longer than a window plus the scroll that turns the stamps.
 */

interface Hand {
  where: string;
  who: string;
  what: string;
  mark: ReactNode;
}

const HANDS: Hand[] = [
  {
    where: "In the garden", who: "Field agent",
    what: "Registers the farmer, records the farmer's consent, and walks the plot boundary. All of it works with no network.",
    mark: <RoundStamp ring="PLOT WALKED · CONSENT GIVEN · " middle={<Hexagon />} tone="proven" />,
  },
  {
    where: "At the buying post", who: "Buying clerk",
    what: "Weighs and grades each delivery and gives a receipt. An AI defect estimate can help, but the clerk's grade stays the record.",
    mark: (
      <span className="lp-stamp lp-stamp-box" data-tone="waiting">
        <span className="lp-stamp-small">Weighed</span>
        <span className="lp-stamp-big num">42.5 kg</span>
        <span className="lp-stamp-small">Kiboko · FAQ</span>
      </span>
    ),
  },
  {
    where: "At the office", who: "Exporter or cooperative",
    what: "Reviews the plots screening flagged, groups receipts into lots, keeps the EU stream apart, and seals the evidence pack.",
    mark: <Seal />,
  },
  {
    where: "In Europe", who: "Importer",
    what: "Opens the pack from a link the exporter sends. No account is needed, the link expires, and the exporter can withdraw it.",
    mark: (
      <span className="lp-stamp lp-stamp-oval" data-tone="ink">
        <span className="lp-stamp-small">Opened in the EU</span>
        <span className="lp-stamp-big">No account</span>
      </span>
    ),
  },
];

export function Hands() {
  const track = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  const [at, setAt] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const next = Math.min(HANDS.length - 1, Math.max(0, Math.floor(v * HANDS.length)));
    setAt((was) => (was === next ? was : next));
  });
  const hand = HANDS[at];

  return (
    <section ref={track} id="hands" aria-labelledby="hands-title" className="lp-tag-track" style={{ height: `${100 + HANDS.length * 15}dvh` }}>
      <div className="lp-tag-stage">
        <div className="lp-tag-words">
          <h2 id="hands-title" className="lp-tag-title font-display"><Word>Four hands, one record</Word></h2>
          {/* The four hands, in order. The one leaving its mark now is ripe; the ones before it have signed. */}
          <ol className="lp-tag-hands">
            {HANDS.map((h, i) => (
              <li key={h.where} data-now={i === at ? "" : undefined} data-done={i < at ? "" : undefined}>
                <span aria-hidden="true" className="lp-tag-cherry" />
                <span className="lp-tag-where font-display">{h.where}</span>
                <span className="lp-tag-who">{h.who}</span>
                {/* every sentence is in the page for a screen reader; only the one of the moment shows */}
                <span className="lp-tag-what">{h.what}</span>
              </li>
            ))}
          </ol>
          <div className="lp-tag-say" aria-hidden="true">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={at}
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
                transition={{ duration: 0.2, ease: [0.2, 0.7, 0.1, 1] }}
              >
                {hand.what}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        {/* The tag. Decoration only: the list beside it says everything. */}
        <div className="lp-tag-hang" aria-hidden="true">
          <span className="lp-tag-string" />
          <div className="lp-tag">
            <span className="lp-tag-hole" />
            <div className="lp-tag-head">
              <span className="font-display text-[clamp(22px,2.4vw,34px)] leading-none">MBL-T0QA</span>
              <span className="lp-stamp-small">Robusta · 0.341127 S, 31.736142 E</span>
            </div>
            <div className="lp-tag-marks">
              {HANDS.map((h, i) => (
                <span key={h.where} className="lp-tag-slot" data-i={i}>
                  <AnimatePresence initial={false}>
                    {i <= at && (
                      <motion.span
                        className="lp-tag-mark"
                        // A stamp comes down hard, once: big and tilted, then flat on the tag. It does not bounce.
                        initial={{ opacity: 0, scale: 1.5, rotate: -14 }}
                        animate={{ opacity: 1, scale: 1, rotate: [-8, 6, -4, 5][i] }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.22, ease: [0.5, 0, 0.75, 0] }}
                      >
                        {h.mark}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
              ))}
            </div>
            <span className="lp-stamp-small lp-tag-foot">An example record</span>
          </div>
        </div>
      </div>
    </section>
  );
}

/** A round rubber stamp: words running round the rim, a mark in the middle. */
function RoundStamp({ ring, middle, tone }: { ring: string; middle: ReactNode; tone: string }) {
  return (
    <span className="lp-stamp lp-stamp-round" data-tone={tone}>
      <svg viewBox="0 0 100 100" className="lp-stamp-ring">
        <defs><path id="lp-ring-path" d="M50 50 m-38 0 a38 38 0 1 1 76 0 a38 38 0 1 1 -76 0" /></defs>
        <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <circle cx="50" cy="50" r="29" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <text fontSize="9.5" letterSpacing="1.2" fill="currentColor" fontFamily="var(--font-mono)">
          <textPath href="#lp-ring-path">{ring}{ring}</textPath>
        </text>
      </svg>
      <span className="lp-stamp-middle">{middle}</span>
    </span>
  );
}

function Hexagon() {
  return (
    <svg viewBox="0 0 40 40" width="100%" height="100%">
      <path d="M20 4l14 8v16l-14 8-14-8V12z" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The office's mark: a wax seal. The pack is sealed here, so its mark is the one that cannot be a rubber stamp.
 * Cherry red, a scalloped edge where the wax ran, the lot code pressed into it.
 */
function Seal() {
  return (
    <span className="lp-seal">
      <svg viewBox="0 0 100 100" className="lp-seal-wax">
        <path
          fill="currentColor"
          d="M50 3c6 0 8 5 13 6s10-3 14 1 1 9 4 13 9 4 10 10-4 8-4 13 5 8 3 14-8 5-11 9-2 10-7 12-9-2-14 0-7 6-13 6-8-5-13-6-10 3-14-1-1-9-4-13-9-4-10-10 4-8 4-13-5-8-3-14 8-5 11-9 2-10 7-12 9 2 14 0 7-6 13-6z"
        />
        <circle cx="50" cy="50" r="31" fill="none" stroke="#f6ecd9" strokeOpacity="0.55" strokeWidth="1.5" />
      </svg>
      <span className="lp-seal-words">
        <span className="lp-stamp-small">Sealed</span>
        <span className="lp-seal-code num">MBL-X-0002</span>
        <span className="lp-stamp-small">EU stream</span>
      </span>
    </span>
  );
}
