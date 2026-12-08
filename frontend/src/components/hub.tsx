import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";

/*
 * The hub layout. See DESIGN.md, sections 4 and 5.
 * A screen is one full page: the most important panel in the centre, four around it.
 * Put the centre panel first, then left-top, right-top, left-bottom, right-bottom.
 */

export type PanelTone = "default" | "priority" | "attention" | "refused" | "proven";

const TONE: Record<PanelTone, string> = {
  default: "",
  priority: "panel-priority",
  attention: "panel-attention",
  refused: "panel-refused",
  proven: "panel-proven",
};

export function Hub({
  motion = false, className, children,
}: {
  /** The centre opens and the side panels settle, once. Home screens only, never Buy. */
  motion?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return <div className={clsx("hub", motion && "hub-in", className)}>{children}</div>;
}

/** A small diagonal arrow. It marks every panel that can be pressed. */
function GoArrow({ end }: { end: boolean }) {
  return (
    <svg
      width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"
      className={clsx("panel-arrow", end && "panel-arrow-end")}
    >
      <path d="M4 14L14 4M6 4h8v8" />
    </svg>
  );
}

export function Panel({
  tone = "default", centre = false, end = false, href, className, children, ...rest
}: {
  tone?: PanelTone;
  /** The centre panel of a Hub. One per hub. */
  centre?: boolean;
  /** Right-align the content. Use on the two right-hand panels so the hub mirrors. */
  end?: boolean;
  href?: string;
  className?: string;
  children: ReactNode;
  role?: string;
  "aria-label"?: string;
}) {
  const cls = clsx("panel", TONE[tone], centre && "hub-c", end && "items-end text-right", className);
  if (href) {
    return (
      <Link href={href} className={cls} {...rest}>
        {children}
        {!centre && <GoArrow end={end} />}
      </Link>
    );
  }
  return <div className={cls} {...rest}>{children}</div>;
}

/** Small capital label in the number face. */
export function Label({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className={clsx("font-mono text-[12px] font-medium uppercase leading-snug tracking-[0.08em] text-muted-foreground", className)}>
      {children}
    </span>
  );
}

export type State = "proven" | "waiting" | "refused" | "neutral";

/** A state is a word, a shape and a line together. Never colour alone. */
export function StateGlyph({ state }: { state: State }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="shrink-0">
      {state === "proven" && <circle cx="5" cy="5" r="4" fill="currentColor" />}
      {state === "waiting" && <circle cx="5" cy="5" r="3.25" fill="none" stroke="currentColor" strokeWidth="1.5" />}
      {state === "refused" && <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.8" />}
      {state === "neutral" && <rect x="1" y="1" width="8" height="8" fill="currentColor" />}
    </svg>
  );
}

const STATE_TEXT: Record<State, string> = {
  proven: "text-proven",
  waiting: "text-waiting border-dashed",
  refused: "text-refused border-dashed",
  neutral: "text-muted-foreground",
};

export function StateTag({ state, children }: { state: State; children: ReactNode }) {
  return (
    <span
      className={clsx(
        "inline-flex h-[28px] items-center gap-2 whitespace-nowrap rounded-sm border border-current px-2.5",
        "font-mono text-[12px] font-medium uppercase tracking-[0.06em]",
        STATE_TEXT[state],
      )}
    >
      <StateGlyph state={state} />
      {children}
    </span>
  );
}
