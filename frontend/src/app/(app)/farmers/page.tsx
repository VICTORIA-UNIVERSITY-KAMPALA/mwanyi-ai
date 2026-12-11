"use client";

import { useSettle } from "@/components/settle";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { PlotShape } from "@/components/evidence";
import { Hub, Label, Panel, StateTag, type State } from "@/components/hub";
import { Photo } from "@/components/photo";
import { Hold, Unknown, lastSyncAt } from "@/components/states";
import { CountChips, Field, Input } from "@/components/ui";
import { db } from "@/lib/db";
import type { Farmer, Plot, RiskStatus } from "@/lib/types";

/** The server's screening result as a state: a word, a shape and a line, never colour alone. */
const RISK: Record<RiskStatus, { state: State; label: string }> = {
  low_risk: { state: "proven", label: "Low risk" },
  needs_review: { state: "waiting", label: "Needs review" },
  high_risk: { state: "refused", label: "High risk" },
  not_screened: { state: "waiting", label: "Not screened yet" },
};

/** The list stops here so a large register stays quick on a small phone. Search narrows it. */
const LIMIT = 200;

/**
 * Farmers. One page: the search and the list in the centre, four panels around it.
 * Everything here reads from the phone, so it works with no network.
 * The ornament is the evidence: each farmer's real plot outline sits beside its screening state.
 */
