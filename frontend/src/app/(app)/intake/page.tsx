"use client";

import { stampLanded } from "@/lib/stamp";
import { useSettle } from "@/components/settle";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useSession } from "@/components/app-shell";
import { PlotShape, fmtCoord, plotAnchor } from "@/components/evidence";
import { DrawnCheck, Spinner, announce, checkSeen } from "@/components/feedback";
import Link from "next/link";
import { Hub, Label, Panel, StateTag } from "@/components/hub";
import { useLeaveGuard } from "@/components/leave-guard";
import { Button, Chips, Field, Input, Select } from "@/components/ui";
import { comboKey, findFarmers } from "@/lib/combobox";
import { db, saveAndQueue, storePhoto } from "@/lib/db";
import { fill, t } from "@/lib/i18n";
import {
  FORM_LABEL, GRADE_LABEL, fmtKg, fmtUgx, intakeFieldErrors, likelyStream, receiptCode, totalUgx,
  type IntakeField,
} from "@/lib/receipt";
import { syncNow } from "@/lib/sync";
import type { CoffeeForm, Grade, Receipt, Stream } from "@/lib/types";
import { uuidv7 } from "@/lib/uuid";

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
const FIELD_ORDER: IntakeField[] = ["gross", "net", "reason", "moisture", "price"];
/** How many farmers the list under the field shows. With more, a line says so and asks for more letters. */
const FARMER_ROWS = 5;
const optId = (id: string) => `farmer-opt-${id}`;

function StreamTag({ stream }: { stream: Stream }) {
  return stream === "eudr_segregated"
    ? <StateTag state="proven">EU segregated</StateTag>
    : <StateTag state="neutral">Conventional</StateTag>;
}

/**
 * First-mile buying. Everything on this screen works with no network.
 * The clerk's grade sets the price and is the record. The SMS receipt and the AI defect
 * scan happen on the server after this record syncs.
 *
 * Three states, each one full page: find the farmer, fill the six panels, show the receipt.
 * The form does not animate: it is used hundreds of times a day. Only the save moment moves: the check on Save, the slip printing, the stamp.
 */
