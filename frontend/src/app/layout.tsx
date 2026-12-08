import type { Metadata, Viewport } from "next";
import { Big_Shoulders_Stencil, Martian_Mono, Schibsted_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { PressMark } from "@/components/press";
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
    <html lang="en" className={`${stencil.variable} ${schibsted.variable} ${martian.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {children}
        <PressMark />
      </body>
    </html>
  );
}
