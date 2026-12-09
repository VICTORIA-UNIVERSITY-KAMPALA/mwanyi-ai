import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/**
 * Shown for any address that leads nowhere. The same open ground as sign-in: the name, one large
 * line, one sentence and two ways out. No drawing, so nothing competes with the way back.
 */
export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col bg-background px-5 py-6 text-foreground sm:px-10">
      <Link href="/" aria-label="Mwanyi Ai, home" className="self-start">
        <Logo size={22} />
      </Link>
      <div className="my-auto flex max-w-2xl flex-col gap-5 py-16">
        <p className="font-mono text-[12px] uppercase tracking-[0.08em] text-muted-foreground">Error 404</p>
        <h1 className="font-display text-[clamp(44px,9vw,96px)] leading-[0.95]">This page is not here</h1>
        <p className="max-w-[52ch] text-[17px] leading-[1.45] text-pretty">
          The address may be mistyped, or the page has moved. An evidence pack link that has expired
          or was withdrawn also ends here: ask the exporter for a new one.
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link
            href="/"
            className="inline-flex min-h-12 items-center rounded-md bg-primary px-5 font-medium text-primary-foreground hover:bg-primary-hover active:translate-y-px"
          >
            Go to the home page
          </Link>
          <Link href="/login" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
            Sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
