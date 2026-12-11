"use client";

import clsx from "clsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { SYNC_ERROR } from "@/lib/sync";
import type { SyncError } from "@/lib/sync-state";
import { Button } from "./ui";

/*
 * What a screen shows when it has nothing true to show. See DESIGN.md, section 4, and the audit of 9 December, U2.
 * Three states are kept apart, because they mean three different things to a clerk:
 *   - The server said no. That is a refusal: cherry red, drawn by each screen, with what, why and the next step.
 *   - The server was never reached. That is a lost connection: neutral, drawn here, never red and never a headline.
 *   - The answer is still on its way. Grey blocks hold its place, drawn here, so nothing jumps and nothing false is shown.
 */

/** True when the server was never reached. api() throws status 0 for that. A server that answered always has a status. */
export function isOffline(e: unknown): boolean {
  return e instanceof ApiError && e.status === 0;
}

/**
 * When this phone last finished a sync, or null when it never has. Until it has, an empty table means
 * "not brought down yet", so its count must not be shown as a true zero.
 * The key is written at the end of a sync run in lib/sync.ts.
 */
export async function lastSyncAt(): Promise<number | null> {
  const row = await db().meta.get("lastSyncAt");
  return typeof row?.value === "number" ? row.value : null;
}

/**
 * The last sync that did not finish, or null when the last one did. The time and a plain reason.
 * Written in the catch of a sync run in lib/sync.ts, and taken away by the next run that finishes.
 */
export async function lastSyncError(): Promise<SyncError | null> {
  const v = (await db().meta.get(SYNC_ERROR))?.value as Partial<SyncError> | undefined;
  return v && typeof v.at === "number" && typeof v.reason === "string" ? { at: v.at, reason: v.reason } : null;
}

const CLOCK = new Intl.DateTimeFormat("en-UG", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/**
 * A lost connection. It is a state of its own: a word, a broken line and a dashed edge in quiet text.
 * It is not a refusal, so it carries no evidence colour, no hatch and no box, and it never shakes.
 * The words inside say what needs the server and what still works from this phone.
 */
export function NoConnection({
  children, onRetry, retryLabel = "Try again", alert = false, className,
}: {
  children: ReactNode;
  /** Reads the screen again. Leave it out where the person repeats their own action instead. */
  onRetry?: () => unknown;
  /** The words on the button, for a screen where "Try again" could be taken to mean the action that failed. */
  retryLabel?: string;
  /** Said at once by a screen reader. Use it when the note answers a press, not when a screen opens. */
  alert?: boolean;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  // The time of the last press that still found no connection, so the press is seen to be answered.
  const [tried, setTried] = useState("");
  const retry = useRef(onRetry);
  useEffect(() => { retry.current = onRetry; });
  const canRetry = !!onRetry;

  // The connection can come back by itself. The screen then reads again without a press.
  useEffect(() => {
    if (!canRetry) return;
    const again = () => { void retry.current?.(); };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [canRetry]);

  return (
    <div role={alert ? "alert" : undefined} className={clsx("flex w-full max-w-xl flex-col items-start gap-2 text-left", className)}>
      <span className="inline-flex h-[28px] items-center gap-2 whitespace-nowrap rounded-sm border border-dashed border-current px-2.5 font-mono text-[12px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className="shrink-0">
          <path d="M0.5 5h3M6.5 5h3" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        No connection
      </span>
      <p>{children}</p>
      {onRetry && (
        // The answer to the press sits beside the button, so the lines under it do not move.
        <div className="flex w-full items-center gap-3">
          <Button
            // While it reads, a second press does nothing. The line beside it says it is trying.
            type="button" className="shrink-0" busy={busy}
            onClick={async () => {
              setBusy(true); setTried("");
              await onRetry();
              // Still on the page, so the read failed again.
              setBusy(false); setTried(CLOCK.format(new Date()));
            }}
          >
            {retryLabel}
          </Button>
          <p role="status" className="num min-w-0 flex-1 text-sm text-muted-foreground">
            {busy ? "Trying again" : tried ? `Still no connection. Tried ${tried}.` : ""}
          </p>
        </div>
      )}
    </div>
  );
}

/** A figure nobody knows: a dash, never a zero that could be read as true. */
export function Unknown({ say = "Not known" }: { say?: string }) {
  return <><span aria-hidden="true">&ndash;</span><span className="sr-only">{say}</span></>;
}

/**
 * A grey block that holds the place of words or a figure still on the way (DESIGN.md, section 4, Loading).
 * Put it inside the element that will hold the words. That element keeps its own line height,
 * so the panel has its final size at once and nothing jumps when the words arrive.
 */
export function Hold({ className = "w-24", say }: { className?: string; say?: string }) {
  return (
    <>
      <span aria-hidden="true" className={clsx("inline-block h-[0.7em] max-w-full bg-muted-foreground/20 align-baseline", className)} />
      {say && <span className="sr-only">{say}</span>}
    </>
  );
}

/** Marks a figure read from this phone's own records while the server cannot be reached. */
export function LastKnown({ className }: { className?: string }) {
  return <span className={clsx("text-sm text-muted-foreground max-sm:text-[12px] max-sm:leading-snug", className)}>Last known on this phone</span>;
}
