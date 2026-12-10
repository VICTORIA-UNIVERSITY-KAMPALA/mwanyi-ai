"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AssistantMark } from "@/components/assistant-mark";
import { db, saveAndQueue, storePhoto } from "@/lib/db";
import { syncNow } from "@/lib/sync";
import type { Lang, PlantingSession } from "@/lib/types";
import { uuidv7 } from "@/lib/uuid";

/*
 * The Assistant (was "Plants"). Rebuilt on 10 Dec 2026 from the owner's approved mock.
 *
 * One conversation in one column. You ask in words or show it a photo; it answers with advice or an estimate.
 * Its answers hang from a stem down the left, under its mark, in milk cards with a dotted edge: dotted is the
 * mark of an AI estimate, beside solid (proven) and dashed (waiting). An estimate is never verdigris.
 *
 * What is real today: photo checks of a leaf, berry or twig (planting sessions), saved offline and answered
 * after sync. Written questions are kept on this phone; the server has no chat to answer them yet (Eden's side),
 * and the Assistant says so in its reply rather than pretending.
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

/** Written questions, kept on this phone only until the server can answer them. */
interface Question { id: string; text: string; at: string }
const QUESTIONS = "assistantQuestions";
const LANG_KEY = "mwanyi.assistantLang";

const STARTS = ["Is my cherry ready?", "Drying in rain", "Why a grade cut?"];

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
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

function Waiting() {
  return (
    <Said quiet>
      <span aria-hidden="true" className="flex gap-1.5 py-1">
        <span className="size-2 rounded-full bg-foreground" />
        <span className="size-2 rounded-full bg-foreground opacity-55" />
        <span className="size-2 rounded-full bg-foreground opacity-25" />
      </span>
      <p>Answers when this phone has network.</p>
    </Said>
  );
}

function Answer({ s }: { s: PlantingSession }) {
  const pct = s.confidence != null ? Math.round(s.confidence * 100) : null;
  return (
    <Said tag="Estimate">
      <p className="font-display text-[28px] leading-[0.95]">{s.detectedCondition ?? "Not sure"}</p>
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
      <p className="as-note">An estimate, not an order to spray. Ask the agronomist.</p>
    </Said>
  );
}

type Item =
  | { kind: "photo"; at: string; s: PlantingSession; queued: boolean }
  | { kind: "question"; at: string; q: Question };

export default function AssistantPage() {
  const sessions = useLiveQuery(() => db().plantingSessions.orderBy("recordedOfflineAt").reverse().limit(40).toArray(), []);
  const queued = useLiveQuery(async () => new Set((await db().outbox.toArray()).map((o) => o.id)), []);
  const questions = useLiveQuery(async () => ((await db().meta.get(QUESTIONS))?.value as Question[] | undefined) ?? [], []);

  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The answer language is remembered on this phone. Read without an effect, so the first paint is right.
  const stored = useSyncExternalStore(
    () => () => {},
    () => (localStorage.getItem(LANG_KEY) === "lg" ? "lg" : "en") as Lang,
    () => "en" as Lang,
  );
  const [picked, setPicked] = useState<Lang | null>(null);
  const lang = picked ?? stored;
  const [away, setAway] = useState(false);
  const saving = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const talk = useRef<HTMLOListElement>(null);

  function chooseLang(l: Lang) {
    setPicked(l);
    localStorage.setItem(LANG_KEY, l);
  }

  // Oldest first, newest at the foot, like every conversation.
  const items: Item[] = [
    ...(sessions ?? []).map((s) => ({ kind: "photo" as const, at: s.recordedOfflineAt, s, queued: !!queued?.has(s.id) })),
    ...(questions ?? []).map((q) => ({ kind: "question" as const, at: q.at, q })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const last = items.at(-1);
  const lastKey = last ? (last.kind === "photo" ? `${last.s.id}${last.s.aiRecommendation ? "+" : ""}` : last.q.id) : "";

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
    if (!sessions || !questions) return;
    if (first.current) { first.current = false; toLatest(false); return; }
    if (!away) toLatest(true);
  }, [lastKey, sessions, questions, away, toLatest]);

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
      const now = new Date().toISOString();
      if (words) {
        const list = ((await db().meta.get(QUESTIONS))?.value as Question[] | undefined) ?? [];
        await db().meta.put({ key: QUESTIONS, value: [...list, { id: uuidv7(), text: words, at: now }].slice(-60) });
      }
      if (photo) {
        const id = uuidv7();
        await storePhoto(id, photo);
        const s: PlantingSession = {
          id, farmerId: null, plotId: null, featureType: "disease_pest_scan", photoBlobId: id,
          language: lang, recordedOfflineAt: now,
        };
        await saveAndQueue("planting_session", s);
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
    setText("");
    choose(null);
    if (file.current) file.current.value = "";
    setAway(false);
    if (photo) void syncNow();
  }

  return (
    <div className="full as-page">
      <div className="as-col">
        <header className="as-head">
          <div className="min-w-0">
            <h1 className="text-[36px] leading-[0.92] min-[400px]:text-[44px] sm:text-[clamp(56px,6vw,88px)]">Assistant</h1>
            <p className="mt-1.5 text-[13px] text-muted-foreground sm:text-sm">Advice and estimates for the farm, never orders.</p>
          </div>
          {/* The language its answers come in. The app's own words stay English until Luganda is reviewed. */}
          <div role="radiogroup" aria-label="Answer language" className="as-lang">
            {(["en", "lg"] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={lang === l} onClick={() => chooseLang(l)}>
                {l === "en" ? "English" : "Luganda"}
              </button>
            ))}
          </div>
        </header>

        <div className="as-talk-wrap">
          <ol ref={talk} className="as-talk" tabIndex={0} aria-label="Conversation with the Assistant" onScroll={watch}>
            {items.length === 0 && (
              <Said>
                <p>Ask about your coffee: picking, drying, pruning, shade. Or show me one close photo of a leaf, berry or twig and I will say what I see and how sure I am.</p>
                <p className="as-note">Advice and estimates, never orders. Your agronomist has the last word.</p>
              </Said>
            )}
            {items.map((it, i) => {
              const day = dayLabel(it.at);
              const sep = i === 0 || dayLabel(items[i - 1].at) !== day ? <li className="as-day">{day}</li> : null;
              if (it.kind === "question") {
                return (
                  <Fragment key={it.q.id}>
                    {sep}
                    <Sent meta={<>{TIME.format(new Date(it.at))} <span className="as-state">On this phone</span></>}>
                      <p className="as-bubble">{it.q.text}</p>
                    </Sent>
                    <Said quiet>
                      <p>I can&apos;t answer written questions yet: that part is still being switched on. For now, show me a photo, or ask your agronomist.</p>
                    </Said>
                  </Fragment>
                );
              }
              const s = it.s;
              return (
                <Fragment key={s.id}>
                  {sep}
                  <Sent
                    meta={<>Photo · {TIME.format(new Date(it.at))} {it.queued
                      ? <span className="as-state" data-state="waiting">Waiting</span>
                      : <span className="as-state" data-state="proven">Sent</span>}</>}
                  >
                    <span className="as-pic">{s.photoBlobId ? <StoredPhoto id={s.photoBlobId} /> : null}</span>
                  </Sent>
                  {s.aiRecommendation || s.detectedCondition ? <Answer s={s} /> : <Waiting />}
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
          <div className="as-starts">
            <button type="button" onClick={() => file.current?.click()}>Check a plant</button>
            {STARTS.map((q) => (
              <button key={q} type="button" onClick={() => { setText(q); field.current?.focus(); }}>{q}</button>
            ))}
          </div>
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
