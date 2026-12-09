"use client";

import clsx from "clsx";
import { useLiveQuery } from "dexie-react-hooks";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { Ticks, useCountUp } from "@/components/evidence";
import { Label, StateGlyph, type State } from "@/components/hub";
import { CoffeeBranch } from "@/components/illustrations";
import { db } from "@/lib/db";
import { isRejected } from "@/lib/sync";

const DAY = new Intl.DateTimeFormat("en-UG", { weekday: "short", day: "numeric", month: "short" });

/** Where each knot of cherries sits on the branch drawing (its viewBox is 320 by 200), as a share of the drawing. */
const KNOTS = [
  { x: 63 / 320, y: 137 / 200, side: "below" },
  { x: 127 / 320, y: 101 / 200, side: "above" },
  { x: 204 / 320, y: 89 / 200, side: "below" },
  { x: 253 / 320, y: 94 / 200, side: "above" },
] as const;

const SPRING = { type: "spring", stiffness: 380, damping: 26 } as const;

const WIDE = "(min-width: 640px)";
/** True on a window as wide as the sm breakpoint. False on the server and on the first paint of a phone. */
function useWide(): boolean {
  return useSyncExternalStore(
    (on) => { const m = matchMedia(WIDE); m.addEventListener("change", on); return () => m.removeEventListener("change", on); },
    () => matchMedia(WIDE).matches,
    () => false,
  );
}

/**
 * Field home. One open scene, no panels: today's weight stands on the ground, the branch crosses the page,
 * and each place to go hangs on the branch at a knot of cherries. Buy is the one filled shape.
 * Everything here reads from the phone, so it works with no network.
 */
