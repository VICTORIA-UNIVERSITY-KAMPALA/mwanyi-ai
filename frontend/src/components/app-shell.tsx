"use client";

import { Logo } from "@/components/logo";
import { CalendarCheck, ChartLine, House, MessageCircle, Package, Settings, ShoppingBasket, Users, type LucideIcon } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, ViewTransition, type CSSProperties, type ReactNode } from "react";
import clsx from "clsx";
import { db, requestPersistence } from "@/lib/db";
import { dialSelected, dialSlots, dialTurn, dialWraps } from "@/lib/dial";
import { availableLanguages, t, type StringKey } from "@/lib/i18n";
import { checkPin, clearSession, getStoredSession, hasPin, hubFor, isExpired, isLocked, shellNavFor, type NavItem } from "@/lib/session";
import { isRejected, retryRejected, sentBack, startAutoSync, syncNow } from "@/lib/sync";
import { sendResult, syncState, type SyncFacts, type SyncState } from "@/lib/sync-state";
import type { Session } from "@/lib/types";
import { Spinner } from "./feedback";
import { setAssistantLang, useAssistantLang } from "@/lib/assistant-lang";
import { Label, StateGlyph, type State } from "./hub";
import { guardLinks, LeaveDialog } from "./leave-guard";
import { PassingNote, useServerNotes } from "./notes";
import { Photo } from "./photo";
import { signOut, SignOutQuestion } from "./sign-out";
import { lastSyncAt, lastSyncError } from "./states";
import { handover, SplashVeil } from "./splash";
import { Button } from "./ui";

function subscribeSession(cb: () => void) {
  window.addEventListener("mwanyi:session", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("mwanyi:session", cb);
    window.removeEventListener("storage", cb);
  };
}
let cached: { raw: string | null; value: Session | null } = { raw: null, value: null };
function readSession(): Session | null {
  const raw = localStorage.getItem("mwanyi.session");
  if (raw !== cached.raw) cached = { raw, value: getStoredSession() };
  return cached.value;
}
export function useSession(): Session | null | undefined {
  // undefined on the server and during hydration, so nothing role-specific is rendered too early
  return useSyncExternalStore(subscribeSession, readSession, () => undefined as unknown as Session | null);
}

/** Whether this phone has a network now. Also read by Settings. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
    },
    () => navigator.onLine,
    () => true,
  );
}

/** How many records are still on this phone only. */
export function useOutbox(): { waiting: number; rejected: number; back: ReturnType<typeof sentBack>; loading: boolean } {
  const ops = useLiveQuery(() => db().outbox.toArray(), []);
  const back = ops ? sentBack(ops) : [];
  return { waiting: (ops?.length ?? 0) - back.length, rejected: back.length, back, loading: ops === undefined };
}

const SYNC_TEXT: Record<State, string> = {
  proven: "text-proven",
  waiting: "text-waiting",
  refused: "text-refused",
  neutral: "text-muted-foreground",
};

/** Everything the sync words need but the time. The chip and the menu each add their own clock. */
type SyncNow = Omit<SyncFacts, "now">;

/**
 * What is still on this phone, in words and a shape, never colour alone.
 * The rule is syncState in lib/sync-state.ts. This only reads the facts for it, in one place, so the chip
 * and the menu always say the same thing.
 * It holds no clock. A clock here would draw the whole shell again every minute, and a draw of the shell
 * is what closes the PIN gate over a half-filled form.
 */
function useSyncFacts(): SyncNow {
  const online = useOnline();
  const { waiting, rejected, loading } = useOutbox();
  const session = useSession();
  // Undefined while the phone is still being read. Then a time or a reason, or null for none.
  const last = useLiveQuery(() => lastSyncAt(), []);
  const failed = useLiveQuery(() => lastSyncError(), []);
  return {
    online, waiting, rejected,
    demo: session?.token === "demo",
    signedOut: !!session && isExpired(session),
    loading: loading || last === undefined || failed === undefined,
    lastSyncAt: last ?? null, lastError: failed ?? null,
  };
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

/**
 * The one chip at the top right: the person's initials, the sync state on them as a dot, and the state in a word.
 * A count shows when the server has left notes to read. It opens the sheet with sync, notes and the person.
 */
/** Local time, ticking on the minute. Read once per minute, not every second: the chip states a fact, it does not count. */
function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const tick = () => {
      const d = new Date();
      setNow(d);
      id = setTimeout(tick, 60_000 - (d.getSeconds() * 1000 + d.getMilliseconds()));
    };
    id = setTimeout(tick, 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds()));
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return now;
}

