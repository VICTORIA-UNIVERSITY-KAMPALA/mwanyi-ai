/**
 * Shown inside the shell while a screen's code arrives, so a slow network never shows an empty page.
 * The bar and the dock stay in place around it.
 */
export default function Loading() {
  return (
    <div role="status" className="full flex flex-1 items-center justify-center gap-3 text-muted-foreground">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" className="animate-spin motion-reduce:animate-none">
        <circle cx="11" cy="11" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 4" />
      </svg>
      <span className="font-mono text-[12px] font-medium uppercase tracking-[0.08em]">Opening</span>
    </div>
  );
}
