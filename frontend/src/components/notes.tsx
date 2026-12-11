"use client";

import clsx from "clsx";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { db } from "@/lib/db";
import { SYNC_WARNINGS } from "@/lib/sync";
import { announce } from "./feedback";
import { StateGlyph, type State } from "./hub";

/*
 * Notes: how the app tells someone something, at three levels. See DESIGN.md, section 4, "Other components".
 *   - Passing ("Receipt saved", "3 sent"): one card drops from under the top chip, stays four seconds and goes.
 *     A new one takes its place; two never stack. Call note().
 *   - Needs reading (the server renumbered a receipt): kept in the Notes list of the sheet behind the top chip,
 *     with a count on the chip, until it is dismissed. Its arrival also drops once as a passing note.
 *   - Blocking (save refused, wrong PIN): stays on the screen, on the control that was refused. Not here.
 */

type Passing = { id: number; text: string; state: State };
const EVENT = "mwanyi:note";
let next = 0;

/** Drops a passing note under the top chip for four seconds, and says it aloud to a screen reader. */
export function note(text: string, state: State = "proven") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<Passing>(EVENT, { detail: { id: ++next, text, state } }));
  announce(text);
}

const STAY_MS = 4000;
const TEXT: Record<State, string> = {
  proven: "text-proven",
  waiting: "text-waiting",
  refused: "text-refused",
  neutral: "text-muted-foreground",
};

/** The one place a passing note shows. Rendered once, by the shell. */
export function PassingNote() {
  const [shown, setShown] = useState<Passing | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      const n = (e as CustomEvent<Passing>).detail;
      clearTimeout(timer);
      setShown(n);
      timer = setTimeout(() => setShown(null), STAY_MS);
    };
    window.addEventListener(EVENT, on);
    return () => { window.removeEventListener(EVENT, on); clearTimeout(timer); };
  }, []);
  if (!shown) return null;
  return (
    // Read out by note() itself, so this card is not a live region: it would be read twice.
    <div className="passing-note pointer-events-none absolute inset-x-3 z-30 flex justify-end sm:inset-x-5">
      <p
        key={shown.id}
        className="passing-note-card flex max-w-sm items-start gap-2.5 rounded-md border border-border bg-card px-3.5 py-3 text-[14px] font-medium leading-snug text-foreground"
      >
        <span className={clsx("mt-1", TEXT[shown.state])}><StateGlyph state={shown.state} /></span>
        <span>{shown.text}</span>
      </p>
    </div>
  );
}

/**
 * What the server changed or noted while syncing, such as a receipt code it had to renumber.
 * The agent may have told a farmer the old code, so each note stays until it is read and dismissed.
 */
export function useServerNotes(): { notes: string[]; dismiss: (i: number) => void; dismissAll: () => void } {
  const notes = useLiveQuery(async () => ((await db().meta.get(SYNC_WARNINGS))?.value as string[] | undefined) ?? [], []) ?? [];
  // A note that has just come in from the server also drops once, so it is seen without opening the sheet.
  // Counted per tab: opening the app with notes still unread drops the reminder once, not on every screen.
  const seen = useRef<number | null>(null);
  useEffect(() => {
    const key = "mwanyi.notesSeen";
    if (seen.current === null) seen.current = Number(sessionStorage.getItem(key) ?? 0);
    if (notes.length > seen.current) {
      const fresh = notes.length - seen.current;
      note(`${fresh} ${fresh === 1 ? "note" : "notes"} from the server. Open the menu at the top to read ${fresh === 1 ? "it" : "them"}.`, "waiting");
    }
    seen.current = notes.length;
    sessionStorage.setItem(key, String(notes.length));
  }, [notes.length]);

  const save = (value: string[]) => value.length ? db().meta.put({ key: SYNC_WARNINGS, value }) : db().meta.delete(SYNC_WARNINGS);
  return {
    notes,
    dismiss: (i) => void save(notes.filter((_, j) => j !== i)),
    dismissAll: () => void save([]),
  };
}
