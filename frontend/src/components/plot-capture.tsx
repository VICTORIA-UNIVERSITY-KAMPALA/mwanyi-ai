"use client";

import clsx from "clsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ACCURACY_REFUSE_M, ACCURACY_WARN_M, areaHectares, averageFixes, checkPlot, distanceM, gradeAccuracy,
  pointFrom, polygonFromRing, type AccuracyGrade, type Fix, type LngLat, type PlotGeometry,
} from "@/lib/geo";
import { PlotShape, fmtCoord } from "./evidence";
import { Label, StateTag, type State } from "./hub";
import { Button, ErrorList } from "./ui";

export interface CapturedPlot {
  geom: PlotGeometry;
  method: "walked_polygon" | "single_point";
  accuracyM: number;
  areaHa: number | null; // measured for polygons, null for points (the agent declares it)
}

/** The track runs to 30 m, so the 10 m and 20 m marks sit at one third and two thirds. */
const SCALE_M = 30;

const GRADE_WORD: Record<AccuracyGrade, string> = { good: "Good", warn: "Weak", refuse: "Too weak to save" };
const GRADE_STATE: Record<AccuracyGrade, State> = { good: "proven", warn: "waiting", refuse: "refused" };
const GRADE_FILL: Record<AccuracyGrade, string> = { good: "bg-proven", warn: "bg-waiting", refuse: "bg-refused" };

/**
 * The GPS accuracy bar. See DESIGN.md, section 4. A shorter bar is better.
 * The bar never stands alone: the number in metres and a word sit beside it,
 * so the reading is clear in sunlight and to someone who cannot tell the colours apart.
 */
