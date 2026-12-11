import clsx from "clsx";
import type { ButtonHTMLAttributes, InputHTMLAttributes, MouseEvent, ReactNode, SelectHTMLAttributes } from "react";
import "./feedback.css";

/*
 * shadcn-style primitives on the app tokens. Controls are 48 px tall for thumbs and sunlight.
 * Every control has a visible hover, focus and pressed state.
 */

type Variant = "primary" | "secondary" | "outline" | "ghost" | "destructive";

const BUTTON: Record<Variant, string> = {
  primary: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
  outline: "bg-card text-foreground border border-input hover:bg-accent active:bg-muted",
  ghost: "text-foreground hover:bg-accent active:bg-muted",
  destructive: "bg-destructive text-destructive-foreground hover:opacity-90",
};

// A button that cannot be pressed: a dashed line in the colour of the words around it, no fill, and its label says why.
const BLOCKED = "cursor-not-allowed border border-dashed border-current bg-transparent px-4 py-1.5";

/** A press on a button that is switched off does nothing. This also stops it from sending its form. */
const ignore = (e: MouseEvent) => e.preventDefault();

/**
 * A button never uses the `disabled` attribute, because that takes it out of reach of a keyboard and a screen reader.
 * It is marked aria-disabled, keeps its place and its focus, and a press on it does nothing.
 *   - `why`: the button cannot be pressed now. Give the reason in words a clerk would say ("Enter all 6 digits").
 *     The reason takes the place of the label, and the button is drawn dashed (DESIGN.md, section 4).
 *   - `busy`: the press is being worked on. The button keeps its look. Pass the busy word as its label ("Sending").
 * An old `disabled` is treated as switched off with no reason given. Always prefer `why`.
 */
export function Button({
  variant = "outline", className, why, busy = false, disabled, onClick, children, ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  /** Why the button cannot be pressed now. Shown as its label. Leave it empty when the button can be pressed. */
  why?: string | null | false;
  /** True while the press is being worked on. */
  busy?: boolean;
}) {
  const blocked = !!why || !!disabled || props["aria-disabled"] === true || props["aria-disabled"] === "true";
  const off = blocked || busy;
  return (
    <button
      {...props}
      aria-disabled={off || undefined}
      aria-busy={busy || undefined}
      onClick={off ? ignore : onClick}
      className={clsx(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-md text-base font-medium",
        "transition-colors duration-150",
        blocked ? BLOCKED : ["px-5", BUTTON[variant], busy ? "cursor-wait" : "active:translate-y-px"],
        className,
      )}
    >
      {why || children}
    </button>
  );
}

const CONTROL =
  "min-h-12 w-full rounded-md border border-input bg-card px-3 text-base text-foreground " +
  "placeholder:text-muted-foreground hover:border-foreground " +
  "disabled:bg-muted aria-[invalid=true]:border-2 aria-[invalid=true]:border-dashed aria-[invalid=true]:border-destructive";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  // A PIN that is refused shakes its field once (feedback.css). Only a password field does this,
  // so no field on the Buy form ever moves.
  return <input {...props} className={clsx(CONTROL, props.type === "password" && "fb-refuse", className)} />;
}

/** A native select: it opens the phone's own picker, which is the fastest control on a small screen. */
export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={clsx(CONTROL, "pr-10", className)}>
      {children}
    </select>
  );
}

/**
 * Four choices or fewer are chips, not a dropdown. The chosen one is filled with ink.
 * `radio`: the chips are one setting with exactly one value, such as the look of the app. They are then
 * read out as a radio group: Tab reaches the chosen chip, and the arrow keys move the choice.
 */
