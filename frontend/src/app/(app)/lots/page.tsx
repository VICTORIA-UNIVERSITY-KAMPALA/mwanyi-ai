"use client";

import { useSettle } from "@/components/settle";
import { grow } from "@/lib/grow";
import clsx from "clsx";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { useSession } from "@/components/app-shell";
import { Hub, Label, Panel, StateTag } from "@/components/hub";
import { CopyButton, HoldFill, useHold, useTimedFlag } from "@/components/confirm";
import { DrawnCheck, Spinner, Swap, shake } from "@/components/feedback";
import { Hold, NoConnection, Unknown, isOffline } from "@/components/states";
import { Button, Chips, CountChips, Field, Input } from "@/components/ui";
import { useLoad } from "@/lib/hooks";
import { api, API_URL, ApiError } from "@/lib/api";
import { FORM_LABEL, GRADE_LABEL, fmtKg } from "@/lib/receipt";
import { getSession } from "@/lib/session";
import type { CoffeeForm, Grade, Stream } from "@/lib/types";

type Stage = "collection_batch" | "washing_lot" | "dry_mill_lot" | "export_container";
const STAGE_LABEL: Record<Stage, string> = {
  collection_batch: "Collection batch", washing_lot: "Washing lot", dry_mill_lot: "Dry mill lot", export_container: "Export lot",
};
const STREAM_LABEL: Record<Stream, string> = { eudr_segregated: "EU segregated", conventional: "Conventional" };
const STATUS_LABEL: Record<Lot["status"], string> = { open: "Open", closed: "Closed", shipped: "Shipped" };

interface Lot {
  id: string; lot_code: string; stage: Stage; coffee_form: CoffeeForm; eudr_stream: Stream;
  input_weight_kg: string; output_weight_kg: string | null; status: "open" | "closed" | "shipped";
  outturn?: { flagged: boolean; reasons: string[] } | null;
}
interface ReceiptRow {
  id: string; receipt_code: string; coffee_form: CoffeeForm; net_weight_kg: string; allocated_kg: string;
  eudr_stream: Stream; clerk_grade: Grade; ai_disagreement: boolean;
}
interface Pack { id: string; plot_count: number; total_weight_kg: string; manifest_sha256: string; issued_at: string; share_expires_at: string | null }

/** A refusal always says what happened, why, and what to do next. */
interface Refusal {
  what: string; why: string; next: string;
  /** Set when the server was never reached. A lost connection is not a refusal, so this plain line is shown in its place. */
  offline?: string;
}

const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Try again.");

// A change that got no answer may still have reached the server, so the note never says that nothing was changed.
const UNCONFIRMED = "The server could not be reached, so this step is not confirmed. When the connection is back, open the lot again before you repeat it.";
// Lots live on the server only. The line under a missing figure says what it needs, so a dash is not read as a fault.
const NEEDS_NET = "Needs a connection";

const big = "text-[30px] leading-[1.05] sm:text-[38px]";
const figure = "num font-mono text-[21px] font-medium tracking-tight sm:text-[28px]";
const quiet = "min-h-11 self-start !px-0 underline underline-offset-4";
// A form screen is a plain grid of panels and it never scrolls. Each form sets its own rows:
// equal rows on a wide window, and on a phone rows as tall as their content with the save panel taking the rest.
const formGrid = "full grid min-h-0 flex-1 sm:grid-cols-2";
// On a phone the panels are tighter, so the whole form and its save button stay on one page.
const cell = "panel -ml-px -mt-px !justify-start gap-3 max-sm:!gap-2 max-sm:!py-3";
// A side panel on a phone is small, so its lines sit closer together.
const side = "max-sm:!gap-1";

function StreamTag({ stream }: { stream: Stream }) {
  return stream === "eudr_segregated"
    ? <StateTag state="proven">EU segregated</StateTag>
    : <StateTag state="neutral">Conventional</StateTag>;
}

/** Stands in for a figure the server has not sent yet, so no false number is ever shown. */
function Dash({ loading }: { loading: boolean }) {
  // While the answer is on its way a grey block holds the figure's place. After a read that failed, the figure is a dash.
  return loading ? <Hold say="Loading" /> : <Unknown />;
}

/** The diagonal arrow that marks a panel as pressable. It uses the hub's own arrow classes. */
function Go({ end = false }: { end?: boolean }) {
  return (
    <svg
      width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"
      className={clsx("panel-arrow", end && "panel-arrow-end")}
    >
      <path d="M4 14L14 4M6 4h8v8" />
    </svg>
  );
}

function RefusedBlock({
  refusal, still = false, children,
}: {
  refusal: Refusal;
  /** The refusal answers a press, and the control that was pressed shakes. This block then stands still, so one thing moves, not two. */
  still?: boolean;
  children?: ReactNode;
}) {
  return (
    <div role="alert" className={clsx("panel panel-refused w-full !flex-none !justify-start gap-1.5 !p-3 text-left", still && "still")}>
      <span className="self-start"><StateTag state="refused">Refused</StateTag></span>
      <p className="font-semibold">{refusal.what}</p>
      <p>{refusal.why}</p>
      <p>{refusal.next}</p>
      {children}
    </div>
  );
}

/** Why a step did not go through: a refusal when the server said no, a neutral note when the server was never reached. */
function Outcome({ refusal }: { refusal: Refusal }) {
  return refusal.offline ? <NoConnection alert>{refusal.offline}</NoConnection> : <RefusedBlock refusal={refusal} still />;
}

