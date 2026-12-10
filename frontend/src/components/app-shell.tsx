"use client";

import { Logo } from "@/components/logo";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import clsx from "clsx";
import { db, requestPersistence } from "@/lib/db";
import { t, type StringKey } from "@/lib/i18n";
import { checkPin, clearSession, getStoredSession, hasPin, hubFor, isExpired, isLocked, shellNavFor, type NavItem } from "@/lib/session";
import { SYNC_WARNINGS, isRejected, startAutoSync, syncNow } from "@/lib/sync";
import type { Session } from "@/lib/types";
import { Label, StateGlyph, type State } from "./hub";
import { handover, SplashVeil } from "./splash";
import { Button, Input } from "./ui";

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

/** Always visible. A word and a shape, never colour alone. */
function SyncStatus({ className }: { className?: string }) {
  const online = useOnline();
  const { waiting, rejected } = useOutbox();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const signedOut = !!session && isExpired(session);

  let text: string;
  let state: State;
  if (online && signedOut) {
    // The records stay on the phone. They go as soon as the agent signs in again.
    return (
      <div className={clsx("flex min-w-0 items-center gap-2 text-[13px] font-medium", SYNC_TEXT.waiting, className)} aria-live="polite">
        <StateGlyph state="waiting" />
        <span className="num truncate">{waiting ? `${waiting} ${t("sync.waiting")}. ` : ""}Sign in again to send.</span>
        <Link href="/login" className="min-h-11 shrink-0 px-1 leading-[44px] underline underline-offset-4 hover:no-underline">Sign in</Link>
      </div>
    );
  }
  if (!online) { text = waiting ? `${waiting} ${t("sync.waiting")}. No network.` : "No network. Saved on this phone."; state = "waiting"; }
  else if (rejected) { text = `${rejected} ${t("sync.rejected")}`; state = "refused"; }
  else if (waiting) { text = `${waiting} ${t("sync.waiting")}`; state = "waiting"; }
  else { text = t("sync.allSent"); state = "proven"; }

  return (
    <div className={clsx("flex min-w-0 items-center gap-2 text-[13px] font-medium", SYNC_TEXT[state], className)} aria-live="polite">
      <StateGlyph state={state} />
      <span className="num truncate">{text}</span>
      {online && waiting > 0 && (
        <button
          className="min-h-11 shrink-0 px-1 underline underline-offset-4 hover:no-underline"
          disabled={busy}
          onClick={async () => { setBusy(true); await syncNow(); setBusy(false); }}
        >
          {busy ? "Sending" : t("sync.now")}
        </button>
      )}
    </div>
  );
}

/**
 * What the server changed or noted while syncing, such as a receipt code it had to renumber.
 * The agent may have told a farmer the old code, so this stays until it is read and dismissed.
 */
