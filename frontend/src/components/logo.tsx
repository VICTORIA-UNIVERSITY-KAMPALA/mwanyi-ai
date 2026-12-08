// The Mwanyi Ai logo. Rules: frontend/DESIGN.md, section 4.
// The symbol is a young plant: two leaves on one stem. The owner chose it on 8 Dec 2026.
//
// The drawing is the "plant" icon, fill weight, from Phosphor Icons (https://phosphoricons.com), used unchanged.
// MIT License. Copyright (c) 2023 Phosphor Icons. The licence text is at
// https://github.com/phosphor-icons/core/blob/main/LICENSE and its notice must stay with this path.
// Its box is 256 by 256 and the foot of the stem is at (128, 232).
export const PLANT = "M205.41,159.07a60.9,60.9,0,0,1-31.83,8.86,71.71,71.71,0,0,1-27.36-5.66A55.55,55.55,0,0,0,136,194.51V224a8,8,0,0,1-8.53,8,8.18,8.18,0,0,1-7.47-8.25V211.31L81.38,172.69A52.5,52.5,0,0,1,63.44,176a45.82,45.82,0,0,1-23.92-6.67C17.73,156.09,6,125.62,8.27,87.79a8,8,0,0,1,7.52-7.52c37.83-2.23,68.3,9.46,81.5,31.25A46,46,0,0,1,103.74,140a4,4,0,0,1-6.89,2.43l-19.2-20.1a8,8,0,0,0-11.31,11.31l53.88,55.25c.06-.78.13-1.56.21-2.33a68.56,68.56,0,0,1,18.64-39.46l50.59-53.46a8,8,0,0,0-11.31-11.32l-49,51.82a4,4,0,0,1-6.78-1.74c-4.74-17.48-2.65-34.88,6.4-49.82,17.86-29.48,59.42-45.26,111.18-42.22a8,8,0,0,1,7.52,7.52C250.67,99.65,234.89,141.21,205.41,159.07Z";

/** The symbol. Verdigris, the colour that means "proven" everywhere in the product. */
export function Mark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" fill="var(--proven)" aria-hidden="true" className={className}>
      <path d={PLANT} />
    </svg>
  );
}

/** The name, set in the display stencil. It is type, not a drawing: it reads like the stamp on a sack. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`font-display leading-none ${className}`} style={{ fontWeight: 900 }}>Mwanyi Ai</span>;
}

/** The lockup: symbol, then name. */
export function Logo({ size = 20, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      role="img" aria-label="Mwanyi Ai"
      className={`inline-flex items-center gap-[0.3em] whitespace-nowrap ${className}`} style={{ fontSize: Math.round(size * 1.2) }}
    >
      <Mark size={Math.round(size * 1.3)} />
      <Wordmark />
    </span>
  );
}