export default function FarmersPage() {
  const settle = useSettle<HTMLUListElement>();
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "unsent" | "unmapped" | "eu">("all");
  const data = useLiveQuery(async () => {
    const d = db();
    const [farmers, plots, pending, consents, syncedAt] = await Promise.all([
      d.farmers.toArray(), d.plots.toArray(), d.outbox.toArray(), d.consents.toArray(), lastSyncAt(),
    ]);
    const unsent = new Set(pending.map((o) => o.id));
    const consented = new Set(consents.filter((c) => c.granted).map((c) => c.farmerId));
    // False until this phone has finished a sync. Before that an empty list is not a true zero.
    return { farmers, plots, unsent, consented, synced: syncedAt !== null };
  }, []);

  const needle = q.trim().toLowerCase();
  const all = data?.farmers ?? [];

  // Plots are grouped once, so a long list does not search every plot for every row.
  const plotsOf = new Map<string, Plot[]>();
  for (const p of data?.plots ?? []) plotsOf.set(p.farmerId, [...(plotsOf.get(p.farmerId) ?? []), p]);

  // The filters, each with how many farmers it keeps. EU ready means the same as on Buy: a low risk plot and consent.
  const isEu = (f: Farmer) => !!data?.consented.has(f.id) && !!plotsOf.get(f.id)?.some((p) => p.riskStatus === "low_risk");
  const KEEP = {
    all: () => true,
    unsent: (f: Farmer) => !!data?.unsent.has(f.id),
    unmapped: (f: Farmer) => !plotsOf.has(f.id),
    eu: isEu,
  } as const;
  const found = all.filter((f) => !needle || f.fullName.toLowerCase().includes(needle) || (f.phone ?? "").includes(needle));
  const farmers = found.filter(KEEP[show]).sort((a, b) => a.fullName.localeCompare(b.fullName));

  // Every figure on the side panels is counted from the records on this phone.
  const total = all.length;
  const mapped = all.filter((f) => plotsOf.has(f.id)).length;
  const notMapped = total - mapped;
  const unsent = all.filter((f) => data!.unsent.has(f.id)).length;
  // EU ready means the same here as on the Buy screen: a low risk plot and recorded consent.
  const euReady = all.filter(
    (f) => data!.consented.has(f.id) && plotsOf.get(f.id)?.some((p) => p.riskStatus === "low_risk"),
  ).length;

  const big = "text-[30px] leading-[1.05] sm:text-[38px]";
  const figure = "num font-mono text-[21px] font-medium tracking-tight sm:text-[28px]";

  // The counts are known once the phone holds a farmer, or once a sync has finished and found none.
  // Until then a figure is a dash, because the list may simply not have come down yet.
  const known = !!data && (total > 0 || data.synced);
  // The figure line of a side panel: a grey block holds the whole line while the phone reads, so no half
  // sentence is shown. After that it is the count, or a dash while nothing is known.
  const line = (n: number, words: string) => (!data ? <Hold className="w-32" say="Loading" /> : <>{known ? n : <Unknown />} {words}</>);
  const notYet = "Not on this phone yet";

  const message = !data ? "Loading"
    : total === 0 && !data.synced ? "No farmers on this phone yet. The list comes down when this phone next reaches the server. You can register a farmer now."
    : total === 0 ? "No farmers on this phone yet. Register the first one."
    : farmers.length === 0 && show !== "all" ? "No farmer here with this filter. Press All to see everyone."
    : farmers.length === 0 ? "No farmer with that name or number on this phone."
    : farmers.length > LIMIT ? `Showing the first ${LIMIT}. Search to find the others.`
    : "";

  return (
    // On a phone the centre takes three parts in five, not two in four, so the list has room to scroll.
    <Hub motion>
      <title>Farmers | Mwanyi Ai</title>
      <Panel centre className="!justify-start gap-3">
        <div className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
          <h1 className="text-[36px] leading-none sm:text-[48px]">Farmers</h1>
          {data && total > 0 && (
            <Label>
              {needle ? <><span className="num">{farmers.length}</span> of <span className="num">{total}</span> match</> : "A to Z"}
            </Label>
          )}
        </div>
        <div className="w-full">
          <Field label="Search by name or phone" htmlFor="q">
            <Input id="q" type="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
          </Field>
        </div>

        {data && total > 0 && (
          <CountChips
            label="Show" value={show} onChange={setShow}
            options={[
              { key: "all", label: "All", count: found.length },
              { key: "unsent", label: "Not sent", count: found.filter(KEEP.unsent).length },
              { key: "unmapped", label: "No plot", count: found.filter(KEEP.unmapped).length },
              { key: "eu", label: "EU ready", count: found.filter(KEEP.eu).length },
            ]}
          />
        )}

        {!data && (
          // Holding blocks keep the list's place while the phone reads its records.
          <div aria-hidden="true" className="flex w-full flex-col gap-px">
            <div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" /><div className="h-14 bg-muted-foreground/20" />
          </div>
        )}

        {farmers.length > 0 && (
          // The list scrolls inside the panel, never the page. The rows open nothing, so the
          // region itself takes focus and a keyboard can scroll it.
          <div role="region" aria-label="Farmer list" tabIndex={0} className="min-h-0 w-full flex-1 overflow-auto border-t border-border">
            <ul ref={settle} className="flex flex-col">
              {farmers.slice(0, LIMIT).map((f) => {
                const plots = plotsOf.get(f.id) ?? [];
                return (
                  <li key={f.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-border py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold">{f.fullName}</p>
                      <p className="num font-mono text-sm text-muted-foreground">
                        {f.phone ?? "no phone"}{f.maaifRegistrationNo ? `, MAAIF ${f.maaifRegistrationNo}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      {data!.unsent.has(f.id) && <StateTag state="waiting">Not sent yet</StateTag>}
                      {plots.length === 0 ? <StateTag state="neutral">No plot mapped</StateTag> : plots.map((p) => (
                        <span key={p.id} className="flex items-center gap-2">
                          {/* The outline is the plot's own boundary. Verdigris only once it is screened low risk. */}
                          <PlotShape geom={p.geom} size={32} className={p.riskStatus === "low_risk" ? "text-proven" : "text-muted-foreground"} />
                          <StateTag state={RISK[p.riskStatus].state}>
                            <span className="num">{p.areaHectares.toFixed(2)} ha</span>, {RISK[p.riskStatus].label}
                          </StateTag>
                        </span>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Always on the page, so a screen reader hears it when a search finds nothing. */}
        <p role="status" className="text-muted-foreground">{message}</p>
        {/* Only while there is nobody on the list: ripe cherry in a farmer's hands, in the room the list will take.
            Decoration, so its alt is empty; the sentence above says what to do. Left out where there is no room. */}
        {data && total === 0 && <Photo id="hands" alt="" sizes="190px" className="empty-photo m-auto" fit />}
      </Panel>

      <Panel tone="priority" href="/farmers/new">
        <Label>Not on the list</Label>
        <h2 className={big}>Register a farmer</h2>
      </Panel>

      <Panel end>
        <Label>On this phone</Label>
        <h2 className={`${figure} !font-mono`}>{line(total, total === 1 ? "farmer" : "farmers")}</h2>
        {/* While the phone reads, a block holds this line, so the panel does not grow when the tag arrives. */}
        {!data ? (
          <span aria-hidden="true" className="h-7 w-24 bg-muted-foreground/20" />
        ) : unsent > 0 ? (
          <StateTag state="waiting"><span className="num">{unsent}</span> not sent yet</StateTag>
        ) : total > 0 ? (
          <StateTag state="proven">All sent</StateTag>
        ) : (
          <span className="text-muted-foreground">{known ? "None yet" : notYet}</span>
        )}
      </Panel>

      <Panel>
        <Label>Plots</Label>
        <h2 className={`${figure} !font-mono`}>{line(mapped, "mapped")}</h2>
        {!data ? (
          <span aria-hidden="true" className="h-7 w-24 bg-muted-foreground/20" />
        ) : notMapped > 0 ? (
          <StateTag state="neutral"><span className="num">{notMapped}</span> not mapped</StateTag>
        ) : (
          <span className="text-muted-foreground">{total > 0 ? "Every farmer has a plot" : known ? "None yet" : notYet}</span>
        )}
      </Panel>

      <Panel end tone={euReady > 0 ? "proven" : "default"}>
        <Label className={euReady > 0 ? "!text-proven" : undefined}>Can sell to the EU</Label>
        <h2 className={`${figure} !font-mono`}>{line(euReady, "EU ready")}</h2>
        <span className="text-muted-foreground">Low risk plot and consent</span>
      </Panel>
    </Hub>
  );
}
