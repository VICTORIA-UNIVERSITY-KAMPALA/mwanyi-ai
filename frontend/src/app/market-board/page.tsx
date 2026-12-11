"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell, useSession } from "@/components/app-shell";
import { Hub, Label, Panel, StateTag } from "@/components/hub";
import { Logo } from "@/components/logo";
import { Photo } from "@/components/photo";
import { api } from "@/lib/api";
import { db } from "@/lib/db";
import { priceFromWire } from "@/lib/sync";
import type { PriceRow } from "@/lib/types";

type CoffeeType = PriceRow["coffeeType"];

// Kiboko comes first because it is what most farmers sell at the farm gate.
const ORDER: CoffeeType[] = ["kiboko", "faq", "arabica_parchment"];

const NAME: Record<CoffeeType, { short: string; long: string }> = {
  kiboko: { short: "Kiboko", long: "Kiboko, dry cherry" },
  faq: { short: "FAQ", long: "FAQ, hulled Robusta" },
  arabica_parchment: { short: "Arabica", long: "Arabica parchment" },
};

const UGX = new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 });

// A price from today or yesterday is current. Anything older is shown as waiting for a new one.
const FRESH_DAYS = 1;

/**
 * Whole days between the price date and today on this phone. Null when the date cannot be read.
 * The value is negative when the date is ahead of this phone, which happens when the phone clock is wrong.
 */
function daysOld(validDate: string): number | null {
  const [y, m, d] = validDate.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - Date.UTC(y, m - 1, d)) / 86_400_000);
}

const isOld = (days: number | null) => days === null || days > FRESH_DAYS;

/** The age in words. Null for a date ahead of this phone, so only the date itself is shown and no age is claimed. */
function ageWords(days: number | null): string | null {
  if (days === null) return "Date not known";
  if (days < 0) return null;
  if (days === 0) return "Published today";
  if (days === 1) return "From yesterday";
  return `${days} days old`;
}

const place = (r: PriceRow) => r.district || "";

/** The price to show for one coffee type: the national one if there is one, and always the newest. */
function pick(rows: PriceRow[], type: CoffeeType): PriceRow | null {
  const mine = rows.filter((r) => r.coffeeType === type);
  if (mine.length === 0) return null;
  const national = mine.filter((r) => !r.district);
  return (national.length ? national : mine).reduce((a, b) => (b.validDate > a.validDate ? b : a));
}

/** A price range. The two figures can break onto two lines, so a narrow panel never clips a digit. */
function Range({ min, max, className }: { min: number; max: number; className?: string }) {
  if (min === max) return <span className="whitespace-nowrap">{UGX.format(min)}</span>;
  return (
    <span className={clsx("inline-flex flex-wrap items-baseline gap-x-[0.3em]", className)}>
      <span className="whitespace-nowrap">{UGX.format(min)}</span>
      <span className="whitespace-nowrap">
        <span className="font-sans text-[max(12px,0.42em)] font-medium tracking-normal">to</span> {UGX.format(max)}
      </span>
    </span>
  );
}

/** A grey block that holds the place of a figure that has not arrived. It works on any ground. */
function Holding({ className }: { className?: string }) {
  return <span aria-hidden="true" className={clsx("inline-block bg-current opacity-15", className)} />;
}

// On a phone the figure is small enough for a range to stay on one line, so the date below it is not cut off.
const sideFigure = "num font-mono text-[16px] font-medium leading-tight tracking-tight sm:text-[26px]";

/** One of the other coffee types, in a side panel. */
function TypePanel({ type, rows, end = false }: { type: CoffeeType; rows: PriceRow[] | null; end?: boolean }) {
  const row = rows ? pick(rows, type) : null;
  const days = row ? daysOld(row.validDate) : null;
  const old = row !== null && isOld(days);
  const words = ageWords(days);
  return (
    // A phone panel is short, so its three lines sit closer together there.
    <Panel end={end} tone={old ? "attention" : "default"} className="max-sm:gap-1">
      <Label className={old ? "!text-waiting" : undefined}>
        {NAME[type].short}{row?.district ? `, ${row.district}` : ""}
        {/* The unit is spoken but not drawn on a phone, where it would push the label onto a second line. */}
        <span className="max-sm:sr-only">, UGX per kg</span>
      </Label>
      <h2 className={`${sideFigure} !font-mono`}>
        <span className="sr-only">{NAME[type].long}: </span>
        {rows === null ? <Holding className="h-7 w-28" />
          : row ? <Range min={row.priceMinUgxPerKg} max={row.priceMaxUgxPerKg} className={end ? "justify-end" : undefined} />
          : <span className="font-sans text-[17px] font-semibold tracking-normal">No price yet</span>}
      </h2>
      <div className={clsx("flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 sm:gap-y-1.5", end && "justify-end")}>
        {row && words && (old
          ? <StateTag state="waiting">{words}</StateTag>
          : <span className="text-sm">{words}</span>)}
        {/* Each coffee can have its own date, so the date is printed here and not only in the centre. */}
        {row && days !== null && (
          <span className="num font-mono text-[12px] leading-none sm:text-sm sm:leading-normal">{row.validDate.slice(0, 10)}</span>
        )}
      </div>
    </Panel>
  );
}

