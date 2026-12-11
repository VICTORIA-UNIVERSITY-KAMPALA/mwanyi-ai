import clsx from "clsx";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Label } from "./hub";

const big = "text-[30px] leading-[1.05] sm:text-[38px]";

/**
 * A side panel that can be pressed. The title stays a real h2 and the button inside it is
 * stretched over the whole panel, because a heading cannot sit inside a button.
 * The arrow is the same drawing the hub gives to a link panel.
 * Shared by the screens that swing one section into the centre: Admin and Settings.
 */
export function Side({
  label, titleClass = big, note, end = false, priority = false, dim = false, current = false, busy = false, holder, children, ...button
}: {
  label: string;
  titleClass?: string;
  note?: ReactNode;
  end?: boolean;
  priority?: boolean;
  /** A question is open in the centre, so this panel steps back and cannot be pressed. */
  dim?: boolean;
  /** This panel's section is the one in the centre now. */
  current?: boolean;
  /** The press is being worked on. The panel keeps its look and its focus, and a second press does nothing. */
  busy?: boolean;
  /** The whole panel, for the shake when its press is refused. */
  holder?: Ref<HTMLDivElement>;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <div
      ref={holder}
      className={clsx(
        "panel",
        priority && "panel-priority",
        !dim && !busy && (priority ? "hover:bg-primary-hover" : "hover:bg-accent"),
        busy && "cursor-wait",
        end && "items-end text-right",
        dim && "opacity-30",
        // The focus line is drawn inside the panel edge, so the rounded corner cannot hide it.
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-8 has-[:focus-visible]:outline-ring",
      )}
    >
      <Label>{label}</Label>
      <h2 className={titleClass}>
        <button
          type="button" {...button} disabled={dim} aria-current={current ? "true" : undefined}
          aria-disabled={busy || undefined} aria-busy={busy || undefined}
          className={clsx(
            "after:absolute after:inset-0 focus-visible:outline-none",
            end ? "text-right" : "text-left",
            // An ink line, not verdigris: which section is open is not evidence (DESIGN.md, section 2).
            current && "underline decoration-current decoration-2 underline-offset-8",
          )}
        >
          {children}
        </button>
      </h2>
      {note}
      <svg
        width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"
        className={clsx("panel-arrow pointer-events-none", end && "panel-arrow-end")}
      >
        <path d="M4 14L14 4M6 4h8v8" />
      </svg>
    </div>
  );
}
