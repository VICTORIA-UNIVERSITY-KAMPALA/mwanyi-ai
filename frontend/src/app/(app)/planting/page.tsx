"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AssistantMark } from "@/components/assistant-mark";
import { db, saveAndQueue, storePhoto } from "@/lib/db";
import { t } from "@/lib/i18n";
import { syncNow } from "@/lib/sync";
import { useAssistantLang } from "@/lib/assistant-lang";
import type { PlantingSession } from "@/lib/types";
import { uuidv7 } from "@/lib/uuid";

/*
 * The Assistant (was "Plants"). Rebuilt on 10 Dec 2026 from the owner's approved mock.
 *
 * One conversation in one column. You ask in words or show it a photo; it answers with advice or an estimate.
 * Its answers hang from a stem down the left, under its mark, in milk cards with a dotted edge: dotted is the
 * mark of an AI estimate, beside solid (proven) and dashed (waiting). An estimate is never verdigris.
 *
 * An all-round coffee helper, not only a photo checker (docs/FEATURES.md v1.4, section B). Every question, in
 * words or with a photo, is a planting session in the outbox: saved offline, sent on sync, answered when the
 * server has an answer (pulled back by lib/sync.ts). Words alone go as the server's "agronomy_copilot"; words with
 * a photo go with the photo check. A question can be about one farmer and plot, so the answer can use their
 * records. Until the server answers written questions (Saidi and Eden), they wait with an honest note.
 *
 * The conversation scrolls inside its own space with no scroll bar; its edges fade so nothing is cut by the
 * title or the ask bar. When you are not at the newest message, an arrow takes you there.
 */

const SEVERITY = {
  none: "No problem seen",
  low: "Looks mild",
  moderate: "Looks moderate",
  high: "Looks serious",
} as const;

const TIME = new Intl.DateTimeFormat("en-UG", { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-UG", { weekday: "long", day: "numeric", month: "long" });

/** Written questions kept on this phone before 11 Dec 2026. Moved into the outbox once, then removed. */
interface Question { id: string; text: string; at: string }
const OLD_QUESTIONS = "assistantQuestions";

/** The five topics. "Sick plant" opens the camera; the rest start a question the person can change. */
const TOPICS: { name: string; ask: string | null }[] = [
  { name: "Prices", ask: "What is a fair price for my coffee today?" },
  { name: "Drying", ask: "How long should I dry my kiboko, and what if it rains?" },
  { name: "Sick plant", ask: null },
  { name: "Selling", ask: "When and where should I sell my coffee?" },
  { name: "Quality", ask: "Why was my grade cut, and what should I change?" },
];

function useOnline(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const set = () => setOn(navigator.onLine);
    set();
    window.addEventListener("online", set);
    window.addEventListener("offline", set);
    return () => { window.removeEventListener("online", set); window.removeEventListener("offline", set); };
  }, []);
  return on;
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t("assistant.today");
  if (d.toDateString() === y.toDateString()) return t("assistant.yesterday");
  return DAY.format(d);
}

/** How sure the estimate is, as a ruler of twenty marks. Ink, never verdigris. */
function SureScale({ pct }: { pct: number }) {
  return (
    <span aria-hidden="true" className="flex h-[18px] items-end gap-[3px]">
      {Array.from({ length: 20 }, (_, i) => (
        <span key={i} className={`w-[3px] bg-current ${i % 5 === 4 ? "h-full" : "h-3/5"} ${i < Math.round(pct / 5) ? "" : "opacity-20"}`} />
      ))}
    </span>
  );
}

/** A photo kept on this phone, shown from its stored blob. The address is freed when it leaves the screen. */
function StoredPhoto({ id }: { id: string }) {
  const blob = useLiveQuery(() => db().photos.get(id), [id])?.blob;
  const src = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  // eslint-disable-next-line @next/next/no-img-element -- a blob from this phone: there is nothing to optimise
  return src ? <img src={src} alt="Your plant photo" className="size-full object-cover" /> : <span className="block size-full bg-stone" />;
}

