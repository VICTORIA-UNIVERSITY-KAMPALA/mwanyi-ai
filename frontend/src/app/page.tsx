import type { Metadata } from "next";
import { HomeGate } from "@/components/landing/home-gate";
import { LandingMotion } from "@/components/landing/motion";
import { Hands } from "@/components/landing/hands";
import { Bar, Foot, Hero, Questions, Rules, Story } from "@/components/landing/sections";
import { Harvest } from "@/components/landing/wheel";
import "./landing.css";

const TITLE = "Mwanyi Ai: Ugandan coffee traced to its plot, for the EUDR";
const DESCRIPTION =
  "Mwanyi Ai records the plot boundary, the receipt and the lot for Robusta and Arabica grown in Uganda, " +
  "then seals the evidence pack an EU buyer needs under the EUDR. It works with no network.";

// Shared links need a full address. Set NEXT_PUBLIC_SITE_URL where the site is deployed.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  // The picture itself is drawn by opengraph-image.tsx beside this file.
  openGraph: { type: "website", url: "/", siteName: "Mwanyi Ai", title: TITLE, description: DESCRIPTION, locale: "en_UG" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

/**
 * The public landing page. A signed-in person never sees it: HomeGate sends them to the
 * screen for their role, and shows the splash in place of this page while it does.
 */
export default function LandingPage() {
  return (
    <>
      <HomeGate />
      <LandingMotion>
        {/* The scroller. It is one window tall and moves one screen at a time. See landing.css. */}
        {/* "light": this page is paper whatever the phone is set to. See tokens.css and ".lp-page" in landing.css. */}
        <div className="lp-page light">
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-30 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground">
            Skip to the page
          </a>
          <Bar />
          <main id="main" tabIndex={-1} className="outline-none">
            <Hero />
            <Story />
            <Hands />
            <Harvest />
            <Rules />
            <Questions />
          </main>
          <Foot />
        </div>
      </LandingMotion>
    </>
  );
}