/**
 * Public price board. No sign-in, no buyer names: a farmer sees indicative national
 * prices with their source and date, and nothing about which organization buys where.
 * The last prices seen are kept on the device so the page still opens offline.
 * One page: the price most farmers need in the centre, the other coffees and the source around it.
 * A signed-in person reaches this page from the navigation, so for them it is drawn inside the app
 * frame like every other screen. Everyone else gets the public frame: the cream ground, with the logo at the top left.
 */
export default function MarketBoardPage() {
  const [rows, setRows] = useState<PriceRow[] | null>(null);
  const [stale, setStale] = useState(false);
  // Undefined until the browser has read the saved session, and null when nobody is signed in.
  const session = useSession();

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await api<Parameters<typeof priceFromWire>[0][]>("/v1/market/prices", { auth: false });
        const prices = res.map(priceFromWire);
        await db().prices.clear();
        await db().prices.bulkPut(prices);
        if (live) setRows(prices);
      } catch {
        const cachedRows = await db().prices.toArray();
        if (live) { setRows(cachedRows); setStale(true); }
      }
    })();
    return () => { live = false; };
  }, []);

  const loading = rows === null;

  // The centre takes the first coffee that has a price, so the page never leads with an empty figure.
  const headType = ORDER.find((t) => rows && pick(rows, t)) ?? ORDER[0];
  const head = rows ? pick(rows, headType) : null;
  const others = ORDER.filter((t) => t !== headType);

  const headDays = head ? daysOld(head.validDate) : null;
  const headOld = head !== null && isOld(headDays);
  const headWords = ageWords(headDays);

  // District prices, the newest one for each district and coffee, in a list that scrolls in its panel.
  const newest = new Map<string, PriceRow>();
  for (const r of rows ?? []) {
    if (!r.district) continue;
    const key = `${r.district}|${r.coffeeType}`;
    const seen = newest.get(key);
    if (!seen || r.validDate > seen.validDate) newest.set(key, r);
  }
  const districts = [...newest.values()].sort(
    (a, b) => place(a).localeCompare(place(b)) || ORDER.indexOf(a.coffeeType) - ORDER.indexOf(b.coffeeType),
  );

  const none = !loading && head === null;
  const problem = stale || none || headOld;
  const status = loading ? "Loading prices"
    : stale && none ? "Could not get prices, and none are saved on this phone yet. Try again when you have a network."
    : stale ? "Could not get new prices. These are the last ones saved on this phone."
    : none ? "No prices have been published yet."
    : headOld && headDays === null ? "The date of the newest price is not known. A new one has not been published."
    : headOld ? `The newest price is ${headDays} days old. A new one has not been published.`
    : "These are the newest prices.";

  // The app frame is scaled as a whole from a fixed drawing size, so the figure has a fixed size there.
  // The public frame is not scaled, so there the figure follows the width of the window.
  const headSize = session
    ? "text-[40px] sm:text-[58px]"
    : "text-[clamp(34px,10.5vw,44px)] sm:text-[clamp(30px,4.6vw,76px)]";

  // The five panels are built once and placed in whichever frame applies, so the two can never drift apart.
  const board = (
    <Hub>
      <title>Prices | Mwanyi Ai</title>
      <Panel centre tone="priority" className="items-center justify-center gap-2.5 text-center sm:gap-3.5">
        {/* Where the price comes from: the hills near Sipi Falls in Kapchorwa, cut on a slant into the panel's edge.
            The frame is scaled up to 1.5 times on a tablet, so sizes asks for more than the drawn width. */}
        <Photo id="hills" sizes="(min-width: 960px) 500px, 120px" className="panel-photo" fit />
        <Label>{NAME[headType].long}{head?.district ? `, ${head.district}` : ""}. UGX per kg</Label>
        <h1 className="text-[28px] leading-[1.05] sm:text-[36px]">Coffee prices</h1>

        {loading && <Holding className="h-11 w-56 max-w-full sm:h-16" />}
        {/* The real figure is drawn at once. A price never counts up, because every step on the way is a false price. */}
        {head && (
          <p className={clsx("num font-mono font-medium leading-none tracking-tight", headSize)}>
            <Range min={head.priceMinUgxPerKg} max={head.priceMaxUgxPerKg} className="justify-center gap-y-1.5" />
          </p>
        )}
        {none && <p className="text-[22px] font-semibold leading-tight">No price yet</p>}

        {head && (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
            {headWords && <StateTag state={headOld ? "waiting" : "neutral"}>{headWords}</StateTag>}
            {headDays !== null && <span className="num font-mono text-sm">{head.validDate.slice(0, 10)}</span>}
          </div>
        )}
        {none && <StateTag state="waiting">Waiting for a price</StateTag>}

        <p className="max-w-[36ch] text-sm sm:text-base">
          This price is only a guide. Your buyer&apos;s price depends on quality and moisture, and may be different.
        </p>
      </Panel>

      <TypePanel type={others[0]} rows={rows} />
      <TypePanel type={others[1]} rows={rows} end />

      <Panel className="!justify-start">
        <div className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
          {/* The title is smaller on a phone and the count is spoken only, so the list keeps the height. */}
          <h2 className="text-[20px] leading-[1.05] sm:text-[28px]">By district</h2>
          {districts.length > 0 && (
            <Label className="max-sm:sr-only">
              <span className="num">{districts.length}</span> {districts.length === 1 ? "price" : "prices"}
            </Label>
          )}
        </div>
        {loading && (
          <div aria-hidden="true" className="flex w-full flex-col gap-px">
            <Holding className="h-9 w-full" /><Holding className="h-9 w-full" />
          </div>
        )}
        {!loading && districts.length === 0 && (
          <p className="text-sm">{none ? "No district prices yet." : "One price for the whole country. No district prices yet."}</p>
        )}
        {districts.length > 0 && (
          // The list scrolls inside the panel, never the page. The rows open nothing, so the
          // region itself takes focus and a keyboard can scroll it. The margin clears the panel number.
          <div role="region" aria-label="Prices by district" tabIndex={0} className="mb-5 min-h-0 w-full flex-1 overflow-y-auto border-t border-border">
            <ul className="flex flex-col">
              {districts.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-border py-1.5 text-sm leading-tight sm:py-2 sm:leading-normal">
                  <span><span className="font-semibold">{r.district}</span>, {NAME[r.coffeeType].short}</span>
                  <span className="num font-mono">
                    <Range min={r.priceMinUgxPerKg} max={r.priceMaxUgxPerKg} />
                    <span className="ml-2 text-[12px] text-muted-foreground">{r.validDate.slice(0, 10)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>

      <Panel end tone={!loading && problem ? "attention" : "default"}>
        <Label className={!loading && problem ? "!text-waiting" : undefined}>Source</Label>
        <h2 className="break-words !font-sans text-[17px] font-semibold leading-snug">
          {loading ? <Holding className="h-6 w-24" /> : head ? head.source : "No source yet"}
        </h2>
        {/* Always on the page, so a screen reader hears it when the prices arrive or cannot be fetched. */}
        <p role="status" className="text-sm">{status}</p>
      </Panel>
    </Hub>
  );

  // Only a real session gets the app frame. With no session the app frame would send the person to sign-in,
  // and this page is public. While the session is still being read the public frame is drawn.
  if (session) return <AppShell>{board}</AppShell>;

  return (
    // The public frame is the cream ground with no bar, like the landing page: logo top left, one plain link.
    <div className="flex h-dvh min-h-0 flex-none flex-col overflow-hidden text-foreground">
      <header className="flex h-16 shrink-0 items-center justify-between gap-4 px-6 sm:px-10">
        <Link href="/" aria-label="Mwanyi Ai, home" className="inline-flex min-h-11 items-center no-underline">
          <Logo size={24} />
        </Link>
        <Link href="/login" className="inline-flex min-h-11 items-center font-medium no-underline underline-offset-8 hover:underline">
          Sign in
        </Link>
      </header>
      <main className="flex min-h-0 flex-1 flex-col">{board}</main>
    </div>
  );
}
