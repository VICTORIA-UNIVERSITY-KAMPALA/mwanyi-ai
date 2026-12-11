"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { applyTheme, getTheme, getThemeChoice, setThemeChoice, subscribeTheme, type Theme, type ThemeChoice } from "@/lib/theme";

/**
 * Keeps <html> in step with the choice on this phone. One of these, in the root layout.
 * The script in the head has already set the class before the first paint. This sets it again before the
 * first paint React makes, because in development React puts <html> back to what the layout wrote, and
 * because a page kept by the service worker from before this change has no script. Then it follows a
 * choice made in another tab, and this phone's own setting when the choice is "Same as this phone".
 */
export function ThemeKeeper() {
  useLayoutEffect(() => {
    applyTheme();
    return subscribeTheme(applyTheme);
  }, []);
  return null;
}

/**
 * The choice, what is drawn, and the way to change it.
 *   const { choice, theme, setChoice } = useTheme();
 * `choice` is "light", "dark" or "system". `theme` is what the page shows now: "light" or "dark".
 * Both read light on the server and while the page wakes up, then the stored value.
 */
export function useTheme(): { choice: ThemeChoice; theme: Theme; setChoice: (choice: ThemeChoice) => void } {
  const choice = useSyncExternalStore(subscribeTheme, getThemeChoice, () => "light" as ThemeChoice);
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "light" as Theme);
  return { choice, theme, setChoice: setThemeChoice };
}
