import { t } from "./i18n";

/*
 * What the top chip and the menu say about the records on this phone. One rule, in one place, so the chip
 * word, the long line and the lines under it can never disagree. Pure: the shell reads the facts
 * (components/app-shell.tsx) and this file turns them into words.
 */

/** The same four states as components/hub.tsx. Kept here so this file needs nothing from the screen. */
export type SyncTone = "proven" | "waiting" | "refused" | "neutral";

/** The last sync that did not finish: when, and why in plain words. Kept in Dexie meta by lib/sync.ts. */
export type SyncError = { at: number; reason: string };

export type SyncFacts = {
  online: boolean;
  /** Demo sign-in (token "demo"): nothing is ever sent. */
  demo: boolean;
  /** The session has run out. The records stay and go after the next sign-in. */
  signedOut: boolean;
  /** Records in the outbox that can still go. */
  waiting: number;
  /** Records the server sent back. They are not tried again on their own. */
  rejected: number;
  /** True while the outbox or the sync times are still being read from this phone. */
  loading: boolean;
  /** When a sync last finished, or null when none ever has. */
  lastSyncAt: number | null;
  /** The last sync that failed, or null when the last one finished. */
  lastError: SyncError | null;
  now: number;
};

export type SyncState = {
  state: SyncTone;
  /** The short word on the top chip. */
  short: string;
  /** The whole sentence, in the menu. */
  long: string;
  /** "Last reached the server at 14:02." Null when there is nothing true to add. */
  last: string | null;
  /** Why the last try did not work. Null when it worked, or when the long line already says why. */
  problem: string | null;
  /** What to do about records the server sent back. Null when there are none. */
  advice: string | null;
  /** True when a press can send something now. */
  canSend: boolean;
  online: boolean;
  demo: boolean;
  signedOut: boolean;
  waiting: number;
  rejected: number;
};

const TIME = new Intl.DateTimeFormat("en-UG", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DAY = new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short" });

/** "at 14:02" for a time today, "on 9 Dec at 14:02" for any other day. */
export function syncWhen(at: number, now: number): string {
  const a = new Date(at), n = new Date(now);
  const today = a.getFullYear() === n.getFullYear() && a.getMonth() === n.getMonth() && a.getDate() === n.getDate();
  return today ? `at ${TIME.format(a)}` : `on ${DAY.format(a)} at ${TIME.format(a)}`;
}

const records = (n: number) => (n === 1 ? "1 record" : `${n} records`);

/**
 * Why a sync did not finish, in words a clerk would say. `status` is the HTTP status of the answer,
 * 0 when the server was never reached (lib/api.ts), or null when the fault was not an answer at all.
 */
export function syncErrorReason(status: number | null, message = ""): string {
  if (status === null) return "Something went wrong on this phone. It will try again on its own.";
  if (status === 0) return "The server did not answer. This phone will try again on its own.";
  if (status === 401) return "The server did not accept this sign-in. Sign out and sign in again.";
  if (status >= 500) return "The server had a fault. This phone will try again on its own.";
  const said = message.trim().replace(/[.\s]+$/, "");
  // No status number in the words: a clerk would not say it, and it names no next step.
  return said ? `The server said: ${said.slice(0, 140)}.` : "The server refused it. Tell your admin.";
}

/** What is still on this phone, in words and a state, never colour alone. */
export function syncState(f: SyncFacts): SyncState {
  const { online, demo, signedOut, waiting, rejected } = f;
  const held = waiting + rejected;
  const base = { online, demo, signedOut, waiting, rejected, last: null, problem: null, advice: null, canSend: false };

  // Nothing is claimed before the phone has been read: not "all sent", and not "never reached".
  if (f.loading) return { ...base, state: "neutral", short: "Checking", long: t("sync.checking") };

  // A demo session never sends. It says so in the chip and in the menu, whatever else is true.
  if (demo) {
    const long = held ? `${t("sync.demo")} ${records(held)} ${held === 1 ? "stays" : "stay"} on this phone.` : t("sync.demo");
    return { ...base, state: "neutral", short: t("sync.demo.short"), long };
  }

  const last = f.lastSyncAt === null ? null : `Last reached the server ${syncWhen(f.lastSyncAt, f.now)}.`;
  const back = rejected ? `${records(rejected)} ${rejected === 1 ? "was" : "were"} sent back by the server.` : "";
  const canAct = online && !signedOut;
  const advice = !rejected ? null
    : canAct ? "The reason is below. Send again. If it comes back, tell your admin what it says."
      : "The reason is below. Tell your admin what it says.";
  const seen = { ...base, last, advice };

  // The records stay on the phone. They go as soon as the agent signs in again.
  if (online && signedOut) {
    const parts = [waiting ? `${waiting} ${t("sync.waiting")}.` : "", back, "Sign in again to send."];
    return { ...seen, state: "waiting", short: "Sign in to send", long: parts.filter(Boolean).join(" ") };
  }
  if (!online) {
    const short = waiting ? `${waiting} waiting` : rejected ? `${rejected} sent back` : "No network";
    const parts = waiting
      ? [`${waiting} ${t("sync.waiting")}. No network: they send when it is back.`, back]
      : ["No network.", back || "Everything is saved on this phone."];
    return { ...seen, state: "waiting", short, long: parts.filter(Boolean).join(" ") };
  }

  const problem = f.lastError ? `The last try ${syncWhen(f.lastError.at, f.now)} did not work. ${f.lastError.reason}` : null;
  if (rejected) {
    const long = waiting ? `${back} ${waiting} more ${waiting === 1 ? "is" : "are"} ${t("sync.waiting")}.` : back;
    return { ...seen, problem, state: "refused", short: `${rejected} sent back`, long, canSend: true };
  }
  if (waiting) return { ...seen, problem, state: "waiting", short: `${waiting} waiting`, long: `${waiting} ${t("sync.waiting")}.`, canSend: true };
  // An empty outbox proves nothing by itself: a phone that never reached the server has an empty one too.
  // The words say only what is known. lastSyncAt is written after the records are brought down, so a phone
  // can have sent everything and still have none: "not reached" would be false then.
  if (f.lastSyncAt === null) return { ...seen, problem, state: "neutral", short: t("sync.never.short"), long: t("sync.never") };
  return { ...seen, problem, state: "proven", short: t("sync.allSent"), long: t("sync.proven") };
}

/** The answer to a press on Send now: what happened, in one line under the button. */
export function sendResult(r: { error: SyncError | null; waiting: number; rejected: number }): { state: SyncTone; text: string } {
  if (r.error) return { state: "waiting", text: `Not sent. ${r.error.reason}` };
  if (r.rejected) {
    const also = r.waiting ? ` ${r.waiting} still ${t("sync.waiting")}.` : "";
    return { state: "refused", text: `${records(r.rejected)} ${r.rejected === 1 ? "was" : "were"} sent back by the server.${also}` };
  }
  if (r.waiting) return { state: "waiting", text: `${r.waiting} still ${t("sync.waiting")}. This phone will try again on its own.` };
  return { state: "proven", text: `Sent. ${t("sync.allSent")}.` };
}
