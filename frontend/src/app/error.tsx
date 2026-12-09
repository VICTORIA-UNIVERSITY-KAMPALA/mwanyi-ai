"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Logo } from "@/components/logo";

/**
 * Shown when a screen breaks while it draws. It says what happened, that saved work is safe,
 * and offers one try again and one way home. The technical message is logged, never shown.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="flex min-h-dvh flex-col bg-background px-5 py-6 text-foreground sm:px-10">
      <Link href="/" aria-label="Mwanyi Ai, home" className="self-start">
        <Logo size={22} />
      </Link>
      <div role="alert" className="my-auto flex max-w-2xl flex-col gap-5 py-16">
        <h1 className="font-display text-[clamp(40px,8vw,88px)] leading-[0.95]">This screen stopped</h1>
        <p className="max-w-[52ch] text-[17px] leading-[1.45] text-pretty">
          Something on this screen failed while it opened. Receipts and plots already saved on this
          phone are safe. Try again; if it stops again, go home and open it from there.
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex min-h-12 items-center rounded-md bg-primary px-5 font-medium text-primary-foreground hover:bg-primary-hover active:translate-y-px"
          >
            Try again
          </button>
          <Link href="/" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
