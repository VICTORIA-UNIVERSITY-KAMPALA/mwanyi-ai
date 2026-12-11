import type { Metadata, Viewport } from "next";
import { Big_Shoulders_Stencil, Martian_Mono, Schibsted_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { PressMark } from "@/components/press";
import { ThemeKeeper } from "@/components/theme";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Display: one line per screen, large, in capitals. Stencil letters, like the marks painted on a coffee sack.
const stencil = Big_Shoulders_Stencil({
  variable: "--font-stencil",
  subsets: ["latin", "latin-ext"],
  weight: ["700", "800", "900"],
  display: "swap",
});

// Reading and controls. latin-ext carries the Luganda eng (ŋ, Ŋ).
const schibsted = Schibsted_Grotesk({
  variable: "--font-schibsted",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

// Every weight, price, code and coordinate.
// Not preloaded, on purpose. Each family preloads two files, and six preloads are requested before
// the stylesheet. Over HTTP/1.1 a browser opens six connections to a host, so the stylesheet, which
// blocks the first paint, had to wait for a font to finish. The mono face never draws the first thing
// a person reads, so it loads when the stylesheet asks for it and swaps in.
const martian = Martian_Mono({
  variable: "--font-martian",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  // Every page's share image and links need the site's full address, not only the landing page's.
  // Set NEXT_PUBLIC_SITE_URL where the site is deployed (see the deploy command in docs/ROADMAP.md).
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Mwanyi Ai", template: "%s | Mwanyi Ai" },
  description: "Coffee intake, segregated lots and EUDR evidence packs for Ugandan exporters and cooperatives.",
  applicationName: "Mwanyi Ai",
};

export const viewport: Viewport = {
  themeColor: "#241b15",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// The children are typed by hand. Next's own LayoutProps type is generated into .next/ by a build or
// by `next dev`, so a clean checkout (CI) that only type checks does not have it.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The script in the head adds the class "dark" here when this phone is set to dark, so the server and the
    // browser can differ on this one element. suppressHydrationWarning tells React to keep what the browser has.
    <html
      lang="en" suppressHydrationWarning
      className={`${stencil.variable} ${schibsted.variable} ${martian.variable} h-full antialiased`}
    >
      <head>
        {/*
          Light or dark is kept on the phone, so the server cannot know it. This runs while the browser reads
          the page, before anything is painted, so a dark phone never shows a paper screen first. The page
          stays static: no cookie is read. The type is the pattern from components/landing/home-gate.tsx and
          the Next guide "Preventing flash before hydration". The rule itself is in lib/theme.ts.
        */}
        <script
          type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeKeeper />
        {children}
        <PressMark />
      </body>
    </html>
  );
}
