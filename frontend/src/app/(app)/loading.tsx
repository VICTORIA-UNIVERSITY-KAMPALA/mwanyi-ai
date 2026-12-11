/**
 * Shown inside the shell while a screen's code arrives, so a slow network never shows an empty page.
 * The bar and the dock stay in place; a hairline runs along the top of the page until the screen is
 * here (globals.css, ".wait-line"). Nothing is drawn in the middle: the screen itself is what arrives there.
 */
export default function Loading() {
  return (
    <div role="status" className="full relative flex-1">
      <span aria-hidden="true" className="wait-line" />
      <span className="sr-only">Opening</span>
    </div>
  );
}