export function AccuracyBar({ accuracyM }: { accuracyM: number | null }) {
  const grade = accuracyM != null ? gradeAccuracy(accuracyM) : null;
  const width = accuracyM != null ? (Math.min(accuracyM, SCALE_M) / SCALE_M) * 100 : 0;
  const marks = [ACCURACY_WARN_M, ACCURACY_REFUSE_M];
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Label>GPS accuracy</Label>
        <span className="flex flex-wrap items-center gap-3">
          <span className="num font-mono text-lg font-medium">{accuracyM != null ? `${accuracyM.toFixed(0)} m` : "No reading"}</span>
          {grade
            ? <StateTag state={GRADE_STATE[grade]}>{GRADE_WORD[grade]}</StateTag>
            : <StateTag state="waiting">Waiting</StateTag>}
        </span>
      </div>
      {/* The drawing repeats what the number and the word already say, so it is hidden from screen readers. */}
      <div aria-hidden="true" className="flex flex-col gap-1">
        <div className="relative h-3 w-full border border-input bg-card">
          {grade && <div className={clsx("h-full", GRADE_FILL[grade])} style={{ width: `${width}%` }} />}
          {marks.map((m) => (
            <span key={m} className="absolute -bottom-1.5 -top-1.5 w-px bg-foreground" style={{ left: `${(m / SCALE_M) * 100}%` }} />
          ))}
        </div>
        <div className="num relative h-4 font-mono text-[12px] leading-4 text-muted-foreground">
          {marks.map((m) => (
            <span key={m} className="absolute -translate-x-1/2" style={{ left: `${(m / SCALE_M) * 100}%` }}>{m} m</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The main action of a capture step. When it cannot be pressed it keeps its place and its focus,
 * takes a dashed border and says why in its own label, as DESIGN.md asks. It is never silently disabled.
 */
function Act({ blocked, onClick, children }: { blocked: string | null; onClick: () => void; children: ReactNode }) {
  if (blocked) {
    return (
      <Button variant="ghost" type="button" aria-disabled="true" className="border border-dashed border-foreground text-left">
        {blocked}
      </Button>
    );
  }
  return <Button variant="primary" type="button" onClick={onClick}>{children}</Button>;
}

/**
 * Plot capture with no map tiles. The agent walks the boundary and the screen draws the
 * trace, the live GPS accuracy and the area. A map is not needed to walk a field, and
 * tiles are exactly what is missing where plots are.
 *
 * `onActive` tells the form around it when a capture starts and when it ends, so the form does not
 * save or leave while a boundary is being walked and throw the walk away.
 */
export function PlotCapture({ onCaptured, onActive }: { onCaptured: (p: CapturedPlot) => void; onActive?: (on: boolean) => void }) {
  const [mode, setMode] = useState<"idle" | "walking" | "point">("idle");
  const [fix, setFix] = useState<Fix | null>(null);
  const [ring, setRing] = useState<LngLat[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [geoError, setGeoError] = useState<string | null>(null);
  const recent = useRef<Fix[]>([]);
  const worst = useRef(0);
  const watch = useRef<number | null>(null);
  const modeRef = useRef(mode);
  const region = useRef<HTMLDivElement>(null);

  useEffect(() => {
    modeRef.current = mode;
    if (mode === "idle" || !("geolocation" in navigator)) return;
    recent.current = [];
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        const f: Fix = { lng: pos.coords.longitude, lat: pos.coords.latitude, accuracy: pos.coords.accuracy, at: pos.timestamp };
        setFix(f);
        setGeoError(null);
        recent.current = [...recent.current.slice(-9), f];
        if (modeRef.current === "walking" && f.accuracy <= ACCURACY_REFUSE_M) {
          worst.current = Math.max(worst.current, f.accuracy);
          setRing((r) => {
            const p: LngLat = [f.lng, f.lat];
            // a new corner every 3 m of real movement, ignoring jitter while standing still
            return r.length === 0 || distanceM(r[r.length - 1], p) >= 3 ? [...r, p] : r;
          });
        }
      },
      (err) => setGeoError(err.code === err.PERMISSION_DENIED ? "Location permission is off. Turn it on for this site in the browser settings." : "Waiting for GPS. Stand under open sky."),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
    return () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); };
  }, [mode]);

  /** The pressed button leaves the screen when the step changes, so focus moves to the capture region and is not lost. */
  function keepFocus() {
    requestAnimationFrame(() => region.current?.focus());
  }

  function start(next: "walking" | "point") {
    setErrors([]);
    if (!("geolocation" in navigator)) { setGeoError("This phone does not share its location with the browser."); return; }
    if (next === "walking") { setRing([]); worst.current = 0; }
    setMode(next);
    onActive?.(true);
    keepFocus();
  }

  function stop() {
    setMode("idle");
    onActive?.(false);
  }

  const area = ring.length >= 3 ? areaHectares(ring) : 0;
  const grade = fix ? gradeAccuracy(fix.accuracy) : null;

  function finishWalk() {
    const geom = polygonFromRing(ring);
    const check = checkPlot(geom, null, worst.current || null);
    if (!check.ok) { setErrors(check.errors); return; }
    stop();
    onCaptured({ geom, method: "walked_polygon", accuracyM: worst.current, areaHa: check.areaHa });
  }

  function savePoint() {
    const avg = averageFixes(recent.current);
    if (!avg) { setErrors([`GPS accuracy must be ${ACCURACY_REFUSE_M} m or better. Move to open sky and wait.`]); return; }
    stop();
    onCaptured({ geom: pointFrom(avg), method: "single_point", accuracyM: avg.accuracy, areaHa: null });
  }

  if (mode === "idle") {
    return (
      <div ref={region} tabIndex={-1} role="group" aria-label="Plot capture" className="flex w-full flex-col gap-3 outline-none">
        <Button variant="primary" type="button" onClick={() => start("walking")}>
          Start walking the boundary
        </Button>
        <Button type="button" onClick={() => start("point")}>
          Save one point instead (plots under 4 ha only)
        </Button>
        <ErrorList errors={errors} />
        {/* The region is always present, so a screen reader announces the message when it arrives. */}
        <div role="status">
          {geoError && <p className="panel panel-attention !flex-none !p-3 font-medium">{geoError}</p>}
        </div>
      </div>
    );
  }

  /*
   * One sentence for the whole GPS state. It holds no number, so its text changes only when
   * the grade changes, and the live region speaks then and not on every fix.
   */
  const status = geoError
    ?? (grade === null ? "Waiting for GPS. Stand under open sky."
      : grade === "good" ? "GPS is good. You can record."
        : grade === "warn" ? `GPS is weak. Under ${ACCURACY_WARN_M} m is better. You can still record.`
          : `GPS is too weak to save. It must be ${ACCURACY_REFUSE_M} m or better. Walk to open ground and try again.`);
  const tone = grade === "refuse" ? "panel-refused" : grade === "good" && !geoError ? "" : "panel-attention";
  const here = fix ? fmtCoord([fix.lng, fix.lat]) : "No position yet";

  return (
    <div ref={region} tabIndex={-1} role="group" aria-label="Plot capture" className="flex w-full flex-col gap-3 outline-none">
      <div className={clsx("panel !flex-none !justify-start gap-2 !p-3", tone)}>
        <AccuracyBar accuracyM={fix ? fix.accuracy : null} />
        <p aria-live="polite" className="text-sm font-medium">{status}</p>
      </div>

      <div className="flex w-full items-center gap-4">
        <div className="flex size-[132px] shrink-0 items-center justify-center border border-border bg-card p-1 text-center text-sm text-muted-foreground">
          {mode === "walking" ? (
            // The outline closes itself from the third corner on. Before that there is no shape to draw.
            ring.length >= 3
              ? <PlotShape geom={{ type: "Polygon", coordinates: [ring] }} size={120} draw label="Boundary walked so far" className="text-foreground" />
              : "Start walking"
          ) : fix
            ? <PlotShape geom={{ type: "Point", coordinates: [fix.lng, fix.lat] }} size={120} draw label="Point at your position" className="text-foreground" />
            : "No position yet"}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          {mode === "walking" ? (
            <>
              <Label>Walking the boundary</Label>
              <p>
                <span className="num font-mono text-lg font-medium">{ring.length}</span> {ring.length === 1 ? "corner" : "corners"}
              </p>
              <p><span className="num font-mono text-lg font-medium">{area.toFixed(2)} ha</span></p>
            </>
          ) : (
            <>
              <Label>One point</Label>
              <p className="text-sm text-muted-foreground">Stand in the middle of the plot and hold still for a few seconds.</p>
            </>
          )}
          <p className="num break-words font-mono text-[12px] text-muted-foreground">{here}</p>
        </div>
      </div>

      <ErrorList errors={errors} />

      <div className="flex w-full flex-col gap-2">
        {mode === "walking" && (
          <>
            <Act blocked={ring.length < 3 ? "Cannot finish yet. Walk at least 3 corners." : null} onClick={finishWalk}>
              I am back at the start. Finish.
            </Act>
            <Button type="button" onClick={() => { setRing([]); setErrors([]); worst.current = 0; }}>Start again</Button>
          </>
        )}
        {mode === "point" && (
          <Act
            blocked={!fix ? "Cannot save yet. Waiting for GPS." : grade === "refuse" ? "Cannot save. GPS is too weak. Walk to open ground." : null}
            onClick={savePoint}
          >
            Save this point
          </Act>
        )}
        <Button variant="ghost" type="button" className="underline underline-offset-4" onClick={() => { stop(); keepFocus(); }}>{mode === "walking" ? "Stop walking, keep nothing" : "Stop, keep no point"}</Button>
      </div>
    </div>
  );
}
