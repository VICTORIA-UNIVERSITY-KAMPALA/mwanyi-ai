"use client";

import { useSettle } from "@/components/settle";
import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "@/components/app-shell";
import { Ticks, useCountUp } from "@/components/evidence";
import { Swap, shake } from "@/components/feedback";
import { Hub, Label, Panel, StateTag, type PanelTone } from "@/components/hub";
import { Photo } from "@/components/photo";
import { Hold, LastKnown, NoConnection, isOffline, lastSyncAt } from "@/components/states";
import { Button, Field, Input } from "@/components/ui";
import { useLoad } from "@/lib/hooks";
import { api, ApiError } from "@/lib/api";
import { db } from "@/lib/db";

interface LotRow { id: string; eudr_stream: "eudr_segregated" | "conventional"; input_weight_kg: string; status: string }
interface ReviewItem {
  plot: { id: string; plot_name: string | null; area_hectares: string; overlap_flag: boolean };
  farmer_name: string;
  checks: { provider: string; dataset_version: string | null; result: string; checked_at: string }[];
}

const DAY = new Intl.DateTimeFormat("en-UG", { weekday: "short", day: "numeric", month: "short" });
const STAMP = new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short", year: "numeric" });
// The day and the time of this phone's last sync, for the note shown when there is no connection.
const SYNCED = new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

/** A figure that has not been read yet is a dash, never a zero that could be taken as true. */
const DASH = "–";

/**
 * Office home. One page: the plots that wait for a decision sit in the centre because
 * deciding them is the job, and four panels of real figures sit around them.
 * Farmers and plots are counted on this device. Lots and the review list come from the server.
 */
