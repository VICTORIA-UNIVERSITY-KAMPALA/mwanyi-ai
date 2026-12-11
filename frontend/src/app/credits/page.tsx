import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { CREDITS } from "@/lib/photos.gen";

export const metadata: Metadata = {
  title: "Photo credits",
  description: "Who took the photographs used on Mwanyi Ai, where each one came from, and under which licence.",
};

const out = "underline underline-offset-4";

/**
 * Who took each photograph, where it came from, its licence and what was changed. Most of the photographs
 * are under Creative Commons licences that ask for exactly this, so the page is part of using them.
 *
 * The list is written by scripts/photos/export.mjs from photos/register.json (CREDITS in src/lib/photos.gen.ts):
 * a photograph appears here as soon as one of its files is shipped, and nobody types a name by hand.
 * The same open ground as "page not found": the name, one large line, then the list. No cards and no pictures.
 */
export default function Credits() {
  return (
    <main id="main" className="flex min-h-dvh flex-col bg-background px-5 py-6 text-foreground sm:px-10">
      <Link href="/" aria-label="Mwanyi Ai, home" className="self-start">
        <Logo size={22} />
      </Link>
      <div className="flex max-w-3xl flex-col gap-6 py-12 sm:py-16">
        <h1 className="font-display text-[clamp(40px,8vw,84px)] leading-[0.95]">Photo credits</h1>
        <p className="max-w-[60ch] text-[17px] leading-[1.45] text-pretty">
          The photographs on this site were taken by the people named here and shared under free licences.
          Each was cropped, or had its background removed, to fit where it sits. Nothing else in a photograph was
          changed, and none is mirrored.
        </p>
        <ul className="flex flex-col">
          {CREDITS.map((c) => (
            <li key={c.sourcePage} className="flex flex-col gap-1 border-t border-border py-4">
              <p className="text-[17px] font-semibold leading-snug">{c.title}</p>
              <p className="text-[15px] leading-[1.45]">
                By {c.author}, from{" "}
                <a href={c.sourcePage} rel="noreferrer" className={out}>{c.source}</a>.{" "}
                Licence:{" "}
                {c.licenceUrl
                  ? <a href={c.licenceUrl} rel="noreferrer" className={out}>{c.licence}</a>
                  : c.licence}.
              </p>
              <p className="font-mono text-[12px] uppercase tracking-[0.06em] text-muted-foreground">Changed: {c.changes}</p>
            </li>
          ))}
        </ul>
        <p className="max-w-[60ch] text-[15px] leading-[1.45] text-pretty">
          Where a licence above is CC BY-SA 4.0, our cropped or cut-out version of that photograph is offered
          under the same licence.
        </p>
        <p className="max-w-[60ch] text-[15px] leading-[1.45] text-pretty">
          Five more photographs on the home page are from Unsplash, whose licence asks for no credit. We give it
          gladly: the coffee trees in Ibanda, the green cherry and the drying coffee are by Kia Sheikhy and
          starkie_pics, and the sunrise is by Ravi Sharma.
        </p>
        <Link href="/" className="inline-flex min-h-11 items-center self-start font-medium underline underline-offset-4">
          Go to the home page
        </Link>
      </div>
    </main>
  );
}
