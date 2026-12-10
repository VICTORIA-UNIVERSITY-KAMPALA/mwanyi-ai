"use client";

import { Logo } from "@/components/logo";
import { CalendarCheck, ChartLine, House, MessageCircle, Package, Settings, ShoppingBasket, Users, type LucideIcon } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import clsx from "clsx";
import { db, requestPersistence } from "@/lib/db";
import { dialSelected, dialSlots, dialTurn, dialWraps } from "@/lib/dial";
import { t, type StringKey } from "@/lib/i18n";
import { checkPin, clearSession, getStoredSession, hasPin, hubFor, isExpired, isLocked, shellNavFor, type NavItem } from "@/lib/session";
import { isRejected, startAutoSync, syncNow } from "@/lib/sync";
import type { Session } from "@/lib/types";
import { Spinner } from "./feedback";
import { Label, StateGlyph, type State } from "./hub";
import { askToLeave, guardLinks, LeaveDialog } from "./leave-guard";
import { note, PassingNote, useServerNotes } from "./notes";
import { Photo } from "./photo";
import { lastSyncAt } from "./states";
import { handover, SplashVeil } from "./splash";
import { Button, Input } from "./ui";
import { setSounds, soundsOn } from "@/lib/stamp";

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

function useOnline(): boolean {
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
function useOutbox(): { waiting: number; rejected: number } {
  const ops = useLiveQuery(() => db().outbox.toArray(), []);
  const rejected = ops?.filter(isRejected).length ?? 0;
  return { waiting: (ops?.length ?? 0) - rejected, rejected };
}

const SYNC_TEXT: Record<State, string> = {
  proven: "text-proven",
  waiting: "text-waiting",
  refused: "text-refused",
  neutral: "text-muted-foreground",
};

type SyncState = {
  state: State;
  /** The short word on the top chip. */
  short: string;
  /** The whole sentence, in the sheet. */
  long: string;
  online: boolean;
  signedOut: boolean;
  waiting: number;
};

/** What is still on this phone, in words and a shape, never colour alone. */
function useSyncState(): SyncState {
  const online = useOnline();
  const { waiting, rejected } = useOutbox();
  const session = useSession();
  const signedOut = !!session && isExpired(session);
  const base = { online, signedOut, waiting };
  // The records stay on the phone. They go as soon as the agent signs in again.
  if (online && signedOut) return { ...base, state: "waiting", short: "Sign in to send", long: `${waiting ? `${waiting} ${t("sync.waiting")}. ` : ""}Sign in again to send.` };
  if (!online) return { ...base, state: "waiting", short: waiting ? `${waiting} waiting` : "No network", long: waiting ? `${waiting} ${t("sync.waiting")}. No network: they send when it is back.` : "No network. Everything is saved on this phone." };
  if (rejected) return { ...base, state: "refused", short: `${rejected} sent back`, long: `${rejected} ${t("sync.rejected")}. The server sent ${rejected === 1 ? "it" : "them"} back.` };
  if (waiting) return { ...base, state: "waiting", short: `${waiting} waiting`, long: `${waiting} ${t("sync.waiting")}.` };
  return { ...base, state: "proven", short: t("sync.allSent"), long: "Everything on this phone has reached the server." };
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

function TopChip({ session, sync, notes, onOpen }: { session: Session; sync: SyncState; notes: number; onOpen: () => void }) {
  const now = useMinute();
  const time = CLOCK.format(now);
  return (
    <button
      className="top-chip pointer-events-auto max-w-[min(20rem,calc(100vw-24px))] shrink-0 lg:max-w-[30rem] gap-2 pl-1 text-[12px] sm:gap-2.5 sm:pl-1.5 sm:text-[13px] font-medium hover:bg-foreground/5"
      aria-haspopup="dialog"
      aria-label={`Menu, ${session.fullName}, ${session.orgName}, ${time}. ${sync.long}${notes ? ` ${notes} ${notes === 1 ? "note" : "notes"} to read.` : ""}`}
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

/** One icon per page in the dock. Lucide, at the dock's 20 px. */
const NAV_ICON: Record<NavItem["key"], LucideIcon> = {
  dashboard: CalendarCheck, intake: ShoppingBasket, lots: Package, farmers: Users,
  planting: MessageCircle, market: ChartLine, admin: Settings,
};

const CLOCK = new Intl.DateTimeFormat("en-UG", { hour: "2-digit", minute: "2-digit", hour12: false });

/** The sync part of the sheet: what is still here, when the phone last reached the server, and Send now. */
function SyncPart({ sync }: { sync: SyncState }) {
  const [busy, setBusy] = useState(false);
  const last = useLiveQuery(() => lastSyncAt(), []);
  const send = async () => {
    setBusy(true);
    await syncNow();
    setBusy(false);
    const left = (await db().outbox.toArray()).filter((o) => !isRejected(o)).length;
    note(left ? `${left} still ${t("sync.waiting")}. They will try again on their own.` : "Sent. " + t("sync.allSent") + ".", left ? "waiting" : "proven");
  };
  return (
    <section aria-label="Sync" className="flex flex-col gap-2">
      <Label>On this phone</Label>
      <p className={clsx("flex items-start gap-2.5 text-[18px] font-medium leading-snug", SYNC_TEXT[sync.state])}>
        <span className="mt-2"><StateGlyph state={sync.state} /></span>
        <span className="num">{sync.long}</span>
      </p>
      <p className="num text-[14px] text-muted-foreground">
        {last ? `Last reached the server at ${CLOCK.format(last)}.` : "Not reached the server yet."}
      </p>
      {sync.online && sync.signedOut && (
        <Link href="/login" className="min-h-12 self-start font-semibold leading-[48px] underline underline-offset-4 hover:no-underline">Sign in again</Link>
      )}
      {sync.online && !sync.signedOut && sync.waiting > 0 && (
        <button
          className="inline-flex min-h-12 items-center gap-2 self-start rounded-md bg-primary-foreground px-5 font-semibold text-primary"
          aria-disabled={busy} onClick={() => { if (!busy) void send(); }}
        >
          {busy && <Spinner size={16} />}{busy ? "Sending" : t("sync.now")}
        </button>
      )}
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

function PinGate({ session, onUnlock }: { session: Session; onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <div className="arrive flex min-h-dvh flex-1 flex-col">
      <div className="flex justify-center border-b border-border py-3.5">
        <span className="inline-flex h-11 items-center rounded-full border border-foreground pl-3 pr-[18px]"><Logo size={20} /></span>
      </div>
      <form
        className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await checkPin(pin, session.userId)) onUnlock();
          else { setBad(true); setPin(""); }
        }}
      >
        {/* Dry coffee in a woven basket, cut to a circle: the lock is the one app screen with open ground on every
            window. Decoration, so its alt is empty. Left out on a short window, where the keyboard needs the room. */}
        <Photo id="basket" alt="" sizes="112px" className="empty-photo lock-photo" />
        <Label>{session.fullName}. {session.orgName}</Label>
        <h1 className="text-[44px] leading-none">Enter your PIN</h1>
        <Input
          autoFocus inputMode="numeric" pattern="[0-9]*" type="password" maxLength={6} aria-label="PIN"
          className="font-mono text-xl tracking-[0.4em]"
          aria-invalid={bad} value={pin} onChange={(e) => { setPin(e.target.value); setBad(false); }}
        />
        {bad && <p role="alert" className="font-medium text-refused">That PIN is not right. Try again.</p>}
        <Button variant="primary" type="submit">Unlock</Button>
        <Button variant="ghost" type="button" onClick={() => clearSession()}>Sign out</Button>
      </form>
    </div>
  );
}

/**
 * The menu is a pop-up: it takes the centre and the rest dims.
 * Signing out with records still on the phone asks first, and the safe choice is the button.
 */
function Menu({
  open, onClose, session, more, sync, notes,
}: { open: boolean; onClose: () => void; session: Session; more: NavItem[]; sync: SyncState; notes: ReturnType<typeof useServerNotes> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { waiting, rejected } = useOutbox();
  const [asking, setAsking] = useState(false);
  const held = waiting + rejected;
  // The menu is drawn only after the session is read on the phone, so localStorage is there.
  const [sounds, setSoundsState] = useState(soundsOn);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => { setAsking(false); onClose(); };
  // Signing out swaps the screen too, so a half-filled form asks first (components/leave-guard.tsx).
  const signOut = () => { if (!askToLeave(clearSession)) clearSession(); };
  const linkCls = "flex min-h-12 items-center border-b border-current/25 font-medium no-underline hover:underline hover:underline-offset-4";

  return (
    <dialog
      ref={ref} className="pop" aria-label={asking ? "Sign out" : "Menu"}
      onClose={close}
      onClick={(e) => { if (e.target === ref.current) close(); }}
    >
      {asking ? (
        <div className="flex flex-col items-center gap-5 text-center">
          <Label>Before you sign out</Label>
          <h2 className="text-[32px] leading-[1.05] sm:text-[40px]">
            <span className="num">{held}</span> {held === 1 ? "record is" : "records are"} still on this phone.
          </h2>
          <p>They stay here and send when you sign in again. Nobody else can send them.</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              autoFocus
              className="inline-flex min-h-12 items-center rounded-md bg-primary-foreground px-6 font-semibold text-primary"
              onClick={close}
            >
              Stay signed in
            </button>
            <button className="min-h-12 px-2 underline underline-offset-4 hover:no-underline" onClick={signOut}>
              Sign out anyway
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <SyncPart sync={sync} />
          <NotesPart {...notes} />
          <div className="flex flex-col gap-1 border-t border-current/25 pt-5">
            <Label>{session.orgName}</Label>
            <h2 className="text-[32px] leading-[1.05]">{session.fullName}</h2>
          </div>
          <nav aria-label="More" className="flex flex-col border-t border-current/25">
            {more.map((n) => (
              <Link key={n.href} href={n.href} className={linkCls} onClick={close}>
                {t(`nav.${n.key}` as StringKey)}
              </Link>
            ))}
            {/* A saved receipt can end with one short thud. Off unless the clerk turns it on here. */}
            <button
              type="button" role="switch" aria-checked={sounds}
              className={clsx(linkCls, "justify-between text-left")}
              onClick={() => { setSounds(!sounds); setSoundsState(!sounds); }}
            >
              Sound when a receipt is saved <span className="font-mono text-sm uppercase tracking-[0.06em]">{sounds ? "On" : "Off"}</span>
            </button>
            <button
              className={clsx(linkCls, "text-left")}
              onClick={() => { if (held > 0) setAsking(true); else signOut(); }}
            >
              Sign out
            </button>
          </nav>
          <button className="min-h-11 self-start underline underline-offset-4 hover:no-underline" onClick={close}>Close the menu</button>
        </div>
      )}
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
        return (
          // aria-label, because a shut name has no width and the browser then leaves it out of the link's name.
          <Link
            key={it.key} href={it.href} style={{ order: slots[i] }} aria-label={it.label}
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
  const sync = useSyncState();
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
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-end gap-3 px-3 pt-2.5 sm:px-5 sm:pt-3">
        <TopChip session={session} sync={sync} notes={notes.notes.length} onOpen={() => setMenu(true)} />
      </header>
      <PassingNote />

      <main id="main" tabIndex={-1} className="shell-main flex min-h-0 flex-1 flex-col overflow-auto outline-none">{children}</main>

      {/*
        The dock: navigation sits at the bottom centre, under the thumb. It is a dial of five places: two
        links, home, two links, and the page you are on sits in the middle (see Dock above). A page that is
        not in the dock leaves home in the middle. It floats over the page instead of taking a whole row: the
        page runs to the bottom of the window and keeps --dock-space clear at its end, so nothing is ever
        hidden behind the dock. It is an espresso pill in both modes. On a phone it keeps 8 px from the sides
        of the window, not 12: home with two long words beside it needs that room for every place to stay a
        finger wide.
      */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-2 pb-3 sm:px-3 sm:pb-4">
        <Dock items={ring} selected={dial.index} current={dial.current} />
      </div>

      <Menu open={menu} onClose={() => setMenu(false)} session={session} more={more} sync={sync} notes={notes} />
      {/* After the menu, so the question lies over it when both are open. */}
      <LeaveDialog />
    </div>
    </>
  );
}
