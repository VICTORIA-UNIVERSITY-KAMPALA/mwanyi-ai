"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { handover, Splash } from "@/components/splash";
import { homeFor, usableSession } from "@/lib/session";

// A person who is signed in on this phone opens the app at "/", and must land on their home
// screen, not on the public page. The session lives in the browser, so the server cannot know.
// This script runs while the browser reads the page, before anything is painted: if a session
// is stored, it swaps the page for the splash. It does that with a style sheet held in script,
// not by changing an element, because React would report a changed element as a mismatch.
// It only reads whether a session is stored. Whether it is still valid is decided below.
const SHOW_SPLASH_IF_SIGNED_IN =
  'try{if(localStorage.getItem("mwanyi.session")){var s=new CSSStyleSheet();' +
  's.replaceSync(".lp-page{display:none}.lp-gate{display:block}");' +
  'document.adoptedStyleSheets=document.adoptedStyleSheets.concat(s);window.__lpGate=s}}catch(e){}';

/** Takes the splash away again and shows the public page. */
function showPage() {
  const w = window as Window & { __lpGate?: CSSStyleSheet };
  if (!w.__lpGate) return;
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== w.__lpGate);
  delete w.__lpGate;
}

/** Sends a signed-in person to the screen for their role. Everyone else sees the public page. */
export function HomeGate() {
  const router = useRouter();
  useEffect(() => {
    // The same test the shell uses, so "/" never sends someone to a screen that sends them back.
    const session = usableSession();
    if (session) {
      // Tell the next screen a splash is already showing, so it carries the same one on and fades it out.
      handover.at = performance.now();
      router.replace(homeFor(session.role));
    } else {
      // Nobody is signed in on this phone: show the public page after all.
      showPage();
    }
  }, [router]);
  return (
    <>
      {/*
        The browser only runs a script that arrives in the page itself. On the client the type is
        text/plain, so React does not warn about a script it could never run. This is the pattern in
        the Next guide "Preventing flash before hydration".
      */}
      <script
        type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: SHOW_SPLASH_IF_SIGNED_IN }}
      />
      <div className="lp-gate">
        <Splash cover />
      </div>
    </>
  );
}
