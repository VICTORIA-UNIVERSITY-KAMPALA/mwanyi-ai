import { PLANT } from "./logo";

/**
 * The Assistant's mark: the plant of the logo inside the four corners of a camera frame.
 * It stands beside everything the Assistant says, so an AI answer is never mistaken for a record a person made.
 * The leaves stay verdigris like the logo's; the corners take the text colour.
 */
export function AssistantMark({ size = 30, quiet = false, className = "" }: { size?: number; quiet?: boolean; className?: string }) {
  const c = "absolute size-[27%] border-current";
  return (
    <span
      aria-hidden="true"
      className={`relative grid shrink-0 place-items-center ${quiet ? "text-muted-foreground" : ""} ${className}`}
      style={{ width: size, height: size }}
    >
      <span className={`${c} left-0 top-0 border-l-[1.5px] border-t-[1.5px]`} />
      <span className={`${c} right-0 top-0 border-r-[1.5px] border-t-[1.5px]`} />
      <span className={`${c} bottom-0 left-0 border-b-[1.5px] border-l-[1.5px]`} />
      <span className={`${c} bottom-0 right-0 border-b-[1.5px] border-r-[1.5px]`} />
      <svg viewBox="0 0 256 256" width={size * 0.56} height={size * 0.56}>
        <path d={PLANT} fill={quiet ? "currentColor" : "var(--proven)"} />
      </svg>
    </span>
  );
}