export function Chips<T extends string>({
  label, value, options, onChange, radio = false,
}: { label: string; value: T; options: Record<T, string>; onChange: (v: T) => void; radio?: boolean }) {
  const keys = Object.keys(options) as T[];
  return (
    <div
      role={radio ? "radiogroup" : "group"} aria-label={label} className="flex flex-wrap gap-2"
      onKeyDown={radio ? (e) => {
        // A held key means something else to the browser: Alt and an arrow is Back. It is left alone.
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = keys[(keys.indexOf(value) + step + keys.length) % keys.length];
        onChange(next);
        e.currentTarget.querySelector<HTMLElement>(`[data-chip="${next}"]`)?.focus();
      } : undefined}
    >
      {(Object.entries(options) as [T, string][]).map(([k, v]) => (
        <button
          key={k} type="button" onClick={() => onChange(k)}
          {...(radio
            ? { role: "radio", "aria-checked": value === k, tabIndex: value === k ? 0 : -1, "data-chip": k }
            : { "aria-pressed": value === k })}
          className={clsx(
            "rounded-md border px-4 text-[15px]",
            // Drawn 44 px tall. A chip that is a setting also stays 44 px on the glass when the frame is
            // scaled down (.min-tap-chip in globals.css).
            radio ? "min-tap-chip" : "min-h-11",
            // The chosen chip is ink. The others keep a line dark enough to see in sunlight.
            value === k
              ? "border-foreground bg-foreground font-semibold text-background"
              : "border-input hover:border-foreground hover:bg-card",
          )}
        >
          {v}
        </button>
      ))}
    </div>
  );
}

/**
 * A row of filters, each with its count (DESIGN.md, "Lists"): the count says how many rows the filter keeps,
 * so a reader sees the shape of the list before pressing anything. The chosen filter is ink, as in Chips.
 */
export function CountChips<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: { key: T; label: string; count: number }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex w-full gap-1.5 overflow-x-auto [scrollbar-width:none]">
      {options.map((o) => (
        <button
          key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)}
          className={clsx(
            "inline-flex min-h-11 flex-none items-center gap-2 rounded-full border px-3.5 text-[14px]",
            value === o.key ? "border-foreground bg-foreground font-semibold text-background" : "border-input hover:border-foreground hover:bg-card",
          )}
        >
          {o.label} <span className="num font-mono text-[13px] opacity-75">{o.count}</span>
        </button>
      ))}
    </div>
  );
}

export function Field({
  label, hint, error, htmlFor, children,
}: { label: string; hint?: string; error?: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="font-medium">{label}</label>
      {children}
      {hint && !error && <p id={`${htmlFor}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
      {error && <p id={`${htmlFor}-error`} role="alert" className="text-sm font-medium text-destructive">{error}</p>}
    </div>
  );
}

type Tone = "good" | "caution" | "stop" | "neutral";
const BADGE: Record<Tone, string> = {
  good: "bg-success-subtle text-success-on-subtle",
  caution: "bg-warning-subtle text-warning-on-subtle",
  stop: "bg-danger-subtle text-danger-on-subtle",
  neutral: "bg-muted text-muted-foreground",
};

/** Status is always a word, never a color alone. */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={clsx("inline-flex items-center rounded-sm px-2.5 py-0.5 text-sm font-medium", BADGE[tone])}>{children}</span>;
}

/** Border, no shadow. Never put a Card inside a Card. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={clsx("rounded-lg border border-border bg-card p-4 text-card-foreground", className)}>{children}</section>;
}

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <h1 className="text-[32px] leading-10">{children}</h1>
      {action}
    </div>
  );
}

export function Notice({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <div role="status" className={clsx("rounded-md px-3 py-2", BADGE[tone])}>{children}</div>;
}

export function ErrorList({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <ul role="alert" className="panel panel-refused !flex-none gap-1 !p-3 font-medium">
      {errors.map((e) => <li key={e}>{e}</li>)}
    </ul>
  );
}

export const RISK_BADGE: Record<string, { tone: Tone; label: string }> = {
  low_risk: { tone: "good", label: "Low risk" },
  needs_review: { tone: "caution", label: "Needs review" },
  high_risk: { tone: "stop", label: "High risk" },
  not_screened: { tone: "neutral", label: "Not screened yet" },
};

export const STREAM_BADGE: Record<string, { tone: Tone; label: string }> = {
  eudr_segregated: { tone: "good", label: "EU segregated" },
  conventional: { tone: "neutral", label: "Conventional" },
};
