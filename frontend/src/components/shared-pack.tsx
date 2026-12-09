"use client";

import { Logo } from "@/components/logo";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { SplashVeil } from "@/components/splash";
import { Badge, Card, Notice } from "@/components/ui";
import { api, API_URL, ApiError } from "@/lib/api";
import { FORM_LABEL, fmtKg } from "@/lib/receipt";
import type { CoffeeForm } from "@/lib/types";

interface SharedPack {
  lot_code: string; stage: string; coffee_form: CoffeeForm; plot_count: number; total_weight_kg: string;
  manifest_sha256: string; issued_at: string; expires_at: string;
  screening_summary: Record<string, number>; warnings: string[];
  files: { name?: string; sha256?: string; bytes?: number }[];
}

// The public page links to /share/sample, so a visitor can see what an importer receives. That token never
// reaches the server: the page shows the fixed pack below, so it opens with no API running.
const SAMPLE_TOKEN = "sample";

// Made up, and labelled as a sample on the page. The lot code is the one in the story on the public page.
const SAMPLE_PACK: SharedPack = {
  lot_code: "MBL-X-0002", stage: "export", coffee_form: "green", plot_count: 9, total_weight_kg: "300.0",
  manifest_sha256: "9f2c41d75a1e8b3c6d70f2a94e15c8b7d3069af24c7e1b58d6a39f020be3e41a",
  issued_at: "2026-12-08T10:42:00+03:00", expires_at: "",
  screening_summary: { low_risk: 9 }, warnings: [], files: [],
};

/**
 * What an EU importer sees when the exporter sends them a link. No account.
 * Read-only, expiring, and revocable by the exporter.
 */
export function SharedPack() {
  const { token } = useParams<{ token: string }>();
  const sample = token === SAMPLE_TOKEN;
  const [pack, setPack] = useState<SharedPack | null>(sample ? SAMPLE_PACK : null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (sample) return;
    api<SharedPack>(`/v1/share/${encodeURIComponent(token)}`, { auth: false })
      .then(setPack)
      .catch((e) => setError(e instanceof ApiError && e.status === 404 ? "This link has expired or was withdrawn. Ask your supplier for a new one." : "The evidence pack could not be loaded. Try again."));
  }, [token, sample]);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8">
      {/* One wait, one splash: it carries on from the one the page opened with, then fades over the pack.
          The sample has nothing to wait for, so it has no splash: opened from the public page, a splash that
          left at once would only flash over the pack. */}
      {!sample && <SplashVeil leaving={!!pack || !!error} continued />}
      <Logo size={22} />
      {/* The page always has its one heading, also when the link has expired and there is no pack to show. */}
      {!pack && <h1 className="text-[32px] leading-10">Evidence pack</h1>}
      {error && <Notice tone="stop">{error}</Notice>}
      {pack && (
        <>
          <div>
            <h1 className="break-words text-[32px] leading-10">{sample ? "Sample evidence pack" : "Evidence pack"} for lot <span className="font-mono">{pack.lot_code}</span></h1>
            <p className="mt-2 text-muted-foreground">
              {/* Nobody supplied the sample, so its first line says who a pack comes from instead. */}
              {sample
                ? "An exporter sends a pack like this to an importer, for the importer's own due diligence under Regulation (EU) 2023/1115."
                : "Supplied by your exporter for your own due diligence under Regulation (EU) 2023/1115."}
              {" "}It is evidence, not a statement of compliance.
            </p>
          </div>
          {/* The sample says what it is before anything else is read. */}
          {sample && (
            <Notice tone="caution">
              This is a sample. The lot, the weight, the plots and the checksum are made up. It shows what an importer sees when an exporter sends a link.
            </Notice>
          )}
          <Card>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <dt className="text-muted-foreground">Coffee</dt><dd>{FORM_LABEL[pack.coffee_form] ?? pack.coffee_form}</dd>
              <dt className="text-muted-foreground">Weight</dt><dd className="num font-mono">{fmtKg(Number(pack.total_weight_kg))}</dd>
              <dt className="text-muted-foreground">Plots of production</dt><dd className="num font-mono">{pack.plot_count}</dd>
              <dt className="text-muted-foreground">Issued</dt>{/* The sample's date is written out: the server and the phone would each format a real date their own way. */}
              <dd className="num">{sample ? "8 Dec 2026, 10:42" : new Date(pack.issued_at).toLocaleString()}</dd>
              <dt className="text-muted-foreground">Link valid until</dt><dd className="num">{sample ? "A sample does not expire" : new Date(pack.expires_at).toLocaleDateString()}</dd>
              <dt className="text-muted-foreground">Manifest SHA-256</dt><dd className="break-all font-mono text-sm">{pack.manifest_sha256}</dd>
            </dl>
          </Card>
          <Card>
            <h2 className="mb-3 text-2xl leading-8">Deforestation risk screening</h2>
            <div className="flex flex-wrap gap-2">
              {Object.entries(pack.screening_summary).map(([k, n]) => (
                <Badge key={k} tone={k === "low_risk" ? "good" : k === "high_risk" ? "stop" : "caution"}>
                  <span className="num">{n}</span>&nbsp;{k.replace(/_/g, " ")}
                </Badge>
              ))}
            </div>
            {pack.warnings.map((w) => <p key={w} className="mt-3 text-sm text-warning-on-subtle">{w}</p>)}
          </Card>
          {sample ? (
            <p className="rounded-md border border-dashed border-input px-5 py-3">
              An issued pack has a button here that downloads the ZIP. The sample has no file.
            </p>
          ) : (
            <a
              href={`${API_URL}/v1/share/${encodeURIComponent(token)}/download`}
              className="inline-flex min-h-12 items-center justify-center rounded-md bg-primary px-5 font-medium text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed"
            >
              Download the pack (ZIP)
            </a>
          )}
          <p className="text-sm text-muted-foreground">
            The ZIP holds <span className="font-mono">plots.geojson</span> for upload to the EU Information System, the chain of custody, the screening report, legality answers and a manifest of checksums.
          </p>
          {sample && <Link href="/" className="inline-flex min-h-11 items-center self-start font-medium underline underline-offset-4">Back to Mwanyi Ai</Link>}
        </>
      )}
    </main>
  );
}
