import { ImageResponse } from "next/og";
import { M_HEART, M_LEGS, NAME_HEIGHT, NAME_REST, NAME_WIDTH } from "@/components/logo-paths";

// The picture shown when a link to the site is shared. It is the logo and words on the cream ground,
// so it needs no photograph. The logo's outlines come from components/logo-paths.ts. Hex values are written out because this is rendered outside
// the page, where tokens.css does not reach: cream, espresso and taupe.
export const alt = "Mwanyi Ai. Every bag of coffee, back to the plot it grew on.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CREAM = "#f6ecd9";
const ESPRESSO = "#241b15";
const TAUPE = "#6b5a4b";
const VERDIGRIS = "#17695c";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
          padding: 72, background: CREAM, color: ESPRESSO,
        }}
      >
        <svg width={Math.round((48 * NAME_WIDTH) / NAME_HEIGHT)} height={48} viewBox={`0 0 ${NAME_WIDTH} ${NAME_HEIGHT}`}>
          <path d={M_LEGS} fill={ESPRESSO} />
          <path d={M_HEART} fill={VERDIGRIS} />
          <path d={NAME_REST} fill={ESPRESSO} />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ fontSize: 92, lineHeight: 1, letterSpacing: -2, maxWidth: 1000 }}>
            Every bag of coffee, back to the plot it grew on.
          </div>
          <div style={{ fontSize: 30, color: TAUPE }}>
            Uganda. Robusta and Arabica. Plots, receipts and evidence packs for the EUDR.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