export default function DashboardPage() {
  const settle = useSettle<HTMLUListElement>();
  const session = useSession();
  const canReview = session?.role === "org_admin" || session?.role === "exporter_manager";
  const local = useLiveQuery(async () => {
    const d = db();
    const [farmers, plots, syncedAt] = await Promise.all([d.farmers.count(), d.plots.toArray(), lastSyncAt()]);
    const by = (s: string) => plots.filter((p) => p.riskStatus === s).length;
    return {
      farmers, plots: plots.length, mappedFarmers: new Set(plots.map((p) => p.farmerId)).size,
      low: by("low_risk"), review: by("needs_review"), high: by("high_risk"), unscreened: by("not_screened"),
      // Null until this phone has finished a sync. Before that an empty table is not a true zero.
      syncedAt,
    };
  }, []);
  const [lots, setLots] = useState<LotRow[] | null>(null);
  const [queue, setQueue] = useState<ReviewItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // True when the last read never reached the server. That is a lost connection, not a refusal.
  const [offline, setOffline] = useState(false);
  // The row whose decision form is open. Undefined means the first row, an empty string means none.
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  // The last thing that happened, said aloud by the status line.
  const [said, setSaid] = useState("");
  // Counts the times focus must be put back on the page, because the control that held it has gone.
  const [refocus, setRefocus] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // Reads the server and gives back the review list, or null when the read failed.
  const fetchAll = useCallback(async () => {
    try {
      const [l, q] = await Promise.all([api<LotRow[]>("/v1/lots"), api<ReviewItem[]>("/v1/farmers/plots/review")]);
      setLots(l); setQueue(q); setError(null); setOffline(false);
      return q;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load.");
      setOffline(isOffline(e));
      return null;
    }
  }, []);
  const load = useCallback(async () => { await fetchAll(); }, [fetchAll]);
  useLoad(load);

  // A saved decision removes its row and its buttons. Focus goes to the next plot, or to the title
  // when none is left, so a keyboard user does not start again from the top of the page.
  useEffect(() => {
    if (refocus === 0) return;
    (list.current?.querySelector<HTMLElement>("button[aria-expanded]") ?? heading.current)?.focus();
  }, [refocus]);

  // The next plot in the list opens by itself, so the reviewer keeps going.
  const saved = (item: ReviewItem) => {
    setChosen(undefined);
    setSaid(`Decision saved for ${item.farmer_name}, ${item.plot.plot_name ?? "plot"}.`);
  };

  const weights = (s: string) => (lots ?? []).filter((l) => l.eudr_stream === s).map((l) => Number(l.input_weight_kg));
  const euWeights = weights("eudr_segregated");
  const euKg = euWeights.reduce((t, w) => t + w, 0);
  const convKg = weights("conventional").reduce((t, w) => t + w, 0);
  const shownEuKg = useCountUp(euKg).toFixed(1);
  const pct = local && local.farmers ? Math.round((local.mappedFarmers / local.farmers) * 100) : 0;

  const waitingCount = queue?.length ?? 0;
  const openId = chosen ?? queue?.[0]?.plot.id;
  // The centre holds a list while there is one to show or one still loading. Otherwise it holds one large line.
  const listing = waitingCount > 0 || (queue === null && !error);
  // The first read failed, so there is no list and no honest count to show.
  const failed = queue === null && !!error;
  // No connection and nothing read yet. The centre steps back to a neutral note: it is not a refusal,
  // and it is not the job, so it takes neither the ink fill nor the large line.
  const cut = failed && offline;
  // The server has not answered yet. Its figures are held by grey blocks, never by a dash or a zero.
  const loading = queue === null && !error;
  // The server cannot be reached, so every figure still shown comes from this phone's own records.
  const fromPhone = !!error && offline;
  // A count from this phone is known once it holds a record, or once a sync has finished and found none.
  const farmersKnown = !!local && (local.farmers > 0 || local.syncedAt !== null);
  const plotsKnown = !!local && (local.plots > 0 || local.syncedAt !== null);
  // While the first sync may still be running, an empty phone holds its place with a block.
  const farmersHeld = !local || (!farmersKnown && loading);
  const plotsHeld = !local || (!plotsKnown && loading);

  // The plots panel takes the worst state it holds, and its label says that state in words.
  const plotsTone: PanelTone = !local ? "default"
    : local.high > 0 ? "refused"
    : local.unscreened + local.review > 0 ? "attention"
    : local.plots > 0 ? "proven" : "default";
  // A plot that is screened and waits for a decision is not "not screened", so the two causes have their own words.
  const plotsState = !local ? null
    : plotsTone === "refused" ? "High risk found"
    : plotsTone === "attention" ? (local.unscreened > 0 ? "Not all screened" : "Some need review")
    : plotsTone === "proven" ? "All screened" : null;
  const plotsInk = { default: undefined, refused: "!text-refused", attention: "!text-waiting", proven: "!text-proven", priority: undefined }[plotsTone];

  const big = "text-[30px] leading-[1.05] sm:text-[38px]";
  const figure = "num font-mono text-[21px] font-medium tracking-tight sm:text-[28px]";
  // On a phone a side panel is short. Its lines are stacked from the top with a small gap, so the
  // last line is not cut and does not run under the panel number in the bottom corner.
  const side = "max-sm:!justify-start max-sm:gap-1";
  // With no connection the note in the centre says it in full, so this line is for a screen reader only.
  const message = cut ? "No connection." : error ? `${error} Figures from this device are still shown.` : queue === null ? "Loading" : said;

  return (
    // On a phone the centre takes five parts in nine. The review list has room to scroll, and each
    // side panel is still tall enough to show its three lines.
    <Hub motion>
      <title>Today | Mwanyi Ai</title>
      {/* With no connection the centre is open ground with a short note. If the window is very short it scrolls, so the button is never cut off. */}
      <Panel
        centre tone={cut ? "default" : "priority"}
        className={cut ? "!justify-start gap-3 overflow-y-auto" : listing ? "!justify-start gap-3" : "items-center justify-center gap-3.5 text-center"}
      >
        {/* Only when every plot has its decision: a cluster of Ugandan cherry, cut to a circle, above the day.
            Decoration, so its alt is empty. Left out where the panel has no room for it. */}
        {queue?.length === 0 && <Photo id="cluster" sizes="150px" className="empty-photo" fit />}
        <div className={listing || cut ? "flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1.5" : "flex flex-col items-center gap-2"}>
          <Label>{session?.orgName ?? "Today"}. {DAY.format(new Date())}</Label>
          {waitingCount > 0 && <StateTag state="waiting"><span className="num">{waitingCount}</span> waiting</StateTag>}
        </div>
        {/* The title can take focus from the script, for when the control that held focus is removed. */}
        <h1 ref={heading} tabIndex={-1} className={listing || cut ? "text-[40px] leading-none sm:text-[clamp(48px,5vw,80px)]" : "text-[52px] leading-[0.95] sm:text-[clamp(64px,7vw,112px)]"}>
          {cut ? "Today" : failed ? "Could not load" : queue?.length === 0 ? "Nothing to review" : "Review plots"}
        </h1>

        {cut && (
          // The note stays in place while it tries again, so the ink panel does not flash in and out.
          <NoConnection
            onRetry={async () => {
              // When the read works the note and its button go, so focus moves to the title.
              if (await fetchAll()) heading.current?.focus();
            }}
          >
            The review list and the lots need the server. Farmers and plots below are read from this phone
            {local?.syncedAt ? <>, last brought down on <span className="num">{SYNCED.format(local.syncedAt)}</span></> : null}.
          </NoConnection>
        )}

        {failed && !cut && (
          // The panel must not name a job that cannot be done. It offers the one useful action.
          <Button
            type="button"
            onClick={() => {
              // Clearing the error brings back the holding blocks and the word "Loading" while the read runs.
              setError(null);
              heading.current?.focus();
              void load();
            }}
          >
            Try again
          </Button>
        )}

        {queue === null && !error && (
          // Holding blocks keep the list's place until the server answers.
          <div aria-hidden="true" className="flex w-full flex-col gap-px">
            <div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" />
          </div>
        )}

        {queue?.length === 0 && <p className="max-w-md">Every screened plot has a decision. New ones appear here.</p>}

        {waitingCount > 0 && (
          // The list scrolls inside the panel, never the page. The region takes focus so a keyboard can scroll it.
          <div
            ref={list} role="region" aria-label="Plots needing a decision" tabIndex={0}
            className="min-h-0 w-full flex-1 overflow-auto border-t border-muted-foreground/40 focus-visible:-outline-offset-2"
          >
            <p className="py-3 text-sm">
              Screening is evidence, not a verdict. Look at each plot and record your decision and your reason. Coffee from these plots stays conventional until you do.
              {session && !canReview && " An exporter manager or an admin records the decision."}
            </p>
            <ul ref={settle} className="flex flex-col">
              {queue!.map((item) => (
                <ReviewRow
                  key={item.plot.id} item={item} canReview={!!canReview} open={openId === item.plot.id}
                  onToggle={() => {
                    // An old "saved" line is no longer current once the reviewer moves on.
                    setSaid("");
                    setChosen(openId === item.plot.id ? "" : item.plot.id);
                  }}
                  // The status line is emptied first, so the same words are announced again for a second plot.
                  onStart={() => setSaid("")}
                  onDone={async () => {
                    saved(item);
                    await fetchAll();
                    setRefocus((n) => n + 1);
                  }}
                  onUnsure={async () => {
                    // The answer was lost, so the list is the only proof of whether the decision was stored.
                    const q = await fetchAll();
                    if (!q) return "unknown";
                    if (q.some((i) => i.plot.id === item.plot.id)) return "waiting";
                    saved(item);
                    setRefocus((n) => n + 1);
                    return "gone";
                  }}
                />
              ))}
            </ul>
          </div>
        )}

        {/* Always on the page, so a screen reader hears a saved decision or a failed load. */}
        <p role="status" className={cut ? "sr-only" : "font-medium"}>{message}</p>
      </Panel>

      <Panel href="/farmers" className={side}>
        <Label>{farmersHeld ? <Hold /> : <><span className="num">{farmersKnown ? local!.farmers : DASH}</span> registered</>}</Label>
        <h2 className={big}>Farmers</h2>
        {/* The phone line is shorter so it stays on one line, clear of the panel number and arrow. */}
        <span className="max-sm:text-sm">
          {farmersHeld ? <Hold className="w-28" /> : !farmersKnown ? "Not on this phone yet" : (
            <>
              <span className="num font-mono">{pct} %</span>{" "}
              <span className="sm:hidden">mapped</span><span className="max-sm:hidden">have a mapped plot</span>
            </>
          )}
        </span>
        {/* A figure shown with no connection says where it comes from. */}
        {farmersKnown && fromPhone && <LastKnown />}
      </Panel>

      <Panel end tone={plotsTone} className={side}>
        {/* On a phone the word "Plots" is kept for a screen reader only, so the state fits on one line. */}
        <Label className={plotsInk}>
          {plotsState ? <><span className="max-sm:sr-only">Plots. </span>{plotsState}</> : "Plots"}
        </Label>
        <h2 className={`${figure} !font-mono`}>{plotsHeld ? <Hold className="w-28" say="Loading" /> : <>{plotsKnown ? local!.plots : DASH} mapped</>}</h2>
        {/* The worst count comes first, so it is the last to be lost if the line runs long. */}
        <span className="text-sm max-sm:text-[12px] max-sm:leading-snug">
          {plotsHeld ? <Hold className="w-32" /> : !plotsKnown ? "Not on this phone yet" : (
            <>
              {local!.high > 0 && <><span className="num font-mono">{local!.high}</span> high risk, </>}
              {local!.review > 0 && <><span className="num font-mono">{local!.review}</span> to review, </>}
              <span className="num font-mono">{local!.unscreened}</span> not screened, <span className="num font-mono">{local!.low}</span> low risk
            </>
          )}
        </span>
        {plotsKnown && fromPhone && <LastKnown />}
      </Panel>

      <Panel tone={lots && euKg > 0 ? "proven" : "default"} className={side}>
        <Label className={lots && euKg > 0 ? "!text-proven" : undefined}>In EU segregated lots</Label>
        <div className="flex flex-col gap-3">
          <h2 className="num !font-mono font-medium leading-none tracking-tight">
            <span className={shownEuKg.length > 6 ? "text-[24px] sm:text-[30px]" : "text-[30px] sm:text-[40px]"}>{lots ? shownEuKg : loading ? <Hold className="w-20" say="Loading" /> : DASH}</span>
            <span className="ml-1.5 text-base text-muted-foreground">kg</span>
          </h2>
          {/* One mark per EU lot, as tall as its weight. There is no room for it on a phone.
              While the lots load, an empty band keeps the marks' place, so the row of panels does not grow when they arrive. */}
          {loading ? <span aria-hidden="true" className="h-9 max-sm:hidden" /> : <Ticks values={euWeights} className="max-sm:hidden" />}
        </div>
        <span className="text-sm text-muted-foreground">
          {!lots ? (fromPhone ? "Needs a connection" : "Input weight") : euWeights.length === 0 ? "No EU lots yet" : <><span className="num font-mono">{euWeights.length}</span> {euWeights.length === 1 ? "lot" : "lots"}, input weight</>}
        </span>
      </Panel>

      <Panel end href="/lots" className={side}>
        <Label>{loading ? <Hold /> : <><span className="num">{lots ? lots.length : DASH}</span> {lots?.length === 1 ? "lot" : "lots"} in all</>}</Label>
        <h2 className={big}>Lots</h2>
        <span className="max-sm:text-sm">
          {loading ? <Hold className="w-32" /> : !lots && fromPhone ? "Needs a connection" : (
            <><span className="num font-mono">{lots ? convKg.toFixed(1) : DASH} kg</span> conventional</>
          )}
        </span>
      </Panel>
    </Hub>
  );
}