/** Something the Assistant says: its mark on the stem, then a milk card with a dotted edge. */
function Said({ tag, quiet, children }: { tag?: string; quiet?: boolean; children: ReactNode }) {
  return (
    <li className="as-ai">
      <AssistantMark quiet={quiet} className="as-mark" />
      <div className={`as-card ${quiet ? "as-card-quiet" : ""}`}>
        <p className="flex items-center justify-between gap-3">
          <span className="as-label">Assistant</span>
          {tag && <span className="as-tag">{tag}</span>}
        </p>
        {children}
      </div>
    </li>
  );
}

/** What you sent: a bubble of words or your photo, on the right, with its time and whether it has left the phone. */
function Sent({ children, meta }: { children: ReactNode; meta: ReactNode }) {
  return (
    <li className="as-you">
      {children}
      <p className="as-meta">{meta}</p>
    </li>
  );
}

/** Why there is no answer yet, told apart: no network, the phone has not sent it, or the server has not answered. */
function Waiting({ queued, online, written }: { queued: boolean; online: boolean; written: boolean }) {
  const why = queued
    ? online ? "Not sent yet. The phone will try again; Send now is in the menu." : "No network. It is kept on this phone and sends when there is network."
    : written ? "Sent. Answers to written questions are still being switched on; this one will show here when they are." : "Sent. The answer shows here when it is ready.";
  return (
    <Said quiet>
      <span aria-hidden="true" className="flex gap-1.5 py-1">
        <span className="size-2 rounded-full bg-foreground" />
        <span className="size-2 rounded-full bg-foreground opacity-55" />
        <span className="size-2 rounded-full bg-foreground opacity-25" />
      </span>
      <p>{why}</p>
    </Said>
  );
}

function Answer({ s }: { s: PlantingSession }) {
  const pct = s.confidence != null ? Math.round(s.confidence * 100) : null;
  const written = s.featureType === "agronomy_copilot";
  return (
    <Said tag={written ? "Advice" : "Estimate"}>
      {(!written || s.detectedCondition) && <p className="font-display text-[28px] leading-[0.95]">{s.detectedCondition ?? "Not sure"}</p>}
      {pct != null && (
        <p className="flex items-end gap-3">
          <span className="num font-mono text-[30px] font-medium leading-none tracking-tight">
            {pct}<span className="ml-1 text-[12px] tracking-normal text-muted-foreground">% sure</span>
          </span>
          <SureScale pct={pct} />
        </p>
      )}
      {s.severityLevel && <p><span className="as-tag">{SEVERITY[s.severityLevel]}</span></p>}
      {s.aiRecommendation && <p>{s.aiRecommendation}</p>}
      <p className="as-note">{written ? "Advice, not an order. Your agronomist has the last word." : "An estimate, not an order to spray. Ask the agronomist."}</p>
    </Said>
  );
}

type Item = { at: string; s: PlantingSession; queued: boolean };

