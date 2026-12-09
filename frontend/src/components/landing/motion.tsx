"use client";

import { MotionConfig, motion } from "motion/react";
import type { CSSProperties, ReactNode } from "react";

// The project's one easing curve (--ease in tokens.css), written out because Motion needs numbers.
const EASE = [0.2, 0.7, 0.1, 1] as const;
const FROM = { opacity: 0, y: 14 };
const TO = { opacity: 1, y: 0 };

// "lp-move" marks what rises. landing.css holds it still for a visitor who asks for less motion,
// from the first paint, before Motion has read the setting.
const join = (className?: string) => (className ? `lp-move ${className}` : "lp-move");

/**
 * Wraps the public page so every motion in it follows the visitor's "reduce motion" setting:
 * with that setting on, Motion leaves out the rise and nothing changes place.
 */
export function LandingMotion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Something on the first screen arriving: it rises into place once, 280 ms, one after another by `i`. */
export function Arrive({ i = 0, className, children }: { i?: number; className?: string; children: ReactNode }) {
  return (
    <motion.div className={join(className)} initial={FROM} animate={TO} transition={{ duration: 0.28, ease: EASE, delay: i * 0.07 }}>
      {children}
    </motion.div>
  );
}

/** The same arrival for something further down: it happens once, when the part is scrolled to. */
export function InView({ i = 0, className, style, children, ...aria }: {
  i?: number; className?: string; style?: CSSProperties; children?: ReactNode; "aria-hidden"?: boolean | "true";
}) {
  return (
    <motion.div
      {...aria} style={style}
      className={join(className)} initial={FROM} whileInView={TO} viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.28, ease: EASE, delay: i * 0.06 }}
    >
      {children}
    </motion.div>
  );
}

/**
 * An arrival for words that must never be missing: the thing only moves up into place, and it is never see-through.
 * It starts as soon as any of it shows. If the browser never reports it in view, or the page is captured the
 * moment it lands, everything is still there to read, a few pixels low.
 */
export function Land({ i = 0, className, children }: { i?: number; className?: string; children: ReactNode }) {
  return (
    <motion.div
      className={join(className)} initial={{ y: 16 }} whileInView={{ y: 0 }} viewport={{ once: true, amount: "some" }}
      transition={{ duration: 0.28, ease: EASE, delay: i * 0.05 }}
    >
      {children}
    </motion.div>
  );
}

/**
 * The giant word of a scene. It rises out of the ground it stands on, once, when the scene is reached.
 * It starts partly hidden by its own clipping box, so it counts as "in view" as soon as any of it shows.
 * Only transform and opacity change, so the browser moves it without laying the page out again.
 */
export function Word({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className="block overflow-clip pt-[0.08em]">
      <motion.span
        className={join(className ? `block ${className}` : "block")}
        initial={{ y: "45%", opacity: 0 }} whileInView={{ y: 0, opacity: 1 }} viewport={{ once: true, amount: "some" }}
        transition={{ duration: 0.5, ease: EASE }}
      >
        {children}
      </motion.span>
    </span>
  );
}

/** A record or a drawing settling into its place with a small spring, once, when the scene is reached. */
export function Settle({ i = 0, className, children }: { i?: number; className?: string; children: ReactNode }) {
  return (
    <motion.div
      className={join(className)} initial={{ opacity: 0, scale: 0.94, y: 18 }} whileInView={{ opacity: 1, scale: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }} transition={{ type: "spring", stiffness: 260, damping: 24, delay: 0.08 + i * 0.07 }}
    >
      {children}
    </motion.div>
  );
}
