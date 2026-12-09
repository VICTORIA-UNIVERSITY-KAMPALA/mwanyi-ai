"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Image from "next/image";
import { useRef, useState } from "react";
import { Hub, Label, Panel, StateTag } from "@/components/hub";
import { CherryCluster, CoffeeBranch } from "@/components/illustrations";
import { Button } from "@/components/ui";
import { db, saveAndQueue, storePhoto } from "@/lib/db";
import { syncNow } from "@/lib/sync";
import type { PlantingSession } from "@/lib/types";
import { uuidv7 } from "@/lib/uuid";

/* Words an agent would say aloud. The answer is an estimate, so each one starts with "looks". */
const SEVERITY = {
  none: "No problem seen",
  low: "Looks mild",
  moderate: "Looks moderate",
  high: "Looks serious",
} as const;

const STAMP = new Intl.DateTimeFormat("en-UG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** How sure the estimate is, as a whole percentage, or null when the answer did not say. */
const sure = (s: PlantingSession) => (s.confidence != null ? Math.round(s.confidence * 100) : null);

/** How sure the AI is, as a ruler of twenty marks. Ink, not verdigris: an estimate is not a proven fact. */
function SureScale({ pct }: { pct: number }) {
  return (
    <div aria-hidden="true" className="flex h-5 items-end gap-[3px]">
      {Array.from({ length: 20 }, (_, i) => (
        <span key={i} className={`w-[3px] bg-current ${i % 5 === 4 ? "h-full" : "h-3/5"} ${i < Math.round(pct / 5) ? "" : "opacity-20"}`} />
      ))}
    </div>
  );
}

/** The four corners of a camera frame. */
function Corners() {
  const c = "absolute size-7 border-current";
  return (
    <span aria-hidden="true">
      <span className={`${c} left-0 top-0 border-l-2 border-t-2`} />
      <span className={`${c} right-0 top-0 border-r-2 border-t-2`} />
      <span className={`${c} bottom-0 left-0 border-b-2 border-l-2`} />
      <span className={`${c} bottom-0 right-0 border-b-2 border-r-2`} />
    </span>
  );
}

/**
 * Plants: the Plant and Cherry Doctor (P1). The photo is taken offline and looked at after sync.
 * The answer is an AI estimate for the agronomist, never an instruction to spray,
 * so it is never drawn in the colour of a proven fact.
 *
 * One page: the photo in the centre because it is the job, four panels around it.
 */
export default function PlantingPage() {
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const sessions = useLiveQuery(() => db().plantingSessions.orderBy("recordedOfflineAt").reverse().limit(20).toArray(), []);
  // The list shows the last 20 only, so the waiting count reads the whole table.
  const waiting = useLiveQuery(
    async () => (await db().plantingSessions.toArray()).filter((s) => !s.aiRecommendation).length, []);

  /** Holds the chosen photo and a preview of it. The old preview is freed so the phone does not fill up. */
  function choose(file: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    setPhoto(file);
    setPreview(file ? URL.createObjectURL(file) : null);
  }

  async function save() {
    // A ref, not state: a second press in the same frame must see the lock, or the same photo is sent twice.
    if (!photo || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const id = uuidv7();
      await storePhoto(id, photo);
      const s: PlantingSession = {
        id, farmerId: null, plotId: null, featureType: "disease_pest_scan", photoBlobId: id,
        language: "en", recordedOfflineAt: new Date().toISOString(),
      };
      await saveAndQueue("planting_session", s);
    } finally {
      saving.current = false;
      setBusy(false);
    }
    choose(null); setJustSaved(true);
    // The file input keeps the old file name unless it is cleared by hand.
    // Focus goes back to it because the send button has just become unusable.
    if (input.current) { input.current.value = ""; input.current.focus(); }
    void syncNow();
  }

  const latest = sessions?.find((s) => s.aiRecommendation) ?? null;
  const latestSure = latest ? sure(latest) : null;
  const big = "text-[28px] leading-[1.05] sm:text-[34px]";
  const figure = "num font-mono text-[21px] font-medium tracking-tight sm:text-[28px]";
  // A list scrolls inside its own panel, never the page. It can take focus so a keyboard can scroll it.
  const scroll = "min-h-0 w-full flex-1 overflow-y-auto";

  return (
    <Hub motion>
      <title>Plants | Mwanyi Ai</title>

      {/* Centre: the one thing to do. A camera frame on one side, the words and the two actions on the other. */}
      <Panel centre tone="priority" className="justify-center">
        <div className="grid w-full min-h-0 items-center gap-5 sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] sm:gap-8">
          {/* The frame holds a drawing of a coffee branch until there is a real photo to show in its place. */}
          <div className="dark relative mx-auto aspect-square w-full max-w-[150px] sm:max-w-[300px]">
            <Corners />
            {preview ? (
              // A blob address from this phone: there is nothing for the image server to resize.
              <Image
                src={preview} unoptimized fill sizes="300px"
                alt="The plant photo you chose. It is not sent yet."
                className="object-cover p-2.5"
              />
            ) : (
              <CoffeeBranch className="absolute -inset-x-[8%] top-1/2 w-[116%] max-w-none -translate-y-1/2" />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <Label>AI plant doctor. Leaf, berry or twig</Label>
            <h1 className="text-[40px] leading-[0.95] sm:text-[clamp(52px,5.6vw,88px)]">Check a plant</h1>
            <p className="text-sm">Take one close photo. The AI looks at it and says what it sees and how sure it is.</p>
            {/* The file control itself is hidden from sight only; its label is the button a person presses. */}
            <input
              ref={input} id="photo" type="file" accept="image/*" capture="environment" className="peer sr-only"
              onChange={(e) => { choose(e.target.files?.[0] ?? null); setJustSaved(false); }}
            />
            <label
              htmlFor="photo"
              className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-md border border-current px-4 font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-current"
            >
              {photo ? "Take a different photo" : "Take a photo"}
            </label>
            {/* A button that cannot be pressed is dashed and says why. It keeps its focus, so the reason is read out. */}
            <Button why={!photo && "Send for checking. Take a photo first"} busy={busy} onClick={() => void save()}>
              {busy ? "Saving" : "Send for checking"}
            </Button>
            <p role="status" className="flex min-h-5 items-center gap-2 text-sm">
              {justSaved && (
                <>
                  <svg width="20" height="20" viewBox="0 0 52 52" fill="none" aria-hidden="true" className="shrink-0">
                    <circle cx="26" cy="26" r="25" stroke="currentColor" strokeWidth="2" />
                    <path className="tick-draw" d="M15 27l8 8 15-17" pathLength={1} stroke="currentColor" strokeWidth="4" />
                  </svg>
                  Saved on this phone. The answer comes when this phone has network.
                </>
              )}
            </p>
          </div>
        </div>
      </Panel>

      {/* Left top: the three things the AI knows how to look for, and how to give it a photo it can read. */}
      <Panel>
        <Label>What the AI looks for</Label>
        <div className="flex w-full items-center gap-4">
          <CherryCluster className="hidden w-24 shrink-0 lg:block" />
          <div className="min-w-0">
            <h2 className={big}>Three troubles</h2>
            <ul className="mt-2 text-sm">
              <li><span className="font-semibold">Leaf.</span> Coffee leaf rust</li>
              <li><span className="font-semibold">Berry.</span> Coffee berry disease</li>
              <li><span className="font-semibold">Twig.</span> Black coffee twig borer</li>
            </ul>
          </div>
        </div>
        <span className="text-sm text-muted-foreground">One part, close up and in focus</span>
      </Panel>

      {/* Right top: checks with no answer yet. Waiting is not an error. */}
      {waiting ? (
        <Panel end tone="attention">
          <Label className="!text-waiting">No answer yet</Label>
          <div className="flex flex-col items-end gap-2">
            <h2 className={`${figure} !font-mono`}>{waiting} waiting</h2>
            <StateTag state="waiting">Waiting</StateTag>
          </div>
          <span className="text-sm">Answers come on their own when the network returns</span>
        </Panel>
      ) : (
        <Panel end>
          <Label>No answer yet</Label>
          <h2 className={`${figure} !font-mono`}>None waiting</h2>
          <span className="text-sm text-muted-foreground">
            {sessions?.length ? "Every check has its answer" : "No checks sent yet"}
          </span>
        </Panel>
      )}

      {/* Left bottom: the newest answer in full. It is an estimate and says so. */}
      <Panel>
        <Label>Latest answer. AI estimate</Label>
        {latest ? (
          <div className={scroll} tabIndex={0} role="group" aria-label="Latest answer">
            <h2 className={big}>{latest.detectedCondition ?? "Not sure"}</h2>
            {latestSure != null && (
              <div className="mt-3 flex items-end gap-3">
                <p className="num font-mono text-[40px] font-medium leading-none tracking-tight">
                  {latestSure}<span className="ml-1 text-base text-muted-foreground">% sure</span>
                </p>
                <SureScale pct={latestSure} />
              </div>
            )}
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {latest.severityLevel && <StateTag state="neutral">{SEVERITY[latest.severityLevel]}</StateTag>}
              <span className="num font-mono text-[12px] text-muted-foreground">{STAMP.format(new Date(latest.recordedOfflineAt))}</span>
            </p>
            <p className="mt-3 text-sm">{latest.aiRecommendation}</p>
            <p className="mt-2 text-sm text-muted-foreground">This is an estimate, not an order to spray. Ask the agronomist.</p>
          </div>
        ) : (
          <>
            <h2 className={big}>No answer yet</h2>
            <span className="text-sm text-muted-foreground">The first answer shows here</span>
          </>
        )}
      </Panel>

      {/* Right bottom: the last 20 checks. The list scrolls inside the panel. */}
      <Panel end>
        <Label><span className="num">{sessions ? sessions.length : "–"}</span> on this phone</Label>
        <h2 className={big}>Past checks</h2>
        {sessions && sessions.length > 0 ? (
          <ul className={`${scroll} flex flex-col`} tabIndex={0} aria-label="Past checks, newest first">
            {sessions.map((s) => {
              const pct = sure(s);
              return (
                <li key={s.id} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 border-t border-border py-2 text-sm">
                  <span className="num font-mono text-[12px] text-muted-foreground">{STAMP.format(new Date(s.recordedOfflineAt))}</span>
                  {s.aiRecommendation ? (
                    <span>
                      <span className="font-semibold">{s.detectedCondition ?? "Not sure"}</span>
                      {s.severityLevel && <>. {SEVERITY[s.severityLevel]}</>}
                      . Estimate{pct != null && <>, <span className="num font-mono">{pct} %</span> sure</>}
                    </span>
                  ) : (
                    <StateTag state="waiting">Waiting</StateTag>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <span className="text-sm text-muted-foreground">None yet</span>
        )}
      </Panel>
    </Hub>
  );
}