function TopChip({ session, facts, notes, onOpen }: { session: Session; facts: SyncNow; notes: number; onOpen: () => void }) {
  // The chip's own clock: only the chip is drawn again on the minute, not the page under it.
  const now = useMinute();
  const sync = syncState({ ...facts, now: now.getTime() });
  const time = CLOCK.format(now);
  // The spoken name starts with the words printed on the chip, in their order (sync word, name, centre, time,
  // notes), so someone using voice control can say what they see ("Demo") to open it. Then what it opens and
  // the full sync sentence. Lighthouse "label in name", 10 Dec 2026.
  // The full sentence follows, unless it only repeats the word: "Demo. Nothing is sent." keeps "Nothing is sent.",
  // but "Checking this phone." stays whole, so no sentence starts mid-way.
  const after = sync.long.slice(sync.short.length);
  const rest = sync.long.startsWith(sync.short) && /^[.,]/.test(after) ? after.replace(/^[.,]\s*/, "") : sync.long;
  const label = [
    sync.short, session.fullName, session.orgName, time,
    notes ? `${notes} ${notes === 1 ? "note" : "notes"} to read` : "",
  ].filter(Boolean).join(", ") + `. Opens the menu.${rest ? ` ${rest}` : ""}`;
  return (
    <button
      className="top-chip pointer-events-auto max-w-[min(20rem,calc(100vw-24px))] shrink-0 lg:max-w-[30rem] gap-2 pl-1 text-[12px] sm:gap-2.5 sm:pl-1.5 sm:text-[13px] font-medium hover:bg-foreground/5"
      aria-haspopup="dialog"
      aria-label={label}
      onClick={onOpen}
    >
      <span aria-hidden="true" className="relative grid size-7 shrink-0 place-items-center rounded-full bg-foreground font-mono text-[10px] sm:size-8 sm:text-[11px] text-background">
        {initials(session.fullName)}
        <span className={clsx("absolute -bottom-0.5 -right-0.5 grid size-3.5 place-items-center rounded-full bg-card", SYNC_TEXT[sync.state])}>
          <StateGlyph state={sync.state} />
        </span>
      </span>
      <span aria-hidden="true" className={clsx("num truncate", SYNC_TEXT[sync.state])}>{sync.short}</span>
      <span aria-hidden="true" className="hidden truncate text-muted-foreground lg:inline">{session.fullName}</span>
      {/* Where and when: the centre's name and the local time, set apart by space and weight, never a dot. */}
      <span aria-hidden="true" className="flex min-w-0 shrink-0 items-baseline gap-2 border-l border-foreground/10 pl-2 sm:pl-2.5">
        <span className="hidden max-w-[10rem] truncate text-muted-foreground md:inline">{session.orgName}</span>
        <time dateTime={now.toISOString()} className="num tabular-nums">{time}</time>
      </span>
      {notes > 0 && (
        <span aria-hidden="true" className="num grid h-6 min-w-6 shrink-0 place-items-center rounded-full border border-dashed border-waiting px-1.5 text-[12px] text-waiting">
          {notes}
        </span>
      )}
    </button>
  );
}