function SyncWarnings() {
  const warnings = useLiveQuery(async () => ((await db().meta.get(SYNC_WARNINGS))?.value as string[] | undefined) ?? [], []);
  if (!warnings?.length) return null;
  return (
    // It sits under the two top chips, never under them: a solid card with a dashed ochre edge, the look of
    // "waiting, needs a look". While it shows, the screen below gives up the chips' room (globals.css, ".sync-warn").
    <div role="status" className="sync-warn mx-3 flex shrink-0 items-start justify-between gap-3 rounded-md border border-dashed border-waiting bg-warning-subtle py-1.5 pl-3 pr-1.5 text-[14px] leading-snug text-warning-on-subtle sm:mx-5">
      <ul className="flex min-w-0 flex-col gap-1 py-1.5">
        {warnings.map((w, i) => <li key={`${i}-${w}`}>{w}</li>)}
      </ul>
      <button
        className="min-h-11 shrink-0 px-1 font-medium underline underline-offset-4 hover:no-underline"
        onClick={() => void db().meta.delete(SYNC_WARNINGS)}
      >
        Dismiss
      </button>
    </div>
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
  open, onClose, session, more,
}: { open: boolean; onClose: () => void; session: Session; more: NavItem[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { waiting, rejected } = useOutbox();
  const [asking, setAsking] = useState(false);
  const held = waiting + rejected;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => { setAsking(false); onClose(); };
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
            <button className="min-h-12 px-2 underline underline-offset-4 hover:no-underline" onClick={() => clearSession()}>
              Sign out anyway
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <Label>{session.orgName}</Label>
            <h2 className="text-[32px] leading-[1.05]">{session.fullName}</h2>
          </div>
          <nav aria-label="More" className="flex flex-col border-t border-current/25">
            {more.map((n) => (
              <Link key={n.href} href={n.href} className={linkCls} onClick={close}>
                {t(`nav.${n.key}` as StringKey)}
              </Link>
            ))}
            <button
              className={clsx(linkCls, "text-left")}
              onClick={() => { if (held > 0) setAsking(true); else clearSession(); }}
            >
              Sign out
            </button>
          </nav>
          <button className="min-h-11 self-start underline underline-offset-4 hover:no-underline" onClick={close}>Close</button>
        </div>
      )}
    </dialog>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [unlocked, setUnlocked] = useState(false);
  const [menu, setMenu] = useState(false);
  useFitScale();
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
  const current = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const navLink = (n: NavItem) => (
    <Link
      key={n.href} href={n.href} aria-current={current(n.href) ? "page" : undefined}
      className={clsx(
        "inline-flex min-h-12 min-w-11 items-center justify-center whitespace-nowrap no-underline hover:underline hover:underline-offset-8",
        current(n.href) && "font-bold underline decoration-proven decoration-2 underline-offset-8",
      )}
    >
      {t(`nav.${n.key}` as StringKey)}
    </Link>
  );

  return (
    <>
    {veil}
    <div className="arrive fit relative flex h-dvh min-h-0 flex-none flex-col overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-10 focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground">
        Skip to the page
      </a>
      {/* No bar across the top: two small chips float in the corners, like the dock below.
          What is still on this phone at the left, the person and the menu at the right. */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-3 pt-2.5 sm:px-5 sm:pt-3">
        <SyncStatus className="top-chip pointer-events-auto" />
        <button
          className="top-chip pointer-events-auto max-w-56 shrink-0 gap-2 pl-1.5 text-[13px] font-medium hover:bg-foreground/5"
          aria-haspopup="dialog" aria-label={`Menu, ${session.fullName}`} onClick={() => setMenu(true)}
        >
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground font-mono text-[11px] text-background">
            {session.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
          </span>
          <span className="truncate">{session.fullName}</span>
        </button>
      </header>
      <SyncWarnings />

      <main id="main" tabIndex={-1} className="shell-main flex min-h-0 flex-1 flex-col overflow-auto outline-none">{children}</main>

      {/*
        The dock: navigation sits at the bottom centre, under the thumb. Two links on each side of the name,
        which leads home. It floats over the page instead of taking a whole row: the page runs to the bottom
        of the window and keeps --dock-space clear at its end, so nothing is ever hidden behind the dock.
        It is an espresso pill in both modes.
      */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-3 sm:pb-4">
        <div className="pointer-events-auto dark dock grid w-full max-w-[560px] grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-full bg-background px-2 py-2 text-sm font-medium text-foreground sm:gap-5 sm:px-5 sm:text-[15px]">
          <nav aria-label="Main, first half" className="flex min-w-0 items-center justify-around gap-2">
            {left.map(navLink)}
          </nav>
          <Link
            href={hubFor(session.role)} aria-label="Mwanyi AI, home"
            aria-current={current(hubFor(session.role)) ? "page" : undefined}
            className="inline-flex h-12 items-center rounded-full bg-foreground pl-2.5 pr-3.5 text-background no-underline [--proven:#17695c] sm:h-12 sm:pl-3.5 sm:pr-5"
          >
            <span className="sm:hidden"><Logo size={16} /></span>
            <span className="hidden sm:inline-flex"><Logo size={20} /></span>
          </Link>
          <nav aria-label="Main, second half" className="flex min-w-0 items-center justify-around gap-2">
            {right.map(navLink)}
          </nav>
        </div>
      </div>

      <Menu open={menu} onClose={() => setMenu(false)} session={session} more={more} />
    </div>
    </>
  );
}