export default function IntakePage() {
  const settle = useSettle<HTMLUListElement>();
  const session = useSession();
  const [query, setQuery] = useState("");
  const [farmerId, setFarmerId] = useState<string | null>(null);
  // The farmer field is a combobox: the arrow keys mark a row of the list while the focus stays in the field.
  const [active, setActive] = useState(-1);
  // Escape closed the list for what is typed now. Typing again shows it.
  const [shut, setShut] = useState(false);
  // The farmer the plot below was chosen for. A plot must never pass to another farmer's receipt.
  const plotOf = useRef<string | null>(null);
  const [plotId, setPlotId] = useState("");
  const [form, setForm] = useState<CoffeeForm>("red_cherry");
  const [gross, setGross] = useState("");
  const [net, setNet] = useState("");
  const [reason, setReason] = useState("");
  const [moisture, setMoisture] = useState("");
  const [grade, setGrade] = useState<Grade>("faq");
  const [price, setPrice] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [errors, setErrors] = useState<Partial<Record<IntakeField, string>>>({});
  const [saved, setSaved] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  // The receipt is stored: the check on the Save button draws, then the receipt arrives.
  const [done, setDone] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // A ref, not state: a second tap in the same frame must see the lock before React re-renders.
  const saving = useRef(false);

  // Every farmer on this phone, read once and kept in step by Dexie. The list is filtered as the clerk types,
  // with no wait, so the rows on the screen always belong to the letters in the field. No network is used.
  const everyone = useLiveQuery(() => db().farmers.toArray(), []);
  const found = useMemo(() => findFarmers(everyone ?? [], query, FARMER_ROWS), [everyone, query]);
  const farmer = useLiveQuery(() => (farmerId ? db().farmers.get(farmerId) : undefined), [farmerId]);
  const plots = useLiveQuery(() => (farmerId ? db().plots.where("farmerId").equals(farmerId).toArray() : []), [farmerId]);
  const consent = useLiveQuery(async () => {
    if (!farmerId) return false;
    return (await db().consents.where("farmerId").equals(farmerId).toArray()).some((c) => c.granted);
  }, [farmerId]);
  const today = useLiveQuery(async () => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    return (await db().receipts.where("recordedOfflineAt").aboveOrEqual(start.toISOString()).toArray()).reverse();
  }, []);

  const plot = plots?.find((p) => p.id === plotId) ?? null;
  const stream = likelyStream(plot, !!consent);
  const netKg = num(net), unit = num(price);
  const total = useMemo(() => (netKg > 0 && unit >= 0 ? totalUgx(netKg, unit) : null), [netKg, unit]);

  const list = shut ? [] : found.rows;
  const open = list.length > 0;
  // The list can become shorter under a marked row.
  const act = active < list.length ? active : -1;
  const activeId = act >= 0 ? optId(list[act].id) : undefined;

  useEffect(() => {
    // Keep the marked row in view: first the list on the page (a short phone scrolls the page), then the row in the list.
    const row = activeId ? document.getElementById(activeId) : null;
    const box = row?.parentElement;
    if (!row || !box) return;
    box.scrollIntoView({ block: "nearest" });
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }, [activeId]);

  // Typed weights, a price or a photo are work that leaving would lose. The chips and the plot are one press
  // to set again, so they alone do not count. Once the receipt is stored nothing is lost.
  const dirty = !saved && !done && (!!photo || [gross, net, reason, moisture, price].some((v) => v.trim() !== ""));
  useLeaveGuard(dirty, t("leave.receipt.title"), t("leave.receipt.body"));

  function choose(id: string) {
    if (plotOf.current !== id) setPlotId("");
    plotOf.current = id;
    setFarmerId(id);
    setActive(-1);
  }

  function onFarmerKey(e: KeyboardEvent<HTMLInputElement>) {
    // A key that only finishes a letter on the phone keyboard is not a command.
    if (e.nativeEvent.isComposing) return;
    const move = comboKey(e.key, e.altKey, { count: found.rows.length, active, shut, hasText: query !== "" });
    if (!move) return;
    e.preventDefault();
    if (move.do === "mark") { setShut(false); setActive(move.index); }
    else if (move.do === "open") setShut(false);
    else if (move.do === "shut") { setShut(true); setActive(-1); }
    else if (move.do === "choose") choose(found.rows[move.index].id);
    else { setQuery(""); setShut(false); setActive(-1); }
  }

  async function save() {
    if (saving.current) return;
    const errs = intakeFieldErrors({
      grossKg: num(gross), netKg, moisturePct: moisture.trim() ? num(moisture) : null,
      deductionReason: reason, unitPriceUgx: price.trim() ? unit : null,
    });
    const first = FIELD_ORDER.find((k) => errs[k]);
    if (first) {
      setErrors(errs);
      // Put the clerk on the first field that needs fixing, not back at the top.
      requestAnimationFrame(() => document.getElementById(first)?.focus());
      return;
    }
    saving.current = true;
    setBusy(true);
    setSaveError(null);
    try {
      const r = await writeReceipt();
      // The receipt is on the phone. The check draws on the button, then the receipt takes the screen.
      // It is said aloud here, because the button that would say it is about to go.
      setDone(true);
      announce(`Receipt ${r.receiptCode} saved on this phone.`);
      await checkSeen();
      setSaved(r); setErrors({}); setDone(false);
    } catch {
      setSaveError("The receipt was not saved. Try again. If it keeps failing, the phone may be out of storage.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function writeReceipt(): Promise<Receipt> {
    const id = uuidv7();
    let photoBlobId: string | null = null;
    if (photo) { photoBlobId = id; await storePhoto(id, photo); }
    const r: Receipt = {
      id, receiptCode: receiptCode(session?.orgPrefix ?? "MWA"), farmerId: farmerId!, plotId: plotId || null,
      coffeeForm: form, grossWeightKg: num(gross), netWeightKg: netKg,
      deductionReason: reason.trim() || null, moisturePct: moisture.trim() ? num(moisture) : null,
      clerkGrade: grade, unitPriceUgx: price.trim() ? unit : null, totalPaidUgx: total,
      streamHint: stream, photoBlobId, recordedOfflineAt: new Date().toISOString(),
    };
    await saveAndQueue("receipt", r);
    void syncNow();
    return r;
  }

  function next() {
    setSaved(null); setFarmerId(null); setQuery(""); setPlotId(""); setGross(""); setNet("");
    setReason(""); setMoisture(""); setPrice(""); setPhoto(null); setErrors({}); setSaveError(null);
    setActive(-1); setShut(false); plotOf.current = null;
  }

  /** Marks a field as wrong and points the screen reader at its message. */
  const bad = (k: IntakeField) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {});
  const errorCount = Object.keys(errors).length;

  const big = "text-[30px] leading-[1.05] sm:text-[38px]";
  const figure = "num font-mono text-[21px] font-medium tracking-tight sm:text-[28px]";
  const todayKg = today?.reduce((s, r) => s + r.netWeightKg, 0) ?? 0;
  const todayCount = <><span className="num">{today?.length ?? 0}</span> {today?.length === 1 ? "receipt" : "receipts"}</>;

  /* ---- 3. The receipt ---- */
  if (saved) {
    const savedPlot = plots?.find((p) => p.id === saved.plotId) ?? null;
    return (
      <Hub>
        <title>Receipt saved | Mwanyi Ai</title>
        <Panel centre className="relative items-center justify-center gap-4 text-center">
          {/* The receipt comes out of a slot from the top like a printed slip, then the stamp lands on it. */}
          <span aria-hidden="true" className="rc-stamp" onAnimationStart={() => window.setTimeout(stampLanded, 180)}>
            <span className="font-mono text-[11px] tracking-[0.14em]">SAVED</span>
            <span className="num font-mono text-[10px]">{new Date(saved.recordedOfflineAt).toLocaleDateString("en-UG", { day: "2-digit", month: "short" })}</span>
          </span>
          <div className="rc-print flex flex-col items-center gap-4">
          <div className="flex items-center gap-3" role="status">
            <svg width="36" height="36" viewBox="0 0 52 52" fill="none" aria-hidden="true" className="text-proven">
              <circle cx="26" cy="26" r="25" stroke="currentColor" strokeWidth="1" />
              <path className="tick-draw" d="M15 27l8 8 15-17" pathLength={1} stroke="currentColor" strokeWidth="2.6" />
            </svg>
            <Label>Saved on this phone. Show this to the farmer</Label>
          </div>
          <h1 className="font-mono text-[44px] font-medium leading-none tracking-tight sm:text-[clamp(56px,7vw,104px)]">{saved.receiptCode}</h1>
          <p className="text-lg font-semibold">{farmer?.fullName}</p>
          <p>
            <span className="num font-mono">{fmtKg(saved.netWeightKg)}</span> {FORM_LABEL[saved.coffeeForm].toLowerCase()}. Grade {GRADE_LABEL[saved.clerkGrade]}
            {saved.deductionReason && <>. Deducted for: {saved.deductionReason}</>}
          </p>
          {saved.totalPaidUgx != null && (
            <p className="w-full max-w-sm border-t border-dashed border-foreground pt-3 font-mono text-[28px] font-medium sm:text-[40px]">
              <span className="num">{fmtUgx(saved.totalPaidUgx)}</span>
            </p>
          )}
          </div>
        </Panel>
        <Panel>
          <Label>This delivery</Label>
          <div className="flex items-center gap-3">
            {savedPlot && (
              <PlotShape
                geom={savedPlot.geom} size={56} draw label={`Outline of ${savedPlot.plotName || "the plot"}`}
                className={saved.streamHint === "eudr_segregated" ? "text-proven" : "text-muted-foreground"}
              />
            )}
            <StreamTag stream={saved.streamHint} />
          </div>
          <span className="text-muted-foreground">
            {saved.streamHint === "conventional" ? "Keep it apart from EU lots." : "Goes with EU coffee."}
          </span>
        </Panel>
        <Panel end>
          <Label>SMS</Label>
          <span>
            {farmer?.phone ? "Sent to the farmer when this phone has network." : "This farmer has no phone number, so no SMS will be sent."}
          </span>
        </Panel>
        <Panel>
          <Label>Today</Label>
          <span className={figure}>{fmtKg(todayKg)}</span>
          <span className="text-muted-foreground">{todayCount}</span>
        </Panel>
        <button type="button" autoFocus onClick={next} className="panel panel-priority items-end justify-center text-right">
          <span className={`font-display ${big}`}>Next farmer</span>
        </button>
      </Hub>
    );
  }

  /* ---- 1. Find the farmer ---- */
  if (!farmerId) {
    return (
      // On a phone the centre is never made shorter than what it holds, so no row of the list is cut off.
      // A very short phone scrolls the page instead. Tablets and wide windows keep the one-page frame: there
      // the list gives way and scrolls in itself.
      <Hub className="max-[639px]:min-h-min max-[639px]:grid-rows-[minmax(min-content,1fr)_auto_auto]">
        <title>Buy | Mwanyi Ai</title>
        <Panel centre className="justify-start gap-4">
          <Label>Buy. Step 1 of 2</Label>
          <h1 className="text-[40px] leading-none sm:text-[clamp(48px,5.4vw,80px)]">Who is selling?</h1>
          {/* A combobox with a list (WAI-ARIA 1.2): the focus stays in the field, the arrow keys mark a row,
              Enter takes it, Escape closes the list and then empties the field. The rules are in lib/combobox.ts. */}
          <Field label="Farmer" htmlFor="farmer" hint="Type a name or phone number.">
            <Input
              id="farmer" autoFocus value={query} autoComplete="off" spellCheck={false}
              role="combobox" aria-autocomplete="list" aria-expanded={open}
              aria-controls={open ? "farmer-list" : undefined} aria-activedescendant={activeId}
              aria-describedby="farmer-hint"
              onChange={(e) => { setQuery(e.target.value); setActive(-1); setShut(false); }}
              onKeyDown={onFarmerKey}
            />
          </Field>
          {open && (
            // The list lies in the page under the field, not in a floating box, and scrolls in itself.
            // On a phone it shows three and a half rows: the half row says there is more. On a tablet it takes
            // the room the panel has, and never less than a row and a half. When it is brought into view it
            // stops clear of the top chip and the dock.
            <ul
              ref={settle} id="farmer-list" role="listbox" aria-label="Farmers found"
              className="relative flex min-h-0 w-full scroll-mb-[var(--dock-space)] scroll-mt-[var(--top-space)] flex-col overflow-y-auto border-t border-border min-h-[4.5rem] max-[639px]:max-h-[10.5rem] max-[639px]:shrink-0"
            >
              {list.map((f, i) => (
                // The row itself is the option: a button inside an option is not allowed.
                <li
                  key={f.id} id={optId(f.id)} role="option" aria-selected={i === act}
                  // The press must not take the focus out of the field, or the phone keyboard would close.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(f.id)}
                  // Set in as far as the words typed in the field, so the names line up under them and the mark
                  // around a row, and the list's scroll bar, never touch a letter.
                  className="min-tap flex w-full shrink-0 cursor-pointer items-center justify-between gap-3 border-b border-border px-3 text-left hover:bg-accent"
                >
                  <span className="font-semibold">{f.fullName}</span>
                  <span className="num font-mono text-sm text-muted-foreground">{f.phone ?? "no phone"}</span>
                </li>
              ))}
            </ul>
          )}
          <div role="status" className="flex w-full flex-col items-start gap-2">
            {/* Said to a screen reader when the list changes. Shown to everyone only when the list was cut short. */}
            {open && (
              <p className={found.total > list.length ? "text-sm text-muted-foreground" : "sr-only"}>
                {found.total > list.length
                  ? fill(t("buy.found.more"), { total: found.total, n: list.length })
                  : list.length === 1 ? t("buy.found.one") : fill(t("buy.found.many"), { n: list.length })}
              </p>
            )}
            {everyone && found.ready && found.total === 0 && (
              <>
                <p className="text-muted-foreground">No farmer with that name or number on this phone.</p>
                <Link
                  href="/farmers/new"
                  className="inline-flex min-h-12 items-center rounded-md border border-foreground px-5 font-medium no-underline hover:bg-accent active:translate-y-px"
                >
                  Register them now
                </Link>
              </>
            )}
          </div>
        </Panel>
        <Panel href="/farmers/new">
          <Label>Not on the list</Label>
          <h2 className={big}>Register a farmer</h2>
        </Panel>
        <Panel end>
          <Label>Today</Label>
          <span className={figure}>{fmtKg(todayKg)}</span>
          <span className="text-muted-foreground">{todayCount}</span>
        </Panel>
        <Panel>
          <Label>Last receipts</Label>
          {today && today.length > 0 ? (
            <ul className="flex w-full flex-col gap-1 font-mono text-sm">
              {today.slice(0, 3).map((r) => (
                <li key={r.id} className="flex justify-between gap-2">
                  <span>{r.receiptCode}</span><span className="num">{fmtKg(r.netWeightKg)}</span>
                </li>
              ))}
            </ul>
          ) : <span className="text-muted-foreground">None yet today</span>}
        </Panel>
        <Panel end href="/market-board">
          <Label>Guide</Label>
          <h2 className={big}>Prices</h2>
        </Panel>
      </Hub>
    );
  }

  /* ---- 2. Six panels: who, form, weight, grade, price, save ---- */
  const cell = "panel -ml-px -mt-px !justify-start gap-3";
  return (
    <form
      noValidate aria-label={`Buying from ${farmer?.fullName ?? "the farmer"}. Step 2 of 2`}
      className="full grid min-h-0 flex-1 auto-rows-[minmax(min-content,1fr)] overflow-auto sm:grid-cols-3"
      onSubmit={(e) => { e.preventDefault(); void save(); }}
    >
      <title>Buy | Mwanyi Ai</title>
      <section className={cell}>
        <div className="flex w-full items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <Label>Step 2 of 2. Who</Label>
            <h1 className="text-[28px] leading-[1.05] sm:text-[34px]">{farmer?.fullName}</h1>
          </div>
          {/* Back to the farmer field. What is typed stays. The photo does not: its field comes back empty,
              and a photo that cannot be seen must not be saved. */}
          <Button
            variant="ghost" type="button" className="underline underline-offset-4"
            onClick={() => { setFarmerId(null); setPhoto(null); setActive(-1); setShut(false); }}
          >
            Change
          </Button>
        </div>
        <div className="flex w-full items-end gap-3">
          <div className="min-w-0 flex-1">
            <Field label="Plot" htmlFor="plot">
              <Select id="plot" value={plotId} onChange={(e) => setPlotId(e.target.value)}>
                <option value="">Plot not known</option>
                {plots?.map((p) => <option key={p.id} value={p.id}>{p.plotName || "Plot"} ({p.areaHectares.toFixed(2)} ha)</option>)}
              </Select>
            </Field>
          </div>
          {plot && (
            <PlotShape
              geom={plot.geom} size={48} label={`Outline of ${plot.plotName || "the plot"}`}
              className={stream === "eudr_segregated" ? "text-proven" : "text-muted-foreground"}
            />
          )}
        </div>
        {plot && <p className="num font-mono text-[12px] text-muted-foreground">{fmtCoord(plotAnchor(plot.geom))}</p>}
        <StreamTag stream={stream} />
        <p className="text-sm text-muted-foreground" role="status">
          {stream === "conventional" ? (
            <>
              {!plot ? "No mapped plot is chosen." : !consent ? "The farmer's consent is not recorded." : "The plot is not screened as low risk yet."}{" "}
              You can still buy. Keep this coffee apart from EU lots.
            </>
          ) : "Mapped plot, consent recorded. This coffee can go with EU lots."}
        </p>
      </section>

      <section className={`${cell} bg-stone`}>
        <Label>Coffee form</Label>
        <Chips label="Coffee form" value={form} options={FORM_LABEL} onChange={setForm} />
        <p className="text-sm text-muted-foreground">Kiboko is cherry dried whole.</p>
      </section>

      <section className={cell}>
        <Label>Weight</Label>
        <div className="grid w-full grid-cols-2 gap-3">
          <Field label="Gross kg" htmlFor="gross" error={errors.gross}>
            <Input
              id="gross" autoFocus inputMode="decimal" className="num font-mono text-lg" value={gross} {...bad("gross")}
              onChange={(e) => setGross(e.target.value)}
              // Most deliveries have no deduction, so net starts as gross.
              onBlur={() => { if (!net.trim() && gross.trim()) setNet(gross); }}
            />
          </Field>
          <Field label="Net kg" htmlFor="net" error={errors.net} hint="Same as gross unless you deduct.">
            <Input id="net" inputMode="decimal" className="num font-mono text-lg" value={net} onChange={(e) => setNet(e.target.value)} {...bad("net")} />
          </Field>
        </div>
        {num(net) < num(gross) && (
          <Field label="Why was weight deducted?" htmlFor="reason" hint="Shown on the farmer's receipt." error={errors.reason}>
            <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Wet, sack weight, foreign matter" {...bad("reason")} />
          </Field>
        )}
      </section>

      <section className={`${cell} bg-stone`}>
        <Label>Grade. It sets the price</Label>
        <Chips label="Grade" value={grade} options={GRADE_LABEL} onChange={setGrade} />
        <p className="text-sm text-muted-foreground">FAQ means fair average quality.</p>
        <div className="w-full max-w-40">
          <Field label="Moisture %" htmlFor="moisture" error={errors.moisture}>
            <Input id="moisture" inputMode="decimal" className="num font-mono text-lg" value={moisture} onChange={(e) => setMoisture(e.target.value)} {...bad("moisture")} />
          </Field>
        </div>
      </section>

      <section className={cell}>
        <Label>Price</Label>
        <div className="flex w-full flex-wrap items-end gap-x-5 gap-y-2">
          <div className="w-full max-w-40">
            <Field label="Per kg, UGX" htmlFor="price" error={errors.price}>
              <Input id="price" inputMode="numeric" className="num font-mono text-lg" value={price} onChange={(e) => setPrice(e.target.value)} {...bad("price")} />
            </Field>
          </div>
          <p className="flex flex-col pb-1" aria-live="polite">
            {total != null && <><Label>To pay</Label><span className={figure}>{fmtUgx(total)}</span></>}
          </p>
        </div>
        <Field label="Sample photo (optional)" htmlFor="photo" hint="For an AI defect estimate after sync. Your grade stays the record.">
          <input
            id="photo" type="file" accept="image/*" capture="environment" aria-describedby="photo-hint"
            className="min-h-11 text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:border-foreground file:bg-transparent file:px-4 file:font-medium"
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
          />
        </Field>
      </section>

      {/* Save is the last panel, under the thumb. */}
      <section className="panel -ml-px -mt-px !p-0">
        {errorCount > 0 && (
          <p className="panel panel-refused still m-4 mb-0 !flex-none !p-3 font-medium sm:m-7 sm:mb-0">
            {errorCount === 1 ? "1 field needs fixing. It is marked." : `${errorCount} fields need fixing. They are marked.`}
          </p>
        )}
        {saveError && (
          <p role="alert" className="panel panel-refused still m-4 mb-0 !flex-none !p-3 font-medium sm:m-7 sm:mb-0">{saveError}</p>
        )}
        {/* While it saves the button keeps its look and its focus, says so, and a second press does nothing.
            The drawn check is the one motion on this form. */}
        <button
          type="submit" aria-disabled={busy || undefined} aria-busy={busy || undefined}
          className="panel panel-priority min-h-24 flex-1 items-center justify-center gap-3 border-0 text-center aria-disabled:cursor-wait"
        >
          {done ? <DrawnCheck size={32} className="text-proven" /> : busy && <Spinner size={32} />}
          <span className="font-display text-[40px] leading-none sm:text-[56px]">{done ? "Saved" : busy ? "Saving" : "Save receipt"}</span>
        </button>
      </section>
    </form>
  );
}