function ReviewRow({
  item, canReview, open, onToggle, onStart, onDone, onUnsure,
}: {
  item: ReviewItem; canReview: boolean; open: boolean; onToggle: () => void;
  /** A save has begun. */
  onStart: () => void;
  /** The server stored the decision. Resolves when the list has been read again. */
  onDone: () => Promise<void>;
  /** The answer did not arrive. Reads the list again and says whether this plot is still on it. */
  onUnsure: () => Promise<"gone" | "waiting" | "unknown">;
}) {
  const [note, setNote] = useState("");
  // A reason that is too short is marked on the field. A failed save is said beside the buttons.
  const [noteError, setNoteError] = useState("");
  const [saveError, setSaveError] = useState("");
  // The save never reached the server. Its message is shown as a lost connection, not as a refusal.
  const [saveCut, setSaveCut] = useState(false);
  // The list was read again after a lost save and this plot is still on it, so it is certain that nothing was stored.
  const [stillWaiting, setStillWaiting] = useState(false);
  // The decision being saved, so only its button says "Saving". The other one just waits.
  const [doing, setDoing] = useState<"low_risk" | "high_risk" | null>(null);
  const busy = doing !== null;
  // A ref, not state: a second press in the same frame must see the lock before React re-renders.
  const sending = useRef(false);
  const last = item.checks[0];
  const id = `note-${item.plot.id}`;

  async function decide(decision: "low_risk" | "high_risk", from: Element) {
    if (sending.current) return;
    if (note.trim().length < 10) {
      setNoteError("Write your reason, at least a short sentence. It is kept with the plot.");
      setSaveError("");
      // Put the reviewer back on the field that needs fixing. The field was refused, so it shakes once.
      const field = document.getElementById(id);
      field?.focus();
      shake(field);
      return;
    }
    sending.current = true;
    setDoing(decision); setNoteError(""); setSaveError(""); setSaveCut(false); setStillWaiting(false);
    onStart();
    try {
      await api(`/v1/farmers/plots/${item.plot.id}/risk-review`, { method: "POST", json: { decision, note: note.trim() } });
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        // The server read the request and refused it, so it is certain that nothing was stored.
        // The button that was pressed shakes once. The message under it stands still, so one thing moves.
        setSaveError(`${e.message} Nothing was saved. Try again.`);
        shake(from);
      } else {
        // A lost connection (status 0) or a server fault can come after the decision was stored.
        // The screen must not say "nothing was saved" unless the list proves it.
        const why = e instanceof ApiError ? e.message : "Could not save.";
        setSaveCut(isOffline(e));
        const now = await onUnsure();
        if (now === "waiting") setSaveError(`${why} This plot is still waiting, so nothing was saved. Try again.`);
        if (now === "unknown") setSaveError(`${why} The decision may have been saved. Check the list before you try again.`);
      }
      sending.current = false;
      setDoing(null);
      return;
    }
    // The buttons stay off until the list is read again, so one decision cannot be sent twice.
    await onDone();
    sending.current = false;
    setDoing(null);
  }

  /** Reads the list again after a save that got no answer. The list is the proof of whether the decision was stored. */
  async function recheck() {
    const now = await onUnsure();
    // "gone" removes this row, and "unknown" leaves the note where it is, with the time of this try beside its button.
    if (now === "waiting") { setSaveError(""); setSaveCut(false); setStillWaiting(true); }
  }

  const head = (
    <>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-semibold">{item.farmer_name}</span>
        <span className="num font-mono text-sm">{item.plot.plot_name ?? "Plot"}, {Number(item.plot.area_hectares).toFixed(2)} ha</span>
        <StateTag state="waiting">Needs review</StateTag>
        {item.plot.overlap_flag && <StateTag state="waiting">Overlaps another plot</StateTag>}
      </span>
      {last && (
        <span className="num text-sm text-muted-foreground">
          Screened by {last.provider}{last.dataset_version ? ` (${last.dataset_version})` : ""} on {STAMP.format(new Date(last.checked_at))}: {last.result.replace("_", " ")}
        </span>
      )}
    </>
  );

  if (!canReview) {
    return <li className="flex min-h-14 flex-col justify-center gap-1.5 border-b border-muted-foreground/40 py-2.5">{head}</li>;
  }

  return (
    <li className="flex flex-col border-b border-muted-foreground/40">
      {/* One form is open at a time, so the list stays short enough to read on a phone. */}
      <button
        type="button" aria-expanded={open} aria-controls={open ? `decide-${item.plot.id}` : undefined} onClick={onToggle}
        className="flex min-h-14 w-full flex-col items-start justify-center gap-1.5 py-2.5 text-left focus-visible:-outline-offset-2"
      >
        {head}
        <span className="text-sm font-medium underline underline-offset-4">{open ? "Close" : "Decide"}</span>
      </button>
      {open && (
        <div id={`decide-${item.plot.id}`} className="flex flex-col gap-3 pb-4">
          <Field label="Your reason" htmlFor={id} hint="What you checked and what you saw.">
            <Input
              id={id} value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off"
              aria-invalid={noteError ? true : undefined}
              aria-describedby={noteError ? `${id}-error ${id}-hint` : `${id}-hint`}
            />
          </Field>
          {/* The error is written here, not through Field, because Field's cherry is too dark to read on the ink panel. */}
          {noteError && <p id={`${id}-error`} role="alert" className="text-sm font-medium text-refused">{noteError}</p>}
          <div className="flex flex-wrap gap-3">
            {/* Each label keeps its width while it says "Saving", so the button beside it does not move. */}
            <Button type="button" busy={busy} onClick={(e) => void decide("low_risk", e.currentTarget)}>
              <Swap show={doing === "low_risk" ? "busy" : "idle"} lines={{ idle: "Accept as low risk", busy: "Saving" }} />
            </Button>
            <Button type="button" busy={busy} onClick={(e) => void decide("high_risk", e.currentTarget)}>
              <Swap show={doing === "high_risk" ? "busy" : "idle"} lines={{ idle: "Mark high risk", busy: "Saving" }} />
            </Button>
          </div>
          {/* A save that never reached the server is not a refusal: the same words, in the neutral note. */}
          {saveError && (saveCut
            ? <NoConnection alert onRetry={recheck} retryLabel="Read the list again">{saveError}</NoConnection>
            : <p role="alert" className="panel panel-refused still !flex-none !p-3 font-medium">{saveError}</p>)}
          {stillWaiting && <p role="status" className="text-sm font-medium">The list was read again. This plot is still waiting, so nothing was saved. Decide again.</p>}
        </div>
      )}
    </li>
  );
}
