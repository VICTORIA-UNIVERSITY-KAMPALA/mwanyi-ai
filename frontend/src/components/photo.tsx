import { PHOTOS, type PhotoId } from "@/lib/photos.gen";

/**
 * One shipped photograph, by its name in photos/exports.json.
 *
 * The files, their real pixel sizes and their alt text come from src/lib/photos.gen.ts, which
 * scripts/photos/export.mjs writes, so nobody types a width or a file name by hand. The slot says how wide
 * it is drawn (`sizes`) and cuts the photo with its own CSS: a circle, a slant, or nothing for a cut-out.
 *
 * A plain img on purpose: the Worker has no image optimiser. No colour is laid behind it while it loads;
 * the paper ground shows until the file arrives.
 */
export function Photo({ id, sizes, alt, eager = false, className }: {
  id: PhotoId;
  /** How wide the slot draws it, as the sizes attribute. Inside the signed-in frame, allow for the frame's scale. */
  sizes: string;
  /** Only to replace the alt text of the export. Empty when the photo is decoration. */
  alt?: string;
  /** For a photo on the first screen. Every other photo waits until it is near the window. */
  eager?: boolean;
  className?: string;
}) {
  const p = PHOTOS[id];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser
    <img
      src={p.src} srcSet={p.srcSet} sizes={sizes} width={p.width} height={p.height}
      alt={alt ?? p.alt} decoding="async" loading={eager ? "eager" : "lazy"} className={className}
    />
  );
}