interface Step {
  label: string;
  figure?: ReactNode;
  note?: string;
  tone?: "default" | "current" | "attention";
}

const FRAME: Record<NonNullable<Step["tone"]>, string> = {
  default: "border border-border",
  current: "border border-foreground bg-card",
  attention: "panel-attention",
};

/**
 * Lineage: farm receipts, collection batches, dry mill lots, export lot, left to right.
 * Only the frame of each step leans. The words inside stay upright, because text is never slanted.
 * The row turns into two pairs when its own box is narrow, so a label never spills out of its step.
 * It is not drawn on a phone. It stays in place above the list instead of scrolling with it, and a
 * phone centre panel cannot hold both. The side panels and the tags carry the same facts there.
 */
function Lineage({ steps }: { steps: Step[] }) {
  return (
    <div className="@container w-full flex-none px-2 max-sm:hidden">
      <ol aria-label="Lineage, from farm to export" className="grid grid-cols-2 gap-y-2 @lg:grid-cols-4">
        {steps.map((s) => (
          <li
            key={s.label} aria-current={s.tone === "current" || undefined}
            className="relative -ml-px flex min-h-[76px] flex-col justify-between gap-1 px-4 py-2.5"
          >
            <span aria-hidden="true" className={clsx("absolute inset-0 -skew-x-12", FRAME[s.tone ?? "default"])} />
            <Label className={clsx("relative", s.tone === "attention" && "!text-waiting", s.tone === "current" && "!text-foreground")}>{s.label}</Label>
            {s.figure != null && <span className="num relative font-mono text-[18px] font-medium leading-none">{s.figure}</span>}
            {s.note && <span className="relative text-sm">{s.note}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Segregated lot tracking. This screen is online only: lots are built at the station or
 * mill, where there is network, and the server must check every allocation under lock.
 * The server refuses to put conventional coffee into a segregated lot. The refusal
 * reason is shown as it comes back.
 *
 * Five states, each one full page: the list, a new lot, one lot, closing it, its evidence pack.
 */
export default function LotsPage() {
  const settle = useSettle<HTMLUListElement>();
  const session = useSession();
  const canExport = session?.role === "org_admin" || session?.role === "exporter_manager";
  const [lots, setLots] = useState<Lot[] | null>(null);
  const [open, setOpen] = useState<Lot | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // True when the last read never reached the server. That is a lost connection, not a refusal.
  const [offline, setOffline] = useState(false);
  const [note, setNote] = useState("");
  const [show, setShow] = useState<"all" | Lot["status"]>("all");

  const load = useCallback(async () => {
    try { setLots(await api<Lot[]>("/v1/lots")); setError(null); setOffline(false); }
    catch (e) { setError(errText(e)); setOffline(isOffline(e)); }
  }, []);
  useLoad(load);

  if (open) return <LotDetail lotId={open.id} canExport={!!canExport} onBack={() => { grow(() => { setOpen(null); setNote(""); }); void load(); }} />;
  if (creating) {
    return (
      <NewLot
        onBack={() => grow(() => setCreating(false))}
        onCreated={() => { setCreating(false); setNote("Lot created. It is in the list."); void load(); }}
      />
    );
  }

  // Every figure is counted from the server's answer. Until it comes, the panels show a dash.
  const count = (f: (l: Lot) => boolean) => lots?.filter(f).length ?? 0;
  const flaggedAt = (s: Stage) => !!lots?.some((l) => l.stage === s && l.outturn?.flagged);
  const openCount = count((l) => l.status === "open");
  const closedCount = count((l) => l.status === "closed");
  const shippedCount = count((l) => l.status === "shipped");
  const eu = lots?.filter((l) => l.eudr_stream === "eudr_segregated") ?? [];
  const euKg = eu.reduce((s, l) => s + Number(l.input_weight_kg), 0);
  const conventional = count((l) => l.eudr_stream === "conventional");
  const flagged = count((l) => !!l.outturn?.flagged);
  const washing = count((l) => l.stage === "washing_lot");
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  // The server has not answered yet. Grey blocks hold the place of each figure and each line under it.
  const loading = lots === null && !error;
  const cut = !!error && offline;
  // The line under a figure that is not here: a block while it loads, a plain reason when there is no connection.
  const missing = loading ? <Hold className="w-32" /> : cut ? NEEDS_NET : "";

  const stageStep = (label: string, stage: Stage, extra?: string): Step => ({
    label, figure: count((l) => l.stage === stage),
    note: flaggedAt(stage) ? "Check the out-turn" : extra,
    tone: flaggedAt(stage) ? "attention" : "default",
  });
  const steps: Step[] = [
    { label: "Farm receipts", note: "Added inside a lot" },
    stageStep("Collection batches", "collection_batch", washing > 0 ? `and ${washing} ${plural(washing, "washing lot", "washing lots")}` : undefined),
    stageStep("Dry mill lots", "dry_mill_lot"),
    stageStep("Export lots", "export_container"),
  ];

  return (
    // On a phone the centre takes three parts in five, so the list has room to scroll.
    <Hub>
      <title>Lots | Mwanyi Ai</title>
      <Panel centre className="!justify-start gap-3">
        <div className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
          <h1 className="text-[36px] leading-none sm:text-[48px]">Lots</h1>
          {lots && lots.length > 0 && <Label><span className="num">{lots.length}</span> {plural(lots.length, "lot", "lots")}</Label>}
        </div>

        {cut && (
          // A lost connection is not a refusal. It is a quiet note on the open ground, with the way to read again.
          <NoConnection onRetry={load} retryLabel={lots ? "Read the list again" : undefined}>
            {lots
              ? "This list was read before the connection was lost, so it may be out of date."
              : "Lots are kept on the server, so they cannot be shown or changed now. The farmers list and every record saved on this phone still open."}
          </NoConnection>
        )}

        {error && !cut && (
          <RefusedBlock refusal={{ what: "The lots could not be loaded.", why: error, next: "Check the network, then try again." }}>
            <Button className="self-start" onClick={() => void load()}>Load the lots again</Button>
          </RefusedBlock>
        )}

        {lots === null && !error && (
          // Holding blocks keep the list's place while the server answers.
          <div aria-hidden="true" className="flex w-full flex-col gap-px">
            <div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" />
          </div>
        )}

        {lots && lots.length > 0 && (
          // Only the list scrolls, inside the panel. The lineage stays in place above it.
          <>
          <Lineage steps={steps} />
          <CountChips
            label="Show" value={show} onChange={setShow}
            options={[
              { key: "all", label: "All", count: lots.length },
              { key: "open", label: "Open", count: openCount },
              { key: "closed", label: "Closed", count: closedCount },
              { key: "shipped", label: "Shipped", count: shippedCount },
            ]}
          />
          <div role="region" aria-label="Lot list" tabIndex={0} className="min-h-0 w-full flex-1 overflow-auto border-t border-border">
            <ul ref={settle} className="flex flex-col">
              {lots.filter((l) => show === "all" || l.status === show).map((l) => (
                <li key={l.id}>
                  <button
                    type="button" onClick={(e) => grow(() => setOpen(l), e.currentTarget)}
                    className="flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-border py-2.5 text-left hover:bg-accent"
                  >
                    <span className="min-w-0">
                      <span className="num block break-all font-mono font-medium underline underline-offset-4">{l.lot_code}</span>
                      {/* One quiet details line: what the lot is, its form and where it stands. */}
                      <span className="mt-0.5 flex flex-wrap gap-x-3 font-mono text-[12px] uppercase tracking-[0.06em] text-muted-foreground">
                        <span>{STAGE_LABEL[l.stage]}</span><span>{FORM_LABEL[l.coffee_form]}</span><span>{STATUS_LABEL[l.status]}</span>
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      {l.outturn?.flagged && <StateTag state="waiting">Check out-turn</StateTag>}
                      <StreamTag stream={l.eudr_stream} />
                      <span className="num font-mono">
                        {fmtKg(Number(l.input_weight_kg))} in{l.output_weight_kg ? `, ${fmtKg(Number(l.output_weight_kg))} out` : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          </>
        )}

        {/* Always on the page, so a screen reader hears each change. */}
        <p role="status" className={lots?.length === 0 ? undefined : "text-muted-foreground"}>
          {lots === null && !error ? "Loading"
            : lots?.length === 0 ? "No lots yet. Make a collection batch to group today's receipts."
            // The note above says it in full, so this is for a screen reader only.
            : lots === null && cut ? <span className="sr-only">No connection.</span>
            : note}
        </p>
      </Panel>

      <button type="button" onClick={(e) => grow(() => { setNote(""); setCreating(true); }, e.currentTarget)} className="panel panel-priority text-left hover:bg-primary-hover">
        <Label>Group receipts</Label>
        <span className={`font-display ${big}`}>New lot</span>
        <Go />
      </button>

      <Panel end>
        <Label>Open now</Label>
        <h2 className={`${figure} !font-mono`}>{lots ? `${openCount} open` : <Dash loading={loading} />}</h2>
        <span className="num text-muted-foreground">{lots ? `${closedCount} closed, ${shippedCount} shipped` : missing}</span>
      </Panel>

      <Panel tone={eu.length > 0 ? "proven" : "default"}>
        <Label className={eu.length > 0 ? "!text-proven" : undefined}>EU segregated</Label>
        <h2 className={`${figure} !font-mono`}>{lots ? `${eu.length} ${plural(eu.length, "lot", "lots")}` : <Dash loading={loading} />}</h2>
        <span className="text-muted-foreground">{lots ? <><span className="num font-mono">{fmtKg(euKg)}</span> went in</> : missing}</span>
      </Panel>

      {flagged > 0 ? (
        <Panel end tone="attention">
          <Label className="!text-waiting">To check</Label>
          <h2 className={`${figure} !font-mono`}>{flagged} out-turn</h2>
          <span>Weight out is not what was expected. Open the lot.</span>
        </Panel>
      ) : (
        <Panel end>
          <Label>Conventional</Label>
          <h2 className={`${figure} !font-mono`}>{lots ? `${conventional} ${plural(conventional, "lot", "lots")}` : <Dash loading={loading} />}</h2>
          <span className="text-muted-foreground">{lots ? "Kept apart from EU lots" : missing}</span>
        </Panel>
      )}
    </Hub>
  );
}

function NewLot({ onCreated, onBack }: { onCreated: () => void; onBack: () => void }) {
  const [stage, setStage] = useState<Stage>("collection_batch");
  const [form, setForm] = useState<CoffeeForm>("red_cherry");
  const [stream, setStream] = useState<Stream>("eudr_segregated");
  const [errors, setErrors] = useState<string[]>([]);
  // The server was never reached. That is a lost connection, not a refusal, and the lot may or may not exist.
  const [cut, setCut] = useState(false);
  const [busy, setBusy] = useState(false);
  // A ref, not state: a second press in the same frame must see the lock before React re-renders.
  const making = useRef(false);
  const createButton = useRef<HTMLButtonElement>(null);
  return (
    <form
      aria-label="New lot"
      data-grow
      className={`${formGrid} max-sm:grid-rows-[auto_auto_auto_minmax(min-content,1fr)] sm:grid-rows-2`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (making.current) return;
        making.current = true;
        setBusy(true); setErrors([]); setCut(false);
        try { await api("/v1/lots", { method: "POST", json: { stage, coffee_form: form, eudr_stream: stream } }); onCreated(); }
        catch (err) {
          if (isOffline(err)) setCut(true);
          // The server said no, so the button that was pressed shakes once. A lost connection is not a refusal and does not.
          else { setErrors([errText(err)]); shake(createButton.current); }
        }
        finally { making.current = false; setBusy(false); }
      }}
    >
      <title>New lot | Mwanyi Ai</title>
      <section className={cell}>
        <div className="flex w-full items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <Label>New lot. Stage</Label>
            <h1 className="text-[28px] leading-[1.05] sm:text-[34px]">What kind of lot?</h1>
          </div>
          <Button variant="ghost" type="button" className="underline underline-offset-4" onClick={onBack}>Back to lots</Button>
        </div>
        <Chips label="Stage" value={stage} options={STAGE_LABEL} onChange={setStage} />
        {/* The helper lines are for a wide window only. A phone page has no room for them. */}
        <p className="text-sm text-muted-foreground max-sm:hidden">A collection batch groups the day&apos;s receipts.</p>
      </section>

      <section className={`${cell} bg-stone`}>
        <Label>Coffee form</Label>
        <Chips label="Coffee form" value={form} options={FORM_LABEL} onChange={setForm} />
        <p className="text-sm text-muted-foreground max-sm:hidden">Kiboko is cherry dried whole.</p>
      </section>

      <section className={`${cell} bg-stone`}>
        <Label>Stream</Label>
        <Chips label="Stream" value={stream} options={STREAM_LABEL} onChange={setStream} />
        {/* The segregation rule stays on every size. On a phone it gives way only while a refusal is shown, so the save button stays on the page. */}
        <p className={clsx("text-sm", (errors.length > 0 || cut) && "max-sm:hidden")}>
          A segregated lot takes only mapped, low-risk plots with consent, or other segregated lots. It cannot be made segregated later.
        </p>
      </section>

      {/* Save is the last panel, under the thumb. */}
      <section className="panel -ml-px -mt-px !p-0">
        {errors.length > 0 && (
          <div className="m-4 mb-0 sm:m-7 sm:mb-0">
            <RefusedBlock still refusal={{ what: "The lot was not made.", why: errors.join(" "), next: "Change what the message names, then try again." }} />
          </div>
        )}
        {cut && (
          <div className="m-4 mb-0 sm:m-7 sm:mb-0">
            <NoConnection alert>
              The server could not be reached, so the lot is not confirmed. When the connection is back, look at the lot list before you make it again.
            </NoConnection>
          </div>
        )}
        {/* Busy is not switched off: the button keeps its look and its focus, says what it is doing, and a second press does nothing. */}
        <button
          ref={createButton} type="submit" aria-disabled={busy || undefined} aria-busy={busy || undefined}
          className="panel panel-priority min-h-[72px] flex-1 items-center justify-center border-0 text-center aria-disabled:cursor-wait sm:min-h-24"
        >
          <span className="font-display text-[40px] leading-none sm:text-[56px]">{busy ? "Making the lot" : "Create lot"}</span>
        </button>
      </section>
    </form>
  );
}

function LotDetail({ lotId, canExport, onBack }: { lotId: string; canExport: boolean; onBack: () => void }) {
  const settle = useSettle<HTMLUListElement>();
  const [lot, setLot] = useState<Lot | null>(null);
  const [receipts, setReceipts] = useState<ReceiptRow[]>([]);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [note, setNote] = useState("");
  const [view, setView] = useState<"lot" | "close" | "pack">("lot");
  const [output, setOutput] = useState("");
  const [share, setShare] = useState<string | null>(null);
  // A ref, not state: a second press in the same frame must see the lock before React re-renders.
  const working = useRef(false);
  // Which control is being worked on, so only that one changes its label. The others just wait.
  const [doing, setDoing] = useState<string | null>(null);
  const busy = doing !== null;
  // Issue pack: the arc turns while the server works, then the check draws and stays for a moment.
  const [issued, setIssued] = useTimedFlag(1400);
  const issueButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const lotTitle = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    try {
      const [l, r, p] = await Promise.all([
        api<Lot>(`/v1/lots/${lotId}`),
        api<ReceiptRow[]>("/v1/intake?unallocated=true&limit=100"),
        api<Pack[]>(`/v1/lots/${lotId}/evidence-packs`),
      ]);
      setLot(l); setReceipts(r); setPacks(p);
      // The lot is on the page again, so a note about a read that failed earlier is no longer true.
      setRefused((was) => (was?.offline ? null : was));
    } catch (e) {
      setRefused({
        what: "This lot could not be loaded.", why: errText(e), next: "Check the network, then try again.",
        offline: isOffline(e) ? "This lot is kept on the server, so it cannot be read or changed now." : undefined,
      });
    }
  }, [lotId]);
  useLoad(load);

  /**
   * Runs one action, then reads the lot again. `key` names the control that was pressed, so only that one says it is working.
   * When the server says no, the control that was pressed (`from`) shakes once. A lost connection is not a refusal, so nothing shakes.
   * It answers "done" only when the server accepted the action, and "skipped" when another action was still running.
   */
  async function act(
    key: string, fn: () => Promise<unknown>, onRefused: Omit<Refusal, "why">, done: string, from?: Element | null,
  ): Promise<"done" | "refused" | "offline" | "skipped"> {
    if (working.current) return "skipped";
    working.current = true;
    setDoing(key); setRefused(null); setNote("");
    try {
      try { await fn(); }
      catch (e) {
        const cut = isOffline(e);
        setRefused({ ...onRefused, why: errText(e), offline: cut ? UNCONFIRMED : undefined });
        if (!cut) shake(from);
        return cut ? "offline" : "refused";
      }
      setNote(done);
      await load();
      return "done";
    } finally {
      working.current = false;
      setDoing(null);
    }
  }

  // The hold has filled. The arc turns while the server works; when it says yes, the check draws.
  const hold = useHold(() => {
    void act(
      "issue",
      () => api(`/v1/lots/${lotId}/evidence-pack`, { method: "POST" }),
      { what: "The pack was not issued.", next: "Fix what the message names, then issue again." },
      "Evidence pack issued.",
      issueButton.current,
    ).then((r) => { if (r === "done") setIssued(true); });
  }, { off: busy });

  async function download(pack: Pack, from: Element) {
    // fetched with the session token, then handed to the browser as a file
    const token = getSession()?.token;
    let res: Response;
    try {
      res = await fetch(`${API_URL}/v1/lots/packs/${pack.id}/download`, { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      // The request never reached the server. That is a lost connection, not a refusal.
      setRefused({
        what: "The pack was not downloaded.", why: "No connection to the server.", next: "Check the network, then press Download again.",
        offline: "The pack is kept on the server, so it cannot be downloaded now. Press Download again when the connection is back.",
      });
      return;
    }
    if (!res.ok) {
      setRefused({ what: "The pack was not downloaded.", why: "The pack could not be downloaded.", next: "Check the network, then press Download again." });
      // The server answered no, so the button that was pressed shakes once.
      shake(from);
      return;
    }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url; a.download = `${lot?.lot_code ?? "lot"}-evidence-pack.zip`; a.click();
    URL.revokeObjectURL(url);
  }

  const go = (v: typeof view) => { setRefused(null); setNote(""); setView(v); };

  /* ---- The lot has not come back yet: hold every place, show no figure ---- */
  if (!lot) {
    return (
      <Hub>
        <title>Lot | Mwanyi Ai</title>
        <Panel centre data-grow className="!justify-start gap-3">
          <Button variant="ghost" className={quiet} onClick={onBack}>Back to lots</Button>
          <h1 className="text-[36px] leading-none sm:text-[48px]">Lot</h1>
          {refused?.offline ? (
            // A lost connection is not a refusal. The note stays in place while it reads again.
            <NoConnection onRetry={load}>{refused.offline}</NoConnection>
          ) : refused ? (
            <RefusedBlock refusal={refused}>
              <Button className="self-start" onClick={() => { setRefused(null); void load(); }}>Load this lot again</Button>
            </RefusedBlock>
          ) : (
            <>
              <div aria-hidden="true" className="flex w-full flex-col gap-px">
                <div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" />
              </div>
              <p role="status" className="text-muted-foreground">Loading</p>
            </>
          )}
        </Panel>
        <Panel><Label>Next step</Label><h2 className={`${figure} !font-mono`}><Dash loading={!refused} /></h2></Panel>
        <Panel end><Label>Went in</Label><h2 className={`${figure} !font-mono`}><Dash loading={!refused} /></h2></Panel>
        <Panel><Label>Evidence pack</Label><h2 className={`${figure} !font-mono`}><Dash loading={!refused} /></h2></Panel>
        <Panel end><Label>Receipts waiting</Label><h2 className={`${figure} !font-mono`}><Dash loading={!refused} /></h2></Panel>
      </Hub>
    );
  }

  const segregated = lot.eudr_stream === "eudr_segregated";
  const inKg = fmtKg(Number(lot.input_weight_kg));
  const outKg = lot.output_weight_kg ? fmtKg(Number(lot.output_weight_kg)) : null;
  const flagged = !!lot.outturn?.flagged;
  const stamp = (iso: string) => new Date(iso).toLocaleString();

  /* ---- Close the lot: one field, one action ---- */
  if (view === "close") {
    const ready = Number(output) > 0;
    return (
      <form
        noValidate aria-label={`Close lot ${lot.lot_code}`}
        className={`${formGrid} max-sm:grid-rows-[auto_minmax(min-content,1fr)] sm:grid-rows-1`}
        onSubmit={async (e) => {
          e.preventDefault();
          // The button cannot be pressed yet, or the lot is already being closed. Enter in the field must do nothing too.
          if (!ready || busy) return;
          const r = await act(
            "close",
            () => api(`/v1/lots/${lot.id}/close`, { method: "POST", json: { output_weight_kg: Number(output).toFixed(2) } }),
            // The server gives the reason. The next step does not guess the cause, so it can never contradict it.
            { what: "The lot was not closed.", next: "Nothing was changed. Do what the message says, then try again." },
            "Lot closed.",
            closeButton.current,
          );
          if (r === "done") {
            setView("lot");
            // The form and the button that held focus are gone. Focus goes to the lot's title, not to the top of the page.
            requestAnimationFrame(() => lotTitle.current?.focus());
          }
        }}
      >
        <title>{`Close lot ${lot.lot_code} | Mwanyi Ai`}</title>
        <section className={cell}>
          <div className="flex w-full items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <Label>Close lot <span className="num break-all">{lot.lot_code}</span></Label>
              <h1 className="text-[28px] leading-[1.05] sm:text-[34px]">What does it weigh now?</h1>
            </div>
            <Button variant="ghost" type="button" className="underline underline-offset-4" onClick={() => go("lot")}>Back to lot</Button>
          </div>
          <div className="w-full max-w-64">
            <Field label="Weight after processing, kg" htmlFor="out" hint="Cannot be more than what went in.">
              <Input
                id="out" autoFocus inputMode="decimal" className="num font-mono text-lg" value={output} aria-describedby="out-hint"
                onChange={(e) => setOutput(e.target.value)}
              />
            </Field>
          </div>
          <p className="flex flex-col"><Label>Went in</Label><span className={figure}>{inKg}</span></p>
        </section>

        <section className="panel -ml-px -mt-px !p-0">
          {refused && <div className="m-4 mb-0 sm:m-7 sm:mb-0"><Outcome refusal={refused} /></div>}
          {/* A button that cannot be pressed is dashed and says why. It keeps its focus, so a keyboard and a screen reader
              reach the reason. While the lot is being closed it keeps its look and says so. */}
          <button
            ref={closeButton} type="submit" aria-disabled={!ready || busy || undefined} aria-busy={busy || undefined}
            className={clsx(
              "panel min-h-[72px] flex-1 items-center justify-center text-center sm:min-h-24",
              ready ? "panel-priority border-0 aria-disabled:cursor-wait" : "m-4 cursor-not-allowed border-dashed border-input sm:m-7",
            )}
          >
            <span className="font-display text-[32px] leading-none sm:text-[48px]">
              {busy ? "Closing the lot" : ready ? "Close lot" : "Type the weight to close"}
            </span>
          </button>
        </section>
      </form>
    );
  }

  /* ---- The evidence pack: issue it, download it, make a buyer link ---- */
  if (view === "pack") {
    const latest = packs.reduce<Pack | null>((a, p) => (!a || p.issued_at > a.issued_at ? p : a), null);
    return (
      <Hub>
        <title>{`Evidence pack ${lot.lot_code} | Mwanyi Ai`}</title>
        <Panel centre data-grow className="!justify-start gap-3">
          <div className="flex w-full flex-wrap items-center justify-between gap-x-3">
            <Button variant="ghost" className={quiet} onClick={() => go("lot")}>Back to lot</Button>
            <Label><span className="num break-all">{lot.lot_code}</span></Label>
          </div>
          <h1 className="text-[36px] leading-none sm:text-[48px]">Evidence pack</h1>
          <p>Your EU buyer files the due diligence statement. This pack is the evidence they need for it.</p>

          {refused && <Outcome refusal={refused} />}
          {share && (
            <div className="panel panel-proven w-full !flex-none !justify-start gap-1.5 !p-3">
              <span className="self-start"><StateTag state="proven">Buyer link made</StateTag></span>
              <p>Valid <span className="num font-mono">14</span> days. It is shown once, so copy it now.</p>
              <p className="num break-all font-mono text-sm">{share}</p>
              <CopyButton text={share} label="Copy link" className="self-start" />
            </div>
          )}

          {packs.length > 0 && (
            <div role="region" aria-label="Issued packs" tabIndex={0} className="min-h-0 w-full flex-1 overflow-auto border-t border-border">
              <ul ref={settle} className="flex flex-col">
                {packs.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border py-2.5">
                    <span className="flex min-w-0 flex-col">
                      <span className="num font-mono font-medium">{stamp(p.issued_at)}</span>
                      <span className="num font-mono text-sm">{p.plot_count} {p.plot_count === 1 ? "plot" : "plots"}, {fmtKg(Number(p.total_weight_kg))}</span>
                      <span className="num font-mono text-[12px] text-muted-foreground" title={p.manifest_sha256}>sha256 {p.manifest_sha256.slice(0, 12)}</span>
                    </span>
                    <span className="flex flex-wrap gap-2">
                      <Button onClick={(e) => void download(p, e.currentTarget)}>Download</Button>
                      {canExport && (
                        <Button
                          busy={busy}
                          onClick={(e) => void act(`share-${p.id}`, async () => {
                            const s = await api<{ token: string }>(`/v1/lots/packs/${p.id}/share`, { method: "POST", json: { expires_in_days: 14 } });
                            setShare(`${window.location.origin}/share/${s.token}`);
                          }, { what: "The buyer link was not made.", next: "Check the network, then try again." }, "Buyer link made. Copy it now.", e.currentTarget)}
                        >
                          <Swap show={doing === `share-${p.id}` ? "busy" : "idle"} lines={{ idle: "Create buyer link", busy: "Making the link" }} />
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* A screen reader or a switch presses with no hold, so the first press asks and this line says what to do. */}
          <p role="status" className={packs.length === 0 && !note && !hold.asked ? undefined : "text-muted-foreground"}>
            {note || (hold.asked ? "Press the button again to issue the pack. It cannot be changed after."
              : packs.length === 0 ? "No pack has been issued for this lot yet." : "")}
          </p>
        </Panel>

        {canExport ? (
          // Issuing a pack proves something, so this is the one action that may be filled with verdigris.
          // A pack cannot be changed once issued, so it takes a held press, not a tap.
          // While another action runs it keeps its look and its focus, and a hold cannot begin.
          <button
            ref={issueButton} type="button" aria-disabled={busy || undefined} aria-busy={doing === "issue" || undefined} {...hold.handlers}
            className="panel touch-manipulation select-none border-proven bg-proven text-left text-background [--muted-foreground:var(--background)] [-webkit-touch-callout:none] aria-disabled:cursor-wait"
          >
            <HoldFill holding={hold.holding} ms={hold.ms} />
            <Label className="relative">
              {hold.holding ? "Keep holding" : hold.letGo ? "Hold until it fills" : hold.asked ? "Press again to issue"
                : "Proves this lot. Cannot be changed after."}
            </Label>
            {/* The three words share one place, so the panel does not change size when the label changes. */}
            <Swap
              className={`relative font-display ${big}`}
              show={doing === "issue" ? "working" : issued ? "done" : "idle"}
              lines={{
                idle: "Hold to issue",
                working: <span className="inline-flex items-center gap-3">{doing === "issue" ? <Spinner size={28} /> : <span className="size-7" />}Issuing</span>,
                // The check is put on the page only when the pack is issued, so it draws then and not before.
                done: <span className="inline-flex items-center gap-3">{issued ? <DrawnCheck size={28} /> : <span className="size-7" />}Issued</span>,
              }}
            />
            <Go />
          </button>
        ) : (
          <Panel>
            <Label>Issue pack</Label>
            <h2 className="text-[22px] leading-[1.1] sm:text-[28px]">Not your role</h2>
            <span>An exporter manager or admin issues the pack.</span>
          </Panel>
        )}

        <Panel end>
          <Label>This lot</Label>
          <h2 className={`${figure} !font-mono`}>{outKg ?? inKg}</h2>
          <StreamTag stream={lot.eudr_stream} />
        </Panel>

        <Panel>
          <Label>In the pack</Label>
          <h2 className="text-[22px] leading-[1.1] sm:text-[28px]">Four proofs</h2>
          <span className="text-sm">Plot geolocation, chain of custody, screening report and legality answers, with checksums.</span>
        </Panel>

        <Panel end tone={latest ? "proven" : "default"}>
          <Label className={latest ? "!text-proven" : undefined}>Last issued</Label>
          {latest ? (
            <>
              <h2 className="num !font-mono text-[15px] font-medium sm:text-[18px]">{stamp(latest.issued_at)}</h2>
              <span className="num break-all font-mono text-[12px]" title={latest.manifest_sha256}>sha256 {latest.manifest_sha256.slice(0, 12)}</span>
            </>
          ) : (
            <>
              <h2 className="text-[22px] leading-[1.1] sm:text-[28px]">Not yet</h2>
              <span className="text-muted-foreground">No pack issued</span>
            </>
          )}
        </Panel>
      </Hub>
    );
  }

  /* ---- One lot: where it sits in the chain, and what can go into it ---- */
  const at = lot.stage === "export_container" ? 3 : lot.stage === "dry_mill_lot" ? 2 : 1;
  const here = (i: number, label: string): Step => (
    i === at
      ? { label: i === 1 && lot.stage === "washing_lot" ? "Washing lot" : label, note: flagged ? "This lot. Check the out-turn" : "This lot", tone: flagged ? "attention" : "current" }
      : { label }
  );
  const waiting = receipts.length;
  const differ = receipts.filter((r) => r.ai_disagreement).length;
  const canAdd = lot.status === "open";
  const steps: Step[] = [
    // The server sends at most 100 waiting receipts, so 100 means "100 or more".
    { label: "Farm receipts", figure: waiting >= 100 ? "100+" : waiting, note: "not yet in a lot" },
    here(1, "Collection batches"), here(2, "Dry mill lots"), here(3, "Export lot"),
  ];

  return (
    <Hub>
      <title>{`Lot ${lot.lot_code} | Mwanyi Ai`}</title>
      <Panel centre data-grow className="!justify-start gap-3">
        <div className="flex w-full flex-wrap items-center justify-between gap-x-3">
          <Button variant="ghost" className={quiet} onClick={onBack}>Back to lots</Button>
          <Label>{STAGE_LABEL[lot.stage]}, {FORM_LABEL[lot.coffee_form]}</Label>
        </div>
        {/* The title can take focus from the script, for when the control that held focus is removed. */}
        <h1 ref={lotTitle} tabIndex={-1} className="num break-all !font-mono text-[28px] font-medium leading-none tracking-tight outline-none sm:text-[clamp(28px,3.2vw,52px)]">{lot.lot_code}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <StreamTag stream={lot.eudr_stream} />
          {flagged && <StateTag state="waiting">Check out-turn</StateTag>}
          <span className="font-semibold">{STATUS_LABEL[lot.status]}</span>
        </div>

        {/* The whole out-turn reason is read here, where there is room. The side panel carries only a short word. */}
        {flagged && (
          <div className="panel panel-attention w-full !flex-none !justify-start gap-1 !p-3 text-left text-sm">
            <p className="font-semibold">
              {outKg && <><span className="num font-mono">{outKg}</span> out of <span className="num font-mono">{inKg}</span> in. </>}
              Out-turn is outside the expected range.
            </p>
            {!!lot.outturn?.reasons.length && <p>{lot.outturn.reasons.join(" ")}</p>}
          </div>
        )}

        {refused && <Outcome refusal={refused} />}

        <Lineage steps={steps} />
        {lot.status === "open" ? (
          <>
            <div className="flex-none">
              <h2 className="text-[22px] leading-[1.1] sm:text-[28px]">Add deliveries</h2>
              <p className="text-sm max-sm:hidden">Receipts with weight not yet in a lot.</p>
            </div>
            {receipts.length === 0 ? <p>Nothing is waiting.</p> : (
              // Only the receipt list scrolls. A lot that takes no more deliveries has no scroll region at all.
              <div role="region" aria-label="Receipts to add" tabIndex={0} className="min-h-0 w-full flex-1 overflow-auto border-t border-border">
                <ul ref={settle} className="flex flex-col">
                  {receipts.map((r) => {
                    const left = Number(r.net_weight_kg) - Number(r.allocated_kg);
                    return (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-border py-2.5">
                        <span className="min-w-0">
                          <span className="num block break-all font-mono font-medium">{r.receipt_code}</span>
                          <span className="block text-sm">{FORM_LABEL[r.coffee_form]}, {GRADE_LABEL[r.clerk_grade]}</span>
                        </span>
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          <StreamTag stream={r.eudr_stream} />
                          {r.ai_disagreement && <StateTag state="waiting">AI estimate differs from grade</StateTag>}
                          <span className="num font-mono">{fmtKg(left)}</span>
                          <Button
                            busy={busy} aria-label={`Add ${r.receipt_code}`}
                            onClick={(e) => void act(
                              `add-${r.id}`,
                              () => api(`/v1/lots/${lot.id}/allocations`, { method: "POST", json: { source_receipt_id: r.id, weight_kg: left.toFixed(2) } }),
                              // The server's reason already says where the receipt belongs. The next step does not guess the cause.
                              { what: `${r.receipt_code} was not added to this lot.`, next: "Nothing was changed. Do what the message says, then try again." },
                              `Added ${r.receipt_code}, ${fmtKg(left)}.`,
                              e.currentTarget,
                            )}
                          >
                            {/* The label keeps its width while it works, so the row does not move under the finger. */}
                            <Swap show={doing === `add-${r.id}` ? "busy" : "idle"} lines={{ idle: "Add", busy: "Adding" }} />
                          </Button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        ) : (
          <p>This lot is {STATUS_LABEL[lot.status].toLowerCase()}. No more deliveries can go into it.</p>
        )}

        <p role="status" className="text-muted-foreground">{note}</p>
      </Panel>

      {lot.status === "open" ? (
        <button type="button" onClick={() => go("close")} className="panel panel-priority text-left hover:bg-primary-hover">
          <Label>When all is added</Label>
          <span className={`font-display ${big}`}>Close the lot</span>
          <Go />
        </button>
      ) : (
        <Panel>
          <Label>Status</Label>
          <h2 className={big}>{STATUS_LABEL[lot.status]}</h2>
          <span className="text-muted-foreground max-sm:hidden">Nothing more can be added</span>
        </Panel>
      )}

      {/* Each side panel is a label, one figure and one short line, so nothing is cut off on a phone. */}
      <Panel end tone={flagged ? "attention" : "default"} className={side}>
        <Label className={flagged ? "!text-waiting" : undefined}>{flagged ? "Check the out-turn" : "Weight"}</Label>
        <h2 className={`${figure} !font-mono`}>{inKg} in</h2>
        {outKg
          ? <span className="text-sm"><span className="num font-mono">{outKg}</span> out</span>
          : <span className="text-sm text-muted-foreground">Not weighed out yet</span>}
      </Panel>

      {segregated ? (
        <button
          type="button" onClick={() => go("pack")}
          className={clsx("panel text-left hover:bg-accent", packs.length > 0 && "panel-proven")}
        >
          <Label className={packs.length > 0 ? "!text-proven" : undefined}>
            <span className="num">{packs.length}</span> issued
          </Label>
          <span className={`font-display ${big}`}>Evidence pack</span>
          <span className="text-muted-foreground max-sm:hidden">{canExport ? "Issue or download" : "Download"}</span>
          <Go />
        </button>
      ) : (
        <Panel className={side}>
          <Label>Evidence pack</Label>
          <h2 className="text-[22px] leading-[1.1] sm:text-[28px]">No pack</h2>
          <span className="text-sm">EU segregated lots only</span>
        </Panel>
      )}

      {/* A lot that is not open takes no receipts, so it does not ask for them and does not raise the attention tone. */}
      <Panel end tone={canAdd && differ > 0 ? "attention" : "default"} className={side}>
        <Label className={canAdd && differ > 0 ? "!text-waiting" : undefined}>Receipts waiting</Label>
        <h2 className={`${figure} !font-mono`}>{waiting >= 100 ? "100+" : waiting} waiting</h2>
        {!canAdd ? (
          <span className="text-sm text-muted-foreground">This lot takes no more</span>
        ) : differ > 0 ? (
          <span className="text-sm"><span className="num font-mono">{differ}</span> {differ === 1 ? "AI estimate differs" : "AI estimates differ"}</span>
        ) : (
          <span className="text-sm text-muted-foreground">{waiting === 0 ? "Nothing is waiting" : "Add from the list"}</span>
        )}
      </Panel>
    </Hub>
  );
}
