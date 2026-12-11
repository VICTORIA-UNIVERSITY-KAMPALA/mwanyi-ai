"use client";

import { useLayoutEffect, useRef } from "react";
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
export function Photo({ id, sizes, alt, eager = false, className, fit = false }: {
  id: PhotoId;
  /** How wide the slot draws it, as the sizes attribute. Inside the signed-in frame, allow for the frame's scale. */
  sizes: string;
  /** Only to replace the alt text of the export. Empty when the photo is decoration. */
  alt?: string;
  /** For a photo on the first screen. Every other photo waits until it is near the window. */
  eager?: boolean;
  className?: string;
  /**
   * Only where there is room: the photo is left out whenever it would stand outside the box it sits in, or push
   * that box's words outside it. Checked again whenever the box changes size. For photos inside app panels,
   * which have a fixed height; landing photos have their own room and leave it off.
   */
  fit?: boolean;
}) {
  const p = PHOTOS[id];
  const ref = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const img = ref.current;
    const box = img?.parentElement;
    if (!fit || !img || !box) return;
    // Show it, measure, and take it out again in the same frame if it does not fit: no flicker.
    const check = () => {
      img.style.display = "";
      const b = box.getBoundingClientRect();
      const i = img.getBoundingClientRect();
      const spills = box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1;
      const outside = i.top < b.top - 1 || i.bottom > b.bottom + 1 || i.left < b.left - 1 || i.right > b.right + 1;
      if (spills || outside) img.style.display = "none";
    };
    check();
    const watch = new ResizeObserver(check);
    watch.observe(box);
    return () => watch.disconnect();
  }, [fit]);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a plain file: the Worker has no image optimiser
    <img
      ref={ref}
      src={p.src} srcSet={p.srcSet} sizes={sizes} width={p.width} height={p.height}
      alt={alt ?? p.alt} decoding="async" loading={eager ? "eager" : "lazy"} className={className}
    />
  );
}