export default function AssistantPage() {
  const sessions = useLiveQuery(() => db().plantingSessions.orderBy("recordedOfflineAt").reverse().limit(40).toArray(), []);
  const queued = useLiveQuery(async () => new Set((await db().outbox.toArray()).map((o) => o.id)), []);
  const farmers = useLiveQuery(() => db().farmers.orderBy("fullName").toArray(), []);

  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Who the question is about. Optional: a question can be general.
  const [farmerId, setFarmerId] = useState("");
  const [plotId, setPlotId] = useState("");
  const plots = useLiveQuery(() => (farmerId ? db().plots.where("farmerId").equals(farmerId).toArray() : []), [farmerId]);
  const online = useOnline();
  // The answer language is chosen in the menu and remembered on this phone (lib/assistant-lang.ts).
  const lang = useAssistantLang();
  const [away, setAway] = useState(false);
  const saving = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const talk = useRef<HTMLOListElement>(null);

  // Questions kept on the phone before they went through the outbox are moved in once, so they get answered.
  useEffect(() => {
    void (async () => {
      const old = (await db().meta.get(OLD_QUESTIONS))?.value as Question[] | undefined;
      if (!old?.length) return;
      for (const q of old) {
        await saveAndQueue("planting_session", {
          id: q.id, farmerId: null, plotId: null, featureType: "agronomy_copilot", photoBlobId: null,
          userPrompt: q.text, language: "en", recordedOfflineAt: q.at,
        } satisfies PlantingSession);
      }
      await db().meta.delete(OLD_QUESTIONS);
      void syncNow();
    })();
  }, []);

  const farmerName = useMemo(() => new Map((farmers ?? []).map((f) => [f.id, f.fullName])), [farmers]);

  // Oldest first, newest at the foot, like every conversation.
  const items: Item[] = (sessions ?? [])
    .map((s) => ({ at: s.recordedOfflineAt, s, queued: !!queued?.has(s.id) }))
    .sort((a, b) => a.at.localeCompare(b.at));
  const last = items.at(-1);
  const lastKey = last ? `${last.s.id}${last.s.aiRecommendation ? "+" : ""}` : "";

  const toLatest = useCallback((smooth: boolean) => {
    const el = talk.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !still ? "smooth" : "auto" });
  }, []);

  // A new message, or a new answer to the last one, brings the conversation to its foot,
  // unless the reader has scrolled up to read something older.
  const first = useRef(true);
  useLayoutEffect(() => {
    if (!sessions) return;
    if (first.current) { first.current = false; toLatest(false); return; }
    if (!away) toLatest(true);
  }, [lastKey, sessions, away, toLatest]);

  function watch() {
    const el = talk.current;
    if (!el) return;
    setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 120);
  }

  function choose(f: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    setPhoto(f);
    setPreview(f ? URL.createObjectURL(f) : null);
  }

  async function send() {
    const words = text.trim();
    if (!photo && !words) { field.current?.focus(); return; }
    // A ref, not state: a second press in the same frame must see the lock, or the same photo is sent twice.
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const id = uuidv7();
      if (photo) await storePhoto(id, photo);
      // One question, one record: words alone, or words that go with the photo.
      const s: PlantingSession = {
        id, farmerId: farmerId || null,
        // With one plot there is nothing to choose: the question is about that plot.
        plotId: plotId || (plots?.length === 1 ? plots[0].id : null),
        featureType: photo ? "disease_pest_scan" : "agronomy_copilot",
        photoBlobId: photo ? id : null, userPrompt: words || null,
        language: lang, recordedOfflineAt: new Date().toISOString(),
      };
      await saveAndQueue("planting_session", s);
    } finally {
      saving.current = false;
      setBusy(false);
    }
    setText("");
    choose(null);
    if (file.current) file.current.value = "";
    setAway(false);
    void syncNow();
  }

  return (
    <div className="full as-page">
      <div className="as-col">
        <header className="as-head">
          <div className="min-w-0">
            <h1 className="text-[36px] leading-[0.92] min-[400px]:text-[44px] sm:text-[clamp(56px,6vw,88px)]">Assistant</h1>
            <p className="mt-1.5 text-[13px] text-muted-foreground sm:text-sm">Advice and estimates for the farm, never orders.</p>
          </div>
        </header>

        <div className="as-talk-wrap">
          <ol ref={talk} className="as-talk" tabIndex={0} aria-label="Conversation with the Assistant" onScroll={watch}>
            {items.length === 0 && (
              <Said>
                <p>Ask me anything about coffee: growing, pruning, sick plants, picking, drying, quality, prices and selling. Choose a farmer below and I can use their deliveries and plot. Or show me one close photo of a leaf, berry or twig and I will say what I see and how sure I am.</p>
                <p className="as-note">Advice and estimates, never orders. Your agronomist has the last word.</p>
              </Said>
            )}
            {items.map((it, i) => {
              const day = dayLabel(it.at);
              const sep = i === 0 || dayLabel(items[i - 1].at) !== day ? <li className="as-day">{day}</li> : null;
              const s = it.s;
              const about = s.farmerId ? farmerName.get(s.farmerId) : null;
              const meta = (
                <>
                  {s.photoBlobId ? "Photo, " : ""}{TIME.format(new Date(it.at))}{about ? `, about ${about}` : ""}{" "}
                  {it.queued
                    ? <span className="as-state" data-state="waiting">Waiting</span>
                    : <span className="as-state" data-state="proven">Sent</span>}
                </>
              );
              return (
                <Fragment key={s.id}>
                  {sep}
                  <Sent meta={meta}>
                    {s.photoBlobId && <span className="as-pic"><StoredPhoto id={s.photoBlobId} /></span>}
                    {s.userPrompt && <p className="as-bubble">{s.userPrompt}</p>}
                  </Sent>
                  {s.aiRecommendation || s.detectedCondition
                    ? <Answer s={s} />
                    : <Waiting queued={it.queued} online={online} written={s.featureType === "agronomy_copilot"} />}
                </Fragment>
              );
            })}
          </ol>
          {/* Back to the newest message. Shown only when the reader has scrolled up. */}
          {away && (
            <button type="button" className="as-latest" onClick={() => toLatest(true)} aria-label="Go to the latest message">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7" /></svg>
            </button>
          )}
        </div>

        <form className="as-ask" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <div className="as-starts" role="group" aria-label="Topics">
            {TOPICS.map((topic) => (
              <button
                key={topic.name} type="button"
                onClick={() => {
                  if (!topic.ask) { file.current?.click(); return; }
                  setText(topic.ask); field.current?.focus();
                }}
              >{topic.name}</button>
            ))}
          </div>
          {/* Who the question is about, so the answer can use that farmer's receipts and plot. Optional. */}
          {(farmers?.length ?? 0) > 0 && (
            <div className="as-about">
              <label htmlFor="about" className="as-label">About</label>
              <select id="about" value={farmerId} onChange={(e) => { setFarmerId(e.target.value); setPlotId(""); }}>
                <option value="">No farmer, a general question</option>
                {farmers!.map((f) => <option key={f.id} value={f.id}>{f.fullName}</option>)}
              </select>
              {(plots?.length ?? 0) > 1 && (
                <>
                  <label htmlFor="about-plot" className="sr-only">Which plot</label>
                  <select id="about-plot" value={plotId} onChange={(e) => setPlotId(e.target.value)}>
                    <option value="">Any plot</option>
                    {plots!.map((pl) => <option key={pl.id} value={pl.id}>{pl.plotName || "Unnamed plot"}</option>)}
                  </select>
                </>
              )}
            </div>
          )}
          {preview && (
            <div className="as-chosen">
              {/* eslint-disable-next-line @next/next/no-img-element -- a blob from this phone */}
              <img src={preview} alt="The photo you chose. It is not sent yet." />
              <span className="min-w-0 flex-1 text-sm">One close photo of a leaf, berry or twig.</span>
              <button type="button" className="as-quiet" onClick={() => { choose(null); if (file.current) file.current.value = ""; }}>Remove this photo</button>
            </div>
          )}
          <div className="as-row">
            <input
              ref={file} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true"
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
            />
            <button type="button" className="as-icon" aria-label="Add a photo of a leaf, berry or twig" onClick={() => file.current?.click()}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
            </button>
            <label htmlFor="ask" className="sr-only">Ask the Assistant</label>
            <input
              ref={field} id="ask" className="as-field" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)}
              placeholder="Ask about your coffee, or show it a leaf"
            />
            <button type="submit" className="as-send" aria-label={busy ? "Sending" : "Send"} aria-busy={busy || undefined}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
