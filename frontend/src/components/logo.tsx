import { CAP, M_HEART, M_LEGS, M_WIDTH, NAME_HEIGHT, NAME_REST, NAME_WIDTH } from "./logo-paths";

// The Mwanyi Ai logo. Rules: frontend/DESIGN.md, section 4.
// The mark is a letter of the name, not a picture beside it: the M of Mwanyi, cut by the stencil font
// the name is set in. Its heart (the arms and the V) is verdigris, the colour that means "proven";
// its two legs take the text colour. The owner chose it on 11 Dec 2026.
// The whole name is drawn from the font's outlines, so it never waits for the font and the M sits in the word exactly.

/** The M alone: the app icon, the favicon, and anywhere the name does not fit. */
export function Mark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={Math.round((size * M_WIDTH) / CAP)} height={size} viewBox={`0 0 ${M_WIDTH} ${CAP}`} aria-hidden="true" className={className}>
      <path d={M_LEGS} fill="currentColor" />
      <path d={M_HEART} fill="var(--proven)" />
    </svg>
  );
}

/**
 * The lockup: the name, with the M as its mark. `size` is the old type size of the name divided by 1.2,
 * kept so every place that used the earlier lockup keeps its height. `heart` is only for a ground the theme
 * does not set, such as an espresso band on the light public page, where the dark theme's verdigris is used.
 */
export function Logo({ size = 20, className = "", heart = "var(--proven)" }: { size?: number; className?: string; heart?: string }) {
  const h = Math.round(size * 1.2 * (NAME_HEIGHT / 2000));
  return (
    <svg
      role="img" aria-label="Mwanyi Ai"
      width={Math.round((h * NAME_WIDTH) / NAME_HEIGHT)} height={h} viewBox={`0 0 ${NAME_WIDTH} ${NAME_HEIGHT}`}
      className={`shrink-0 ${className}`}
    >
      <path d={M_LEGS} fill="currentColor" />
      <path d={M_HEART} fill={heart} />
      <path d={NAME_REST} fill="currentColor" />
    </svg>
  );
}
