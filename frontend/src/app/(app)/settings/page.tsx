"use client";

import clsx from "clsx";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useOnline, useOutbox, useSession } from "@/components/app-shell";
import { Hub, Label, StateTag } from "@/components/hub";
import { useLeaveGuard } from "@/components/leave-guard";
import { note } from "@/components/notes";
import { Side } from "@/components/side";
import { signOut, SignOutQuestion } from "@/components/sign-out";
import { isOffline, lastSyncAt } from "@/components/states";
import { useTheme } from "@/components/theme";
import { Button, Chips, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { requestPersistence } from "@/lib/db";
import { useLoad } from "@/lib/hooks";
import { t } from "@/lib/i18n";
import { checkPin, getStoredSession, hasPin, isExpired, patchSession, setPin } from "@/lib/session";
import { THEME_LABEL, canEditOwnName, nameProblem, pinChangeProblems, profileFromMe, roleWords, type Me, type PinProblems } from "@/lib/settings";
import { setSounds, soundsOn, subscribeSounds } from "@/lib/stamp";
import { syncWhen } from "@/lib/sync-state";

/** The centre panel shows one section at a time. The side panels choose which. */
type View = "look" | "you" | "phone" | "out";
const TITLE: Record<View, string> = { look: "Look", you: "You", phone: "This phone", out: "Sign out" };

/** How the last read of the person from the server went. "refused" is the server saying this sign-in is not good. */
type Read = { kind: "idle" | "loading" | "offline" | "refused" | "failed" } | { kind: "fresh"; at: number };

const quiet = "text-sm text-muted-foreground";
// A row that does one thing when pressed: a hairline under it, the words at the left, the state at the right.
// min-tap, here and on every plain link of this screen: 44 px on the glass when the frame is scaled down.
const row = "min-tap flex w-full items-center justify-between gap-4 border-b border-border text-left font-medium hover:underline hover:underline-offset-4";
const plainLink = "min-tap inline-flex shrink-0 items-center px-1 font-semibold underline underline-offset-4 hover:no-underline";
// again=1: the sign-in page lets a person in who is still signed in on this phone (app/login/page.tsx).
const SIGN_IN_AGAIN = "/login?again=1";

/** One fact about the person: a small label and the value under it, cut with an ellipsis and never wrapped. */
function Fact({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={clsx("flex min-w-0 flex-col", wide && "col-span-2")}>
      <dt><Label>{label}</Label></dt>
      <dd className="truncate text-[15px] font-medium leading-snug sm:text-base">{children}</dd>
    </div>
  );
}

/**
 * A new PIN for this phone. It asks for the PIN in use first, then the new one twice. Nothing here needs
 * the server, so it works with no network. The PIN is kept on this phone only (lib/session.ts).
 */
function PinForm({ userId, onDone, onBack }: { userId: string; onDone: () => void; onBack: () => void }) {
  // Read once: a phone with no PIN yet has none to ask for.
  const [asksCurrent] = useState(() => hasPin());
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<PinProblems>({});
  const [fail, setFail] = useState("");
  const [busy, setBusy] = useState(false);
  // A ref, not state: a second press in the same frame must see the lock before React re-renders.
  const working = useRef(false);

  async function save() {
    if (working.current) return;
    setFail("");
    const errs = pinChangeProblems({ current: asksCurrent ? current : null, next, again });
    working.current = true;
    setBusy(true);
    try {
      if (asksCurrent && !errs.current && !(await checkPin(current, userId))) errs.current = "That PIN is not right.";
      setErrors(errs);
      const first = errs.current ? "pcur" : errs.next ? "pnew" : errs.again ? "pagain" : null;
      if (first) {
        // Put the person on the first field that needs fixing.
        requestAnimationFrame(() => document.getElementById(first)?.focus());
        return;
      }
      await setPin(next, userId);
      note("PIN changed.");
      onDone();
    } catch {
      setFail("The PIN was not changed. This phone could not keep it. Try again.");
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  /** Marks a field as wrong and points the screen reader at its message. */
  const bad = (id: string, message?: string) => (message ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {});
  const digits = (set: (v: string) => void) => (e: { target: { value: string } }) => set(e.target.value.replace(/\D/g, ""));
  const pin = { type: "password", inputMode: "numeric", pattern: "[0-9]*", maxLength: 6, autoComplete: "off", className: "font-mono" } as const;

  return (
    <form
      noValidate aria-label={t("settings.pin")} className="flex w-full max-w-xl flex-col gap-2"
      onSubmit={(e) => { e.preventDefault(); void save(); }}
    >
      {/* One row for all the fields, so the form fits a phone without scrolling. */}
      <div className={clsx("grid w-full gap-3", asksCurrent ? "grid-cols-3" : "grid-cols-2")}>
        {asksCurrent && (
          <Field label="PIN now" htmlFor="pcur" error={errors.current}>
            <Input id="pcur" autoFocus {...pin} value={current} onChange={digits(setCurrent)} {...bad("pcur", errors.current)} />
          </Field>
        )}
        <Field label="New PIN" htmlFor="pnew" hint="4 to 6 digits" error={errors.next}>
          <Input
            id="pnew" autoFocus={!asksCurrent} {...pin} value={next} onChange={digits(setNext)}
            aria-describedby="pnew-hint" {...bad("pnew", errors.next)}
          />
        </Field>
        <Field label="New PIN again" htmlFor="pagain" error={errors.again}>
          <Input id="pagain" {...pin} value={again} onChange={digits(setAgain)} {...bad("pagain", errors.again)} />
        </Field>
      </div>
      {fail && <p role="alert" className="text-sm font-medium text-destructive">{fail}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Button variant="primary" type="submit" busy={busy}>{busy ? "Saving" : "Save the new PIN"}</Button>
        <button type="button" className="min-tap px-1 underline underline-offset-4 hover:no-underline" onClick={onBack}>
          {asksCurrent ? "Keep the old PIN" : "Go back, set no PIN"}
        </button>
      </div>
    </form>
  );
}

/**
 * Settings: how the app looks, who is signed in, what this phone keeps, and the way out. Open to every
 * role. One page, built like Admin: the chosen section in the centre, four panels around it to choose.
 * The look, the sound and the PIN are kept on this phone and work with no network. The person's details
 * are kept on the server: they are shown from this phone and read again when the server can be reached.
 */
export default function SettingsPage() {
  const session = useSession();
  const online = useOnline();
  const { waiting, rejected, loading: counting } = useOutbox();
  const held = waiting + rejected;
  const { choice, setChoice } = useTheme();
  const sound = useSyncExternalStore(subscribeSounds, soundsOn, () => false);
  // Undefined while this phone is still being read. Then a time, or null for never.
  const last = useLiveQuery(() => lastSyncAt(), []);
  const [view, setView] = useState<View>("look");
  const [pinOpen, setPinOpen] = useState(false);
  // What a screen reader hears when the screen changes with no control to say it. It stays on the page
  // across the sections. A chip and the switch say their own state, so they do not use it.
  const [said, setSaid] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  // The time this screen opened, so "last reached" can name the day when it was not today.
  const [opened] = useState(() => Date.now());
  // Whether the browser has promised not to clear this phone's records. Null until it has answered.
  const [kept, setKept] = useState<boolean | null>(null);

  // The name as typed. Null until the person types, so a name read from the server shows at once.
  // Kept here, not in the section, so it is still there after a look at another section.
  const [draft, setDraft] = useState<string | null>(null);
  const [read, setRead] = useState<Read>({ kind: "idle" });
  // `field` is true when the typed name itself is wrong, false when the save did not go through.
  const [nameError, setNameError] = useState<{ text: string; field: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  // A ref, not state: a second press in the same frame must see the lock before React re-renders.
  const sending = useRef(false);
  // Counts the name saves that went through. An answer asked for before a save still holds the old name.
  const saves = useRef(0);
  // Set when the server refused a save: "Save your name" then gives way to the link "Sign in again".
  const toLink = useRef(false);

  const userId = session?.userId;
  const demo = session?.token === "demo";
  // Past its end the session still opens the app behind the PIN, but the server will not answer for it.
  const expired = !!session && isExpired(session);
  const dirty = !!session && draft !== null && draft.trim() !== session.fullName;
  useLeaveGuard(dirty, t("leave.name.title"), t("leave.name.body"));

  // Reads the person from the server and keeps what it says on this phone. A demo session has no server,
  // and a session that ran out would only be refused, so neither asks. A refusal wipes nothing.
  const load = useCallback(async () => {
    // The stored session is asked at the moment of the call, not at the last draw: it may have run out since.
    const stored = getStoredSession();
    if (!userId || demo || !stored || isExpired(stored)) return;
    if (!navigator.onLine) { setRead({ kind: "offline" }); return; }
    setRead((r) => (r.kind === "fresh" ? r : { kind: "loading" }));
    const asked = saves.current;
    try {
      const me = await api<Me>("/v1/auth/me");
      // A name was saved while this answer was on its way. It would put the old name back, so it is
      // dropped: the save reads again itself.
      if (asked !== saves.current) return;
      // An answer about someone else is not kept. The read is over all the same, and the line must say so.
      if (me.id !== userId) { setRead({ kind: "failed" }); return; }
      // patchSession, not setSession: reading the profile must not put off the next PIN question.
      patchSession(userId, profileFromMe(me));
      setRead({ kind: "fresh", at: Date.now() });
    } catch (e) {
      if (asked !== saves.current) return;
      setRead({ kind: isOffline(e) ? "offline" : e instanceof ApiError && e.status === 401 ? "refused" : "failed" });
    }
  }, [userId, demo]);
  useLoad(load);
  // The connection can come back by itself. The details are then read again without a press.
  useEffect(() => {
    const again = () => { void load(); };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [load]);

  const askKept = useCallback(async () => {
    try { setKept(await requestPersistence()); } catch { setKept(false); }
  }, []);
  useLoad(askKept);

  // Records are still here, so signing out asks first. The question takes the centre, as in the menu.
  const asking = view === "out" && !counting && held > 0;
  // The records can go on their own while the question is open. The question then leaves the centre.
  // The focus it held goes to the title, and the hidden line says why. Stay and Escape change the section instead.
  const wasAsking = useRef(false);
  useEffect(() => {
    if (wasAsking.current && !asking && view === "out") {
      titleRef.current?.focus();
      setSaid("Nothing is waiting to send from this phone now.");
    }
    wasAsking.current = asking;
  }, [asking, view]);

  // A save the server refused takes "Save your name" off the screen. If the button held the focus, the
  // link that took its place gets it. A person still in the field stays there.
  useEffect(() => {
    if (!toLink.current || read.kind !== "refused") return;
    toLink.current = false;
    if (document.activeElement === document.body) document.getElementById("yagain")?.focus();
  }, [read]);

  if (!session) return null;

  /** Puts the keyboard and the screen reader on the title of the section that just arrived. */
  const focusTitle = () => requestAnimationFrame(() => titleRef.current?.focus());

  function go(v: View) {
    setView(v); setPinOpen(false); setSaid("");
    focusTitle();
  }

  async function saveName() {
    if (sending.current || !session || !dirty || !online) return;
    const name = (draft ?? "").trim();
    const problem = nameProblem(name);
    if (problem) {
      setNameError({ text: problem, field: true });
      requestAnimationFrame(() => document.getElementById("yname")?.focus());
      return;
    }
    sending.current = true;
    setSaving(true); setNameError(null);
    try {
      // The one route that changes a name is the admin's. An admin may use it on their own row.
      await api(`/v1/admin/users/${session.userId}`, { method: "PATCH", json: { full_name: name } });
      saves.current += 1;
      patchSession(session.userId, { fullName: name });
      setDraft(null);
      note("Name saved.");
      // Read again, so this phone holds what the server now has. Any answer asked for before the save is dropped.
      void load();
    } catch (e) {
      // The typed name stays in the field. The line under it says why it was not saved.
      const refused = e instanceof ApiError && e.status === 401;
      if (refused) { toLink.current = true; setRead({ kind: "refused" }); }
      setNameError({
        field: false,
        text: isOffline(e) ? "Not saved. The server did not answer. Press Save your name again when the network is back."
          : refused ? "Not saved. The server did not accept this sign-in."
          : `Not saved. ${e instanceof ApiError ? e.message : "Something went wrong. Try again."}`,
      });
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  // The server will not answer for this sign-in. Nothing is wiped: the person is told, and shown the way.
  const stale = !demo && (expired || read.kind === "refused");
  // Where the details on the screen come from, in one sentence.
  const readLine = demo ? "Demo. Nothing here is read from a server."
    : expired ? "This sign-in has run out."
    : read.kind === "refused" ? "The server did not accept this sign-in."
    : !online ? "No network. This is what this phone last knew."
    : read.kind === "offline" ? "The server did not answer. This is what this phone last knew."
    : read.kind === "failed" ? "The server could not be read. This is what this phone last knew."
    : read.kind === "loading" ? "Reading from the server."
    : read.kind === "fresh" ? `Read from the server ${syncWhen(read.at, read.at)}.`
    : "";
  const mayEdit = canEditOwnName(session.role) && !demo;
  const nameHint = stale ? `${readLine} Sign in again to change your name.`
    : !online ? "No network. Your name is kept on the server, so it cannot be changed now."
    : readLine || "Your name is kept on the server.";
  // With no network, or a sign-in the server will not take, the field is read only. A name already typed stays and can be put right.
  const canType = dirty || (online && !stale);

  const lastLine = demo ? "Demo. This phone does not send to a server."
    : last === undefined ? t("sync.checking")
    // Only what is known: no sync has finished. A send can have gone through before the first read did.
    : last === null ? "This phone has not brought down the records from the server yet."
    : `This phone last reached the server ${syncWhen(last, opened)}.`;
  const keptLine = kept === null ? ""
    : kept ? "Records on this phone are protected. The phone will not clear them to make room."
    : "Records on this phone are not protected. The phone may clear them when it is full.";

  const facts = (
    <dl className="grid w-full grid-cols-2 gap-x-4 gap-y-1 sm:gap-y-1.5">
      {!mayEdit && <Fact wide label="Name">{session.fullName}</Fact>}
      <Fact label="Mobile number">
        {/* Words, not a dash: a demo sign-in has no number, and an older sign-in has none until the server is read. */}
        {session.phone ? <span className="num font-mono">{session.phone}</span> : <span className="text-muted-foreground">Not known yet</span>}
      </Fact>
      <Fact label="Role">{roleWords(session.role)}</Fact>
      <Fact label="Co-op">{session.orgName}</Fact>
      <Fact label="Receipt code"><span className="num font-mono">{session.orgPrefix}</span></Fact>
    </dl>
  );

  return (
    <Hub>
      <title>Settings | Mwanyi Ai</title>

      <div className={clsx("panel hub-c gap-3", asking ? "panel-priority justify-center" : "!justify-start")}>
        {asking ? (
          // Staying goes back to the first section, so the question is not asked again at once.
          <div className="w-full" onKeyDown={(e) => { if (e.key === "Escape") go("look"); }}>
            <SignOutQuestion as="h1" held={held} onStay={() => go("look")} />
          </div>
        ) : (
          <div className="flex w-full flex-col gap-1">
            <Label>Settings</Label>
            <h1 ref={titleRef} tabIndex={-1} className="text-[36px] leading-none outline-none sm:text-[48px]">
              {pinOpen ? t("settings.pin") : TITLE[view]}
            </h1>
          </div>
        )}

        {view === "look" && (
          <div className="flex w-full max-w-xl flex-col gap-2">
            {/* Saved at once: there is nothing to press after the choice. The radio group says the choice itself. */}
            <Chips radio label="Look of the app" value={choice} options={THEME_LABEL} onChange={setChoice} />
            <p className={quiet}>The choice is kept on this phone, whoever signs in.</p>
          </div>
        )}

        {view === "you" && (
          <div className="flex w-full max-w-xl flex-col gap-3">
            {mayEdit ? (
              // The field and its save come first, so on a small phone nothing can push them off the panel.
              <form noValidate aria-label="Your name" onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
                <Field label="Your full name" htmlFor="yname" hint={nameHint} error={nameError?.text}>
                  <div className="flex items-stretch gap-2">
                    <Input
                      id="yname" autoComplete="name" className="min-w-0 flex-1" readOnly={!canType}
                      value={draft ?? session.fullName} onChange={(e) => { setDraft(e.target.value); setNameError(null); }}
                      aria-invalid={nameError?.field || undefined} aria-describedby={nameError ? "yname-error" : "yname-hint"}
                    />
                    {stale ? (
                      <Link id="yagain" href={SIGN_IN_AGAIN} className={plainLink}>Sign in again</Link>
                    ) : (
                      <Button
                        variant="primary" type="submit" className="shrink-0" busy={saving}
                        why={!online ? "Needs the network" : !dirty ? "Nothing to save" : null}
                      >
                        {saving ? "Saving" : "Save your name"}
                      </Button>
                    )}
                  </div>
                </Field>
              </form>
            ) : (
              // Before the facts, as the admin's field is: on a small phone only facts can be pushed off the panel,
              // never the way to sign in again.
              <div className="flex flex-wrap items-center gap-x-3">
                <p role="status" className={clsx("num min-w-0", quiet)}>
                  {demo ? readLine : `Ask your admin to change your name. ${readLine}`}
                </p>
                {stale && <Link href={SIGN_IN_AGAIN} className={plainLink}>Sign in again</Link>}
              </div>
            )}
            {facts}
          </div>
        )}

        {view === "phone" && (pinOpen ? (
          <PinForm
            userId={session.userId}
            onDone={() => { setPinOpen(false); focusTitle(); }}
            onBack={() => { setPinOpen(false); focusTitle(); }}
          />
        ) : (
          <div className="flex w-full max-w-xl flex-col gap-2">
            <div className="flex flex-col border-t border-border">
              {/* A saved receipt can end with one short thud. Off unless the clerk turns it on here. */}
              <button type="button" role="switch" aria-checked={sound} className={row} onClick={() => setSounds(!sound)}>
                <span>{t("settings.sound")}</span>
                {/* For the eye only. A screen reader hears on or off from the switch itself, and the name of the switch must not change with it. */}
                <span aria-hidden="true" className="font-mono text-sm uppercase tracking-[0.06em]">{sound ? "On" : "Off"}</span>
              </button>
              <button type="button" className={row} onClick={() => setPinOpen(true)}>{t("settings.pin")}</button>
            </div>
            <p className={clsx("num", quiet)}>{lastLine}</p>
            {keptLine && <p className={quiet}>{keptLine}</p>}
          </div>
        ))}

        {view === "out" && !asking && (
          <div className="flex w-full max-w-xl flex-col gap-3">
            {counting ? (
              // Nothing is claimed before the phone has been read, and nobody signs out past a question not yet asked.
              <p>{t("sync.checking")}</p>
            ) : (
              <>
                <p>Nothing is waiting to send from this phone. To come back, sign in with your mobile number and a code.</p>
                <Button variant="primary" className="self-start" onClick={signOut}>Sign out of this phone</Button>
              </>
            )}
          </div>
        )}

        {/* Always on the page, so a screen reader hears a change that no control says for itself. */}
        <p role="status" className="sr-only">{said}</p>
      </div>

      {/* While the sign-out question is open the four panels step back and cannot be pressed, as in Admin. */}
      <Side
        dim={asking} current={view === "look"} label="Light or dark" onClick={() => go("look")}
        note={<span className={clsx("max-w-full truncate", quiet)}>{THEME_LABEL[choice]}</span>}
      >
        Look
      </Side>

      <Side
        end dim={asking} current={view === "you"} label={roleWords(session.role)} onClick={() => go("you")}
        // A typed name that is not saved is said here too, so it is seen from any section.
        note={dirty
          ? <StateTag state="waiting">Not saved</StateTag>
          : <span className={clsx("max-w-full truncate", quiet)}>{session.fullName}</span>}
      >
        You
      </Side>

      <Side
        dim={asking} current={view === "phone"} label="Sound and PIN" onClick={() => go("phone")}
        // Left out on a phone: the two lower panels stay short, so the centre keeps room for a whole form.
        note={<span className={clsx("max-w-full truncate max-sm:hidden", quiet)}>Sound {sound ? "on" : "off"}</span>}
      >
        This phone
      </Side>

      <Side
        end dim={asking} current={view === "out"} label="Leave the app" onClick={() => go("out")}
        note={!counting && held > 0 ? <StateTag state="waiting"><span className="num">{held}</span> still here</StateTag> : null}
      >
        Sign out
      </Side>
    </Hub>
  );
}
