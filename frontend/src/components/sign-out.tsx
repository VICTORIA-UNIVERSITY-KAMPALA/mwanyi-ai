"use client";

import { useId } from "react";
import { clearSession } from "@/lib/session";
import { Label } from "./hub";
import { askToLeave } from "./leave-guard";

/*
 * Signing out, in one place. The menu behind the top chip and the Settings screen both use this, so the
 * question about records still on this phone is the same words wherever it is asked.
 */

/** Signing out swaps the screen too, so a half-filled form asks first (components/leave-guard.tsx). */
export function signOut() {
  if (!askToLeave(clearSession)) clearSession();
}

/**
 * The question asked before signing out while records are still on this phone. The safe choice is the
 * button and has the focus. It stands on an ink ground: the pop-up, or a priority panel.
 * `as` is the heading level of the place it stands in: h2 in the menu, h1 when it is the centre of a screen.
 */
export function SignOutQuestion({ held, onStay, as: Heading = "h2" }: { held: number; onStay: () => void; as?: "h1" | "h2" }) {
  const id = useId();
  return (
    // A group with the question as its name. The focus lands on the button, so a screen reader would
    // otherwise say only "Stay signed in": the group says how many records, and the button says what staying means.
    <div role="group" aria-labelledby={`${id}-title`} className="flex flex-col items-center gap-3 text-center sm:gap-5">
      <Label>Before you sign out</Label>
      <Heading id={`${id}-title`} className="text-[32px] leading-[1.05] sm:text-[40px]">
        <span className="num">{held}</span> {held === 1 ? "record is" : "records are"} still on this phone.
      </Heading>
      <p id={`${id}-body`}>{held === 1 ? "It stays on this phone. It is" : "They stay on this phone. They are"} sent when someone signs in here and this phone reaches the server.</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button" autoFocus aria-describedby={`${id}-body`}
          className="min-tap inline-flex items-center rounded-md bg-primary-foreground px-6 font-semibold text-primary"
          onClick={onStay}
        >
          Stay signed in
        </button>
        <button type="button" className="min-tap px-2 underline underline-offset-4 hover:no-underline" onClick={signOut}>
          Sign out anyway
        </button>
      </div>
    </div>
  );
}