export default function FieldHome() {
  const today = useLiveQuery(async () => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    return db().receipts.where("recordedOfflineAt").aboveOrEqual(start.toISOString()).toArray();
  }, []);
  const farmers = useLiveQuery(() => db().farmers.count(), []);
  const photosWaiting = useLiveQuery(
    async () => (await db().plantingSessions.toArray()).filter((p) => p.detectedCondition === undefined).length, []);
  const ops = useLiveQuery(() => db().outbox.toArray(), []);
  const wide = useWide();

  const rejected = ops?.filter(isRejected).length ?? 0;
  const waiting = (ops?.length ?? 0) - rejected;
  const kg = today?.reduce((s, r) => s + r.netWeightKg, 0) ?? 0;
  const shownKg = useCountUp(kg).toFixed(1);
  const count = today?.length ?? 0;
  const last = count ? today![count - 1] : null;

  const sync: { state: State; text: string } =
    rejected > 0 ? { state: "refused", text: `${rejected} sent back` }
    : waiting > 0 ? { state: "waiting", text: `${waiting} waiting to send` }
    : { state: "proven", text: "All sent" };

  const hung: { key: string; node: ReactNode }[] = [
    { key: "farmers", node: <Hung href="/farmers" name="Farmers" note={`${farmers ?? 0} on this phone`} /> },
    { key: "plants", node: <Hung href="/planting" name="Plants" note={photosWaiting ? `${photosWaiting} waiting` : "Check a plant"} /> },
    { key: "prices", node: <Hung href="/market-board" name="Prices" note="Today's guide" /> },
  ];
  // What is still waiting to send is in the top bar of every screen. On a wide window there is room to
  // hang it on the branch too; on a phone it would only cover the cherries a second time.
  if (wide) hung.push({ key: "sync", node: <Hung name={sync.text} state={sync.state} /> });

  return (
    <MotionConfig reducedMotion="user">
      <div className="full relative flex min-h-0 flex-1 flex-col overflow-hidden px-5 pb-5 pt-2 sm:px-12 sm:pb-6">
        <title>Field home | Mwanyi Ai</title>
        <h1 className="sr-only">Field home</h1>

        {/* The branch, and what hangs on it. On a phone it takes the room between the top and today's weight,
            and runs a little past both edges, so the labels have space between the cherries. */}
        <div className="flex min-h-0 flex-1 items-center justify-center sm:contents">
        <div className="relative -mx-[8%] aspect-[320/200] w-[116%] max-w-[520px] shrink-0 sm:absolute sm:right-[1%] sm:top-[2%] sm:mx-0 sm:w-[64%] sm:max-w-none">
          <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.28, ease: "easeOut" }}>
            <CoffeeBranch className="size-full text-foreground" />
          </motion.div>
          {hung.map((h, i) => (
            <div
              key={h.key}
              className={clsx("absolute w-max -translate-x-1/2", KNOTS[i].side === "above" ? "-translate-y-[135%]" : "translate-y-[45%]")}
              style={{ left: `${KNOTS[i].x * 100}%`, top: `${KNOTS[i].y * 100}%` }}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.6, y: KNOTS[i].side === "above" ? 10 : -10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ ...SPRING, delay: 0.35 + i * 0.09 }}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.96 }}
              >
                {h.node}
              </motion.div>
            </div>
          ))}
        </div>
        </div>

        {/* Today, standing on the ground, and the one thing to do. */}
        <div className="relative flex sm:mt-auto flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-10">
          <motion.div
            className="relative flex flex-col gap-1.5"
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: "easeOut" }}
          >
            {/* A sack of roasted coffee spilling over, the plant behind: what the day's buying turns into.
                No box: its edges melt into the ground. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser */}
            <img
              src="/images/beans-sack.webp" alt="" width={736} height={1104} decoding="async"
              className="field-photo"
            />
            <Label>{DAY.format(new Date())}. <span className="num">{count}</span> {count === 1 ? "receipt" : "receipts"} today</Label>
            <p className="num font-display leading-[0.86]">
              <span className="text-[clamp(84px,25vw,124px)] sm:text-[clamp(132px,15vw,230px)]">{shownKg}</span>
              <span className="ml-2 text-2xl text-muted-foreground sm:text-4xl">kg</span>
            </p>
            <div className="flex min-h-9 items-end gap-4">
              <Ticks values={today?.map((r) => r.netWeightKg) ?? []} />
              <span className="text-muted-foreground">
                {last
                  ? <>Last: <span className="num font-mono">{last.receiptCode}</span>, <span className="num font-mono">{last.netWeightKg.toFixed(1)} kg</span></>
                  : "Nothing bought yet today"}
              </span>
            </div>
          </motion.div>

          <motion.div
            className="shrink-0"
            initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...SPRING, delay: 0.15 }}
            whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
          >
            <Link
              href="/intake"
              className="flex h-[72px] items-center justify-between gap-6 rounded-(--radius-panel) bg-primary pl-7 pr-2.5 font-display text-[30px] text-primary-foreground no-underline hover:bg-primary-hover sm:h-24 sm:pl-11 sm:pr-3.5 sm:text-[44px]"
            >
              Buy coffee
              <span aria-hidden="true" className="flex size-[52px] items-center justify-center rounded-md bg-primary-foreground text-primary sm:size-[68px]">
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M11 3v16M3 11h16" />
                </svg>
              </span>
            </Link>
          </motion.div>
        </div>
      </div>
    </MotionConfig>
  );
}

const STATE_LINE: Record<State, string> = {
  proven: "border-proven text-proven",
  waiting: "border-dashed border-waiting text-waiting",
  refused: "border-dashed border-refused text-refused",
  neutral: "border-foreground",
};

/** One thing hanging on the branch: a solid pill, so the drawing behind it never runs through the words. */
function Hung({ href, name, note, state }: { href?: string; name: string; note?: string; state?: State }) {
  const cls = clsx(
    "flex min-h-11 items-center gap-2 whitespace-nowrap rounded-md border bg-card px-4 text-[15px] font-semibold text-foreground no-underline sm:min-h-12 sm:px-5 sm:text-base",
    state ? STATE_LINE[state] : "border-foreground hover:bg-accent",
  );
  const body = (
    <>
      {state && <StateGlyph state={state} />}
      {name}
      {note && <span className="num hidden font-mono text-[12px] font-medium text-muted-foreground sm:inline">{note}</span>}
    </>
  );
  return href
    ? <Link href={href} className={cls} aria-label={note ? `${name}, ${note}` : name}>{body}</Link>
    : <p role="status" className={cls}>{body}</p>;
}
