import { PlotShape } from "@/components/evidence";
import { StateTag } from "@/components/hub";
import { Sack } from "@/components/illustrations";
import type { PlotGeometry } from "@/lib/geo";

/*
 * The four records the product keeps, drawn as examples for the public page: one delivery of coffee followed
 * from the garden to the container. Each has the shape of the thing it is: the plot is an outline on the ground,
 * the receipt is one slip of paper, the lot is a list beside a sack, and the pack is a seal.
 * flip.tsx shows them one at a time, and the receipt also stands in the first screen.
 */

// A garden outline of about 0.8 hectares, written as longitude then latitude like the app stores it.
const EXAMPLE_RING: [number, number][] = [
  [31.736142, -0.341127], [31.736918, -0.340894], [31.737301, -0.341502],
  [31.737066, -0.342011], [31.736377, -0.342146], [31.735981, -0.341655], [31.736142, -0.341127],
];
const EXAMPLE_PLOT: PlotGeometry = { type: "Polygon", coordinates: [EXAMPLE_RING] };

// The first corner of the outline, written the way the app inscribes a coordinate: latitude first,
// six decimals. It is typed out here because the app's formatter belongs to the browser side.
const EXAMPLE_ANCHOR = "0.341127 S, 31.736142 E";

// The one small label left on the page. It stays on the plot because "plot of production" is the EUDR's own
// name for the thing drawn there. The receipt, the lot and the pack are named by the giant word behind them
// and by the title under them, so their labels were taken away (audit of 9 Dec 2026, U6).
const small = "font-mono text-[12px] uppercase tracking-[0.08em] text-muted-foreground";

/** The outline as walked, standing on the ground with its size and first corner. */
export function Plot() {
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
      <PlotShape geom={EXAMPLE_PLOT} size={132} draw className="shrink-0 text-proven" label="The outline of the example plot, as walked" />
      <div className="flex min-w-0 flex-col items-start gap-3">
        <span className={small}>Plot of production</span>
        <p className="num font-mono text-[32px] font-medium leading-none">0.80 ha</p>
        <p className="num font-mono text-[13px]">{EXAMPLE_ANCHOR}</p>
        <StateTag state="proven">Screened, low risk</StateTag>
      </div>
    </div>
  );
}

/** The one panel in the story: a receipt is a slip of paper, so it is the thing that has an edge. */
export function Receipt() {
  return (
    <div className="flex max-w-[30rem] flex-col gap-[min(1rem,1.8vh)] rounded-(--radius-panel) border border-foreground bg-card p-5 sm:p-7">
      <p className="num font-mono text-[clamp(28px,min(7vw,6vh),48px)] font-medium leading-none tracking-tight">MBL-T0QA</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2">
        <dt className="text-muted-foreground">Coffee</dt><dd>Kiboko, Robusta dried in the cherry</dd>
        <dt className="text-muted-foreground">Net weight</dt><dd className="num font-mono">42.5 kg</dd>
        <dt className="text-muted-foreground">Grown on</dt><dd>The plot above</dd>
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-foreground pt-4">
        <span className="num font-mono text-[13px]">08 Dec 2026, 10:42</span>
        <StateTag state="waiting">Waiting to send</StateTag>
      </div>
    </div>
  );
}

const LINEAGE: [string, string][] = [
  ["Farm receipts", "14 receipts"],
  ["Collection batch", "MBL-B-0031"],
  ["Dry mill lot", "MBL-M-0007"],
  ["Export lot", "MBL-X-0002"],
];

/** The sack, and beside it the line of records it came through. */
export function Lot() {
  return (
    <div className="grid items-center gap-x-8 gap-y-5 sm:grid-cols-[auto_minmax(0,1fr)]">
      <Sack className="block w-[min(7rem,15vh)] text-foreground sm:w-[min(9rem,20vh)]" />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex">
          <StateTag state="proven">EU segregated</StateTag>
        </div>
        <ol className="border-b border-border">
          {LINEAGE.map(([step, code]) => (
            <li key={step} className="flex items-baseline justify-between gap-4 border-t border-border py-[min(0.75rem,1.2vh)]">
              <span>{step}</span>
              <span className="num font-mono">{code}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

const PACK_FILES = ["plots.geojson", "chain-of-custody", "screening-report", "legality-answers", "manifest of checksums"];

/** The seal: a verdigris ring. It appears only on an issued pack. */
export function Pack() {
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
      <svg viewBox="0 0 132 132" fill="none" aria-hidden="true" className="size-[min(132px,18vh)] shrink-0 text-proven">
        <circle cx="66" cy="66" r="63" stroke="currentColor" strokeWidth="2" />
        <circle cx="66" cy="66" r="55" stroke="currentColor" strokeWidth="1" strokeDasharray="2 5" />
        <path d="M46 67l14 14 27-30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="flex min-w-0 flex-col items-start gap-3">
        <p className="num font-mono text-[13px]">Issued 08 Dec 2026. SHA-256 9f2c41d7 … 0be3e41a</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[13px]">
          {PACK_FILES.map((f) => <li key={f}>{f}</li>)}
        </ul>
        <StateTag state="proven">Issued</StateTag>
      </div>
    </div>
  );
}
