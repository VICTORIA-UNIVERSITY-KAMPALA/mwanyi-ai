import clsx from "clsx";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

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

export function Button({
  variant = "outline", className, ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={clsx(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-5 text-base font-medium",
        "transition-colors duration-150 active:translate-y-px",
        "disabled:pointer-events-none disabled:opacity-50",
        BUTTON[variant], className,
      )}
    />
  );
}

const CONTROL =
  "min-h-12 w-full rounded-md border border-input bg-card px-3 text-base text-foreground " +
  "placeholder:text-muted-foreground hover:border-foreground " +
  "disabled:bg-muted aria-[invalid=true]:border-2 aria-[invalid=true]:border-dashed aria-[invalid=true]:border-destructive";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={clsx(CONTROL, className)} />;
}

/** A native select: it opens the phone's own picker, which is the fastest control on a small screen. */
export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={clsx(CONTROL, "pr-8", className)}>
      {children}
    </select>
  );
}

/** Four choices or fewer are chips, not a dropdown. The chosen one is filled with ink. */
export function Chips<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {(Object.entries(options) as [T, string][]).map(([k, v]) => (
        <button
          key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={clsx(
            "min-h-11 rounded-md border px-4 text-[15px]",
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