/** The language the Assistant answers in. It lives in the menu, not on the Assistant page, so the page keeps its room. */
function AnswerLanguage() {
  const lang = useAssistantLang();
  // Only languages a native speaker has reviewed are offered (lib/i18n.ts, `reviewed`). With English alone there is
  // nothing to choose, so the switch is not shown at all. Approved 11 Dec 2026 (docs/ROADMAP.md, Noah's todos).
  const langs = availableLanguages();
  if (langs.length < 2) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-current/25 pt-5">
      <Label>Language</Label>
      <div role="radiogroup" aria-label="Language" className="lang-pick self-start">
        {langs.map((l) => (
          <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} onClick={() => setAssistantLang(l.code)}>
            {l.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One icon per page in the dock. Lucide, at the dock's 20 px. */
const NAV_ICON: Record<NavItem["key"], LucideIcon> = {
  dashboard: CalendarCheck, intake: ShoppingBasket, lots: Package, farmers: Users,
  planting: MessageCircle, market: ChartLine, admin: Settings,
};

const CLOCK = new Intl.DateTimeFormat("en-UG", { hour: "2-digit", minute: "2-digit", hour12: false });

/** How many reasons the menu lists before it gives a count for the rest: the menu must not grow into a page. */
const BACK_SHOWN = 3;

/**
 * The sync part of the sheet: what is still here, when the phone last reached the server, and Send now.
 * Every line comes from the one sync state (lib/sync-state.ts), so no line can deny the one above it.
 */
function SyncPart({ sync }: { sync: SyncState }) {
  const [busy, setBusy] = useState(false);
  // The answer to the last press, kept under the button. The menu covers the passing note, so it is said here.
  const [said, setSaid] = useState<ReturnType<typeof sendResult> | null>(null);
  const { back } = useOutbox();
  const button = useRef<HTMLButtonElement>(null);
  const answer = useRef<HTMLParagraphElement>(null);
  const send = async () => {
    setBusy(true); setSaid(null);
    try {
      // Records the server sent back are never tried again on their own. This press is the person asking.
      if (sync.rejected) await retryRejected();
      await syncNow();
      const [ops, error] = await Promise.all([db().outbox.toArray(), lastSyncError()]);
      const rejected = ops.filter(isRejected).length;
      setSaid(sendResult({ error, waiting: ops.length - rejected, rejected }));
    } catch {
      // The phone's own store failed. The press is still answered, and the button can be pressed again.
      setSaid({ state: "waiting", text: "Not sent. Something went wrong on this phone. Try again." });
    } finally {
      setBusy(false);
    }
  };
  // The button leaves once nothing is left to send. If it held the focus, the answer takes it, so the
  // focus is not dropped and a screen reader is on the line that says what happened.
  useEffect(() => {
    if (!said || button.current) return;
    const at = document.activeElement;
    if (!at || at === document.body) answer.current?.focus();
  }, [said]);
  return (
    <section aria-label="Sync" className="flex flex-col gap-2">
      <Label>On this phone</Label>
      <p className={clsx("flex items-start gap-2.5 text-[18px] font-medium leading-snug", SYNC_TEXT[sync.state])}>
        <span className="mt-2"><StateGlyph state={sync.state} /></span>
        <span className="num">{sync.long}</span>
      </p>
      {sync.last && <p className="num text-[14px] text-muted-foreground">{sync.last}</p>}
      {sync.problem && !said && <p className="num text-[14px] text-muted-foreground">{sync.problem}</p>}
      {sync.advice && (
        <>
          <p className="text-[14px]">{sync.advice}</p>
          <ul className="flex flex-col gap-1 text-[14px]">
            {back.slice(0, BACK_SHOWN).map((b) => (
              <li key={b.id} className="border-l-2 border-refused pl-3 leading-snug">
                <span className="font-semibold">{b.what.charAt(0).toUpperCase() + b.what.slice(1)}</span>. {b.why}
              </li>
            ))}
            {back.length > BACK_SHOWN && <li className="num pl-3.5 text-muted-foreground">And {back.length - BACK_SHOWN} more.</li>}
          </ul>
        </>
      )}
      {sync.online && sync.signedOut && !sync.demo && (
        // again=1: the sign-in page lets a person in who is still signed in on this phone (app/login/page.tsx).
        <Link href="/login?again=1" className="min-h-12 self-start font-semibold leading-[48px] underline underline-offset-4 hover:no-underline">Sign in again</Link>
      )}
      {/* It stays while a press is being answered, also when the outbox empties in the middle of the send. */}
      {(sync.canSend || busy) && (
        <button
          ref={button}
          className="inline-flex min-h-12 items-center gap-2 self-start rounded-md bg-primary-foreground px-5 font-semibold text-primary"
          aria-disabled={busy} onClick={() => { if (!busy) void send(); }}
        >
          {busy && <Spinner size={16} />}{busy ? "Sending" : t(sync.rejected ? "sync.again" : "sync.now")}
        </button>
      )}
      {/* Always on the page, so a screen reader hears the answer to the press. */}
      <p ref={answer} tabIndex={-1} role="status" className={clsx("num text-[14px]", said ? SYNC_TEXT[said.state] : "sr-only")}>{said?.text ?? ""}</p>
    </section>
  );
}

/** The notes the server left. Each stays until it is dismissed. */
function NotesPart({ notes, dismiss, dismissAll }: { notes: string[]; dismiss: (i: number) => void; dismissAll: () => void }) {
  if (!notes.length) return null;
  return (
    <section aria-label="Notes from the server" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <Label>Notes from the server <span className="num">({notes.length})</span></Label>
        {notes.length > 1 && <button className="min-h-11 px-1 text-[14px] underline underline-offset-4 hover:no-underline" onClick={dismissAll}>Dismiss all</button>}
      </div>
      <ul className="flex flex-col gap-2">
        {notes.map((n, i) => (
          <li key={`${i}-${n}`} className="flex items-start justify-between gap-3 rounded-md border border-dashed border-current/60 py-1 pl-3 pr-1 leading-snug">
            <span className="py-2">{n}</span>
            <button className="min-h-11 shrink-0 px-2 text-[14px] underline underline-offset-4 hover:no-underline" onClick={() => dismiss(i)}>Dismiss</button>
          </li>
        ))}
      </ul>
    </section>
  );
}


/**
 * Screens are drawn for a window of 1280 by 760. On a smaller or larger window, or a display set to
 * a different scaling, the whole frame is scaled to fit, so a screen stays one page with no scroll bars.
 * Phones are drawn for a width of 390 and follow the width alone, because a phone page is a column.
 */
function useFitScale() {
  useEffect(() => {
    const fit = () => {
      const w = window.innerWidth, h = window.innerHeight;
      // Under 960 px the phone layout is used, drawn 390 wide. On a tablet it is scaled up, never squeezed.
      const narrow = w < 960;
      const raw = narrow ? Math.min(w / 390, h / 700) : Math.min(w / 1280, h / 760);
      const scale = narrow ? Math.min(1.5, Math.max(0.85, raw)) : Math.min(1.3, Math.max(0.75, raw));
      document.documentElement.style.setProperty("--fit", scale.toFixed(3));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => { window.removeEventListener("resize", fit); document.documentElement.style.removeProperty("--fit"); };
  }, []);
}

/** The PIN takes 4 to 6 digits. The boxes show how many are typed, never which. */
const PIN_MAX = 6;
const STRIPS = 5;

/**
 * The lock: the hills photo cut into five strips on the left (a phone: a band on top), the form on the right.
 * One real input lies over the six boxes, so the phone's own number keyboard, paste and autofill still work;
 * the boxes only show how many digits are in. Under the form, what is still on this phone, in words.
 */
function PinGate({ session, onUnlock }: { session: Session; onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [bad, setBad] = useState(false);
  const facts = useSyncFacts();
  // The gate's own clock, for "Last reached the server". Only the gate draws again on it.
  const now = useMinute();
  const sync = syncState({ ...facts, now: now.getTime() });
  return (
    <div className="arrive lock flex min-h-dvh flex-1">
      {/* Decoration: the alt is empty. Each strip is the same file, shifted, so it loads once. */}
      <div className="lock-strips" aria-hidden>
        {Array.from({ length: STRIPS }, (_, i) => (
          <div key={i} className="lock-strip">
            <Photo id="hills" alt="" sizes="(min-width: 960px) 45vw, 100vw" eager
              className="lock-strip-img" />
          </div>
        ))}
      </div>
      <form
        className="lock-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await checkPin(pin, session.userId)) onUnlock();
          else { setBad(true); setPin(""); }
        }}
      >
        <Logo size={26} />
        <Label>{session.fullName}. {session.orgName}</Label>
        <h1 className="text-[44px] leading-[0.95]">Welcome back.<br />Enter your PIN</h1>
        <div className="pin-boxes fb-refuse" aria-invalid={bad}>
          {/* A plain input, unseen, over the boxes: it takes the typing, the boxes show the count. */}
          <input
            autoFocus inputMode="numeric" pattern="[0-9]*" type="password" maxLength={PIN_MAX} aria-label="PIN"
            autoComplete="current-password" className="pin-input"
            aria-invalid={bad} value={pin}
            onChange={(e) => { setPin(e.target.value.replace(/\D/g, "").slice(0, PIN_MAX)); setBad(false); }}
          />
          {Array.from({ length: PIN_MAX }, (_, i) => (
            <span key={i} aria-hidden className={clsx("pin-box", i < pin.length && "pin-on", i === pin.length && "pin-at")} />
          ))}
        </div>
        {bad && <p role="alert" className="font-medium text-refused">That PIN is not right. Try again.</p>}
        <Button variant="primary" type="submit">Unlock</Button>
        <Button variant="ghost" type="button" onClick={() => clearSession()}>Sign out</Button>
        <p className="lock-facts">
          <span className={clsx("inline-flex items-center gap-2", SYNC_TEXT[sync.state])}>
            <StateGlyph state={sync.state} /><span className="text-muted-foreground">{sync.short}</span>
          </span>
          {sync.last && <span>{sync.last}</span>}
        </p>
      </form>
    </div>
  );
}

/**
 * The menu is a pop-up: it takes the centre and the rest dims.
 * Signing out with records still on the phone asks first, and the safe choice is the button.
 */
function Menu({
  open, onClose, session, more, facts, notes,
}: { open: boolean; onClose: () => void; session: Session; more: NavItem[]; facts: SyncNow; notes: ReturnType<typeof useServerNotes> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // The menu's own clock, for the sync words, which name the day when it is not today.
  const now = useMinute();
  const sync = syncState({ ...facts, now: now.getTime() });
  const { waiting, rejected } = useOutbox();
  const [asking, setAsking] = useState(false);
  const held = waiting + rejected;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // The browser would focus the first control, and which one that is changes with the state: Send now,
      // a Dismiss, or a link. The menu's own body takes the focus instead, so it always opens at its top.
      body.current?.focus({ preventScroll: true });
    }
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => { setAsking(false); onClose(); };
  const linkCls = "flex min-h-12 items-center border-b border-current/25 font-medium no-underline hover:underline hover:underline-offset-4";

  return (
    <dialog
      ref={ref} className="pop" aria-label={asking ? "Sign out" : "Menu"}
      onClose={close}
      // Only a press on the dimmed ground closes. The padding belongs to .pop-in, so a near miss beside a
      // link lands on that and not on the dialog itself.
      onClick={(e) => { if (e.target === ref.current) close(); }}
    >
      <div ref={body} tabIndex={-1} className="pop-in outline-none">
      {asking ? (
        // The same question Settings asks (components/sign-out.tsx).
        <SignOutQuestion held={held} onStay={close} />
      ) : (
        <div className="flex flex-col gap-6">
          {/* A new one each time the menu opens, so the answer to an old press is not shown as news. */}
          <SyncPart key={open ? "open" : "shut"} sync={sync} />
          <NotesPart {...notes} />
          <div className="flex flex-col gap-1 border-t border-current/25 pt-5">
            <Label>{session.orgName}</Label>
            <h2 className="text-[32px] leading-[1.05]">{session.fullName}</h2>
            <p className="text-[14px] text-muted-foreground">{t(`role.${session.role}` as StringKey)}</p>
          </div>
          <AnswerLanguage />
          <div className="flex flex-col border-t border-current/25">
            {/* Links only in the landmark. Settings first: the sound switch and the look of the app live there.
                Both are next/link, so the shell's guardLinks asks before a half-filled form is left. */}
            <nav aria-label="More pages" className="flex flex-col">
              <Link href="/settings" className={linkCls} onClick={close}>{t("menu.settings")}</Link>
              {more.map((n) => (
                <Link key={n.href} href={n.href} className={linkCls} onClick={close}>
                  {t(`nav.${n.key}` as StringKey)}
                </Link>
              ))}
            </nav>
            <button
              className={clsx(linkCls, "text-left")}
              onClick={() => { if (held > 0) setAsking(true); else signOut(); }}
            >
              Sign out
            </button>
          </div>
          <button className="min-h-11 self-start underline underline-offset-4 hover:no-underline" onClick={close}>Close the menu</button>
        </div>
      )}
      </div>
    </dialog>
  );
}

type DialItem = { key: string; href: string; label: string; icon: LucideIcon };
const HOME = "home";

/**
 * Where the dial stood last: which ring, which item in the middle, and where the centre of each item was,
 * in the frame's own px. Kept outside React because Prices draws its own shell (app/market-board/page.tsx):
 * going there or back makes a new dock, and it must still turn from where the old one stood. `focus` is
 * the dock link that held the focus when the dial last changed or left the page, for the same reason.
 */
let lastDial: { ring: string; key: string; at: Map<string, number>; focus: string | null } | null = null;

/**
 * The centre of each dock item, by key. Read from offsetLeft: see the note on zoom in Dock.
 * Null while the frame has no scale: useFitScale sets it just after the first draw, takes it away when a
 * shell leaves, and in development React takes it away and sets it again. Places read in such a moment
 * would be those of an unscaled frame, and the next turn would start from the wrong spots.
 */
function dialCentres(nav: HTMLElement): Map<string, number> | null {
  if (!document.documentElement.style.getPropertyValue("--fit")) return null;
  const at = new Map<string, number>();
  nav.querySelectorAll<HTMLElement>("[data-dial]").forEach((el) => at.set(el.dataset.dial ?? "", el.offsetLeft + el.offsetWidth / 2));
  return at;
}

/** A time token as milliseconds. The build may hand 260ms back as .26s, so the unit is read, not assumed. */
function cssMs(time: string): number {
  const n = parseFloat(time);
  return /ms\s*$/.test(time) ? n : n * 1000;
}

/**
 * The dock is a dial (owner, 10 Dec 2026): the page you are on sits in the middle as the filled pill, and the
 * others keep their order around it. Each place is an icon whose name opens on hover or focus (owner, later
 * the same day); the one in the middle keeps its name open. Home is a house, filled only when it is the middle.
 *
 * The links never change place in the document, only on screen (CSS order). So the pressed link keeps the
 * focus through the turn. Tab and a screen reader follow the order on the screen where the browser knows
 * reading-flow (Chromium). Elsewhere they follow the document: the ring, from its start. reading-flow is
 * set on the nav itself, not in globals.css: the CSS build drops a property it does not know.
 *
 * The turn is done by hand, first place to last place, with the browser's own animation call. The roadmap
 * named Motion's layout animation, and it is not used here on purpose: the signed-in frame is scaled with CSS
 * zoom (.fit), Motion measures with getBoundingClientRect, which zoom scales, and then moves in the frame's
 * own px, which zoom does not. Every item would start too far out by the factor --fit (about half as far
 * again on a tablet). offsetLeft and a transform are both in the frame's own px, so they agree at any zoom.
 */
function Dock({ items, selected, current }: { items: DialItem[]; selected: number; current: boolean }) {
  const nav = useRef<HTMLElement>(null);
  const slots = dialSlots(items.length, selected);
  const key = items[selected].key;
  const ring = items.map((it) => it.key).join(" ");

  useLayoutEffect(() => {
    const node = nav.current;
    if (!node) return;
    // The name in the middle opens and the one that left shuts. Both happen at once here, not over 220 ms,
    // so the places read below are the final ones (.dock[data-turning] in globals.css). Set before the first
    // read, because the read is what starts a CSS transition. Two frames later a hover opens a name slowly again.
    node.dataset.turning = "";
    requestAnimationFrame(() => requestAnimationFrame(() => { delete node.dataset.turning; }));
    const from = lastDial;
    // Without a reading, the places of the same dial still hold. On a cold open there are none yet, and
    // the observer below fills them in once the frame has its scale.
    const at = dialCentres(node) ?? (from && from.ring === ring && from.key === key ? from.at : new Map<string, number>());
    lastDial = { ring, key, at, focus: null };
    // Remember a pressed dock link when this dial changes or leaves the page.
    const leave = () => {
      const held = document.activeElement;
      if (lastDial) lastDial.focus = held instanceof HTMLElement && node.contains(held) ? held.dataset.dial ?? null : null;
    };
    // Nothing to turn from on a cold open, or when another role has signed in.
    if (!from || from.ring !== ring) return leave;
    // Going to Prices or back makes a new dock, and the link that was pressed went with the old one. Its twin
    // here takes the focus back, unless the new page has already put the focus somewhere of its own.
    if (from.focus && document.activeElement === document.body) {
      node.querySelector<HTMLElement>(`[data-dial="${from.focus}"]`)?.focus({ preventScroll: true });
    }
    if (from.key === key) return leave;
    // With less motion asked for, the dial has simply changed.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return leave;
    const keys = ring.split(" ");
    const was = keys.indexOf(from.key), now = keys.indexOf(key);
    const css = getComputedStyle(node);
    // --t-move, not --t-spring (owner, 10 Dec 2026): at 260 ms the turn was over before it was seen.
    const duration = cssMs(css.getPropertyValue("--t-move"));
    const easing = css.getPropertyValue("--ease-spring").trim();
    if (!duration || !easing) return leave;
    const turn = dialTurn(keys.length, was, now);
    const wraps = dialWraps(keys.length, was, now);
    node.querySelectorAll<HTMLElement>("[data-dial]").forEach((el) => {
      const i = keys.indexOf(el.dataset.dial ?? "");
      const a = from.at.get(keys[i]), b = at.get(keys[i]);
      if (i < 0 || a === undefined || b === undefined) return;
      // A second press during a turn starts the new turn from the places in the layout.
      el.getAnimations().forEach((x) => { if (x.id === "dial") x.cancel(); });
      // transform, because the press rules in globals.css already use scale and translate.
      el.animate(
        wraps[i]
          // An item that leaves one end comes in at the other, from behind the dock's edge. It does not cross the dock.
          ? [{ transform: `translateX(${Math.sign(turn) * el.offsetWidth}px)`, opacity: 0 }, { transform: "none", opacity: 1 }]
          : [{ transform: `translateX(${a - b}px)` }, { transform: "none" }],
        { duration, easing, id: "dial" },
      );
    });
    return leave;
  }, [ring, key]);

  // The places move without a turn too: the window is resized, the frame gets its scale, the font arrives.
  // Keep the remembered places true, so the next turn starts where the items are.
  useEffect(() => {
    const node = nav.current;
    if (!node) return;
    const seen = new ResizeObserver(() => {
      // A dock that has left the page (Prices has its own shell) must not overwrite the places of the new one.
      if (!lastDial || !node.isConnected) return;
      const at = dialCentres(node);
      if (at) lastDial.at = at;
    });
    seen.observe(node);
    node.querySelectorAll("[data-dial]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);

  return (
    <nav
      ref={nav} aria-label="Main" style={{ readingFlow: "flex-visual" } as CSSProperties}
      className="pointer-events-auto dark dock flex w-full max-w-[560px] items-center gap-1 overflow-clip rounded-full bg-background px-1.5 py-1.5 font-display text-[17px] text-foreground sm:gap-3 sm:px-5 sm:py-2 sm:text-[20px]"
    >
      {items.map((it, i) => {
        const on = i === selected;
        const Icon = it.icon;
        // The page comes in from the side its place stands on in the dial, so the screen moves the way the dock turns.
        const side = slots[i] < slots[selected] ? "nav-left" : "nav-right";
        return (
          // aria-label, because a shut name has no width and the browser then leaves it out of the link's name.
          <Link
            key={it.key} href={it.href} style={{ order: slots[i] }} aria-label={it.label}
            transitionTypes={on ? undefined : [side]}
            data-dial={it.key} data-on={on ? "" : undefined}
            data-end={slots[i] === 0 ? "start" : slots[i] === items.length - 1 ? "end" : undefined}
            aria-current={on && current ? "page" : undefined}
            className="dock-item no-underline"
          >
            <Icon aria-hidden="true" size={20} strokeWidth={on ? 2.25 : 1.75} />
            <span className="dock-label"><span>{it.label}</span></span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [unlocked, setUnlocked] = useState(false);
  const [menu, setMenu] = useState(false);
  useFitScale();
  // The facts only. The chip and the menu each keep a clock of their own, so the shell is not drawn again
  // every minute: the PIN gate below is decided on each draw, and it takes the page off the screen.
  const facts = useSyncFacts();
  const notes = useServerNotes();
  // The splash shows on a cold open, and when the start page has just handed over to this one.
  // It does not show again after that: not on moving between screens, and not on signing out.
  const [boot] = useState(() => {
    const handed = typeof performance !== "undefined" && performance.now() - handover.at < 3000;
    return { splash: session === undefined || handed, handed };
  });

  useEffect(() => {
    // An expired session stays usable offline only behind a PIN. Without one, sign in again.
    if (session === null || (session && isExpired(session) && !hasPin())) router.replace("/login");
  }, [session, router]);

  useEffect(() => {
    if (!session) return;
    void requestPersistence();
    let onMsg: ((e: MessageEvent) => void) | null = null;
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => { /* the app still works online without it */ });
      onMsg = (e: MessageEvent) => { if (e.data?.type === "sync-outbox") void syncNow(); };
      navigator.serviceWorker.addEventListener("message", onMsg);
    }
    const stop = startAutoSync(() => {});
    return () => {
      stop();
      if (onMsg) navigator.serviceWorker.removeEventListener("message", onMsg);
    };
  }, [session]);

  const veil = boot.splash ? <SplashVeil leaving={!!session} continued={boot.handed} /> : null;
  if (!session) return veil;
  if (isExpired(session) && !hasPin()) return veil;
  if (!unlocked && (isLocked() || isExpired(session))) return <>{veil}<PinGate session={session} onUnlock={() => setUnlocked(true)} /></>;

  const { left, right, more } = shellNavFor(session.role);
  // The ring of the dial, in the order it has in the document: two links, home, two links. Each page is an
  // icon; pointing at it (or tabbing to it) opens its name beside it. The page in the middle shows its name.
  const link = (n: NavItem): DialItem => ({ key: n.key, href: n.href, label: t(`nav.${n.key}` as StringKey), icon: NAV_ICON[n.key] });
  const ring: DialItem[] = [...left.map(link), { key: HOME, href: hubFor(session.role), label: "Home", icon: House }, ...right.map(link)];
  const dial = dialSelected(ring.map((r) => r.href), left.length, pathname);

  return (
    <>
    {veil}
    {/* guardLinks: every link inside the frame (dock, sheet, page) asks before it leaves a half-filled form.
        A link needs nothing of its own for this. See components/leave-guard.tsx. */}
    <div className="arrive fit relative flex h-dvh min-h-0 flex-none flex-col overflow-hidden" onClickCapture={guardLinks}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-10 focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground">
        Skip to the page
      </a>
      {/* No bar across the top: one chip floats in the top-right corner, like the dock below.
          It carries the person and what is still on this phone, and opens the sheet. */}
      <header className="shell-chip pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-end gap-3 px-3 pt-2.5 sm:px-5 sm:pt-3">
        <TopChip session={session} facts={facts} notes={notes.notes.length} onOpen={() => setMenu(true)} />
      </header>
      <PassingNote />

      {/* A page switch is a view transition (DESIGN.md, section 7, "Moving between screens"). Keyed by the
          address, so the old page leaves and the new one arrives. The chip and the dock are named apart and stand still. */}
      <main id="main" tabIndex={-1} className="shell-main flex min-h-0 flex-1 flex-col overflow-auto outline-none">
        <ViewTransition
          key={pathname}
          enter={{ "nav-left": "page-from-left", "nav-right": "page-from-right", default: "page-in" }}
          exit={{ "nav-left": "page-to-right", "nav-right": "page-to-left", default: "page-out" }}
          default="none"
        >
          {children}
        </ViewTransition>
      </main>

      {/*
        The dock: navigation sits at the bottom centre, under the thumb. It is a dial of five places: two
        links, home, two links, and the page you are on sits in the middle (see Dock above). A page that is
        not in the dock leaves home in the middle. It floats over the page instead of taking a whole row: the
        page runs to the bottom of the window and keeps --dock-space clear at its end, so nothing is ever
        hidden behind the dock. It is an espresso pill on a light page, and roast with a hairline on a dark page. On a phone it keeps 8 px from the sides
        of the window, not 12: home with two long words beside it needs that room for every place to stay a
        finger wide.
      */}
      <div className="shell-dock pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-2 pb-3 sm:px-3 sm:pb-4">
        <Dock items={ring} selected={dial.index} current={dial.current} />
      </div>

      <Menu open={menu} onClose={() => setMenu(false)} session={session} more={more} facts={facts} notes={notes} />
      {/* After the menu, so the question lies over it when both are open. */}
      <LeaveDialog />
    </div>
    </>
  );
}
