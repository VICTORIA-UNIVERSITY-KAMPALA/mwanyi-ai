/**
 * Light and dark. The choice is kept on this phone, not with the person: a phone used in the sun stays light
 * whoever signs in. Nothing stored means light (DESIGN.md: light is the default for field use).
 *
 * The page is dark when <html> carries the class "dark" (tokens.css). Three things set that class, and all
 * three follow the one rule here, resolveTheme:
 *   - THEME_SCRIPT, in the <head> of every page, before anything is painted (app/layout.tsx);
 *   - ThemeKeeper, once React is running (components/theme.tsx);
 *   - setThemeChoice, when the person chooses in Settings.
 */

export type ThemeChoice = "light" | "dark" | "system";
/** What is drawn. "system" is a choice, never a result. */
export type Theme = "light" | "dark";

export const THEME_KEY = "mwanyi.theme";
const SYSTEM_DARK = "(prefers-color-scheme: dark)";
const CHANGED = "mwanyi:theme";

/** What was stored, as a choice. Nothing stored, or a word this version does not know, is light. */
export function parseTheme(raw: unknown): ThemeChoice {
  return raw === "dark" || raw === "system" ? raw : "light";
}

/** The one rule: "system" follows this phone, the other two are what they say. */
export function resolveTheme(choice: ThemeChoice, systemIsDark: boolean): Theme {
  if (choice === "system") return systemIsDark ? "dark" : "light";
  return choice;
}

/**
 * The same rule, as the script the browser runs while it reads the page. It is written out by hand because
 * it runs before any module has loaded. The test "the script in the head agrees with resolveTheme" in
 * lib.test.ts runs it against every stored value, so the two cannot drift apart.
 * A phone that refuses storage throws, the catch swallows it, and the page stays light.
 */
export const THEME_SCRIPT =
  `(function(){try{var c=localStorage.getItem("${THEME_KEY}");` +
  `var d=c==="dark"||(c==="system"&&matchMedia("${SYSTEM_DARK}").matches);` +
  'document.documentElement.classList.toggle("dark",d)}catch(e){}})()';

// A choice this phone could not store (storage full or refused). It holds until the page is closed.
let unsaved: ThemeChoice | null = null;

/** The choice kept on this phone. Light on the server and wherever storage cannot be read. */
export function getThemeChoice(): ThemeChoice {
  if (unsaved) return unsaved;
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "light";
  }
}

/** Whether this phone itself is set to dark. False on the server. */
export function systemIsDark(): boolean {
  try {
    return window.matchMedia(SYSTEM_DARK).matches;
  } catch {
    return false;
  }
}

/** What is drawn now, from the choice and this phone's own setting. */
export function getTheme(): Theme {
  return resolveTheme(getThemeChoice(), systemIsDark());
}

/** Puts the class on <html>, or takes it off. Safe to call again and again. */
export function applyTheme(): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", getTheme() === "dark");
}

/** Keeps the choice on this phone, draws it at once, and tells every shell on the page. */
export function setThemeChoice(choice: ThemeChoice): void {
  try {
    localStorage.setItem(THEME_KEY, choice);
    unsaved = null;
  } catch {
    unsaved = choice;
  }
  applyTheme();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
}

/**
 * Calls back when what is drawn may have changed: the choice was made here, it was made in another tab
 * (the storage event), or this phone itself went dark or light while the choice is "system".
 * Outside React on purpose, like the session: Prices draws a shell of its own, and both must agree.
 */
export function subscribeTheme(cb: () => void): () => void {
  const system = window.matchMedia(SYSTEM_DARK);
  window.addEventListener(CHANGED, cb);
  window.addEventListener("storage", cb);
  system.addEventListener("change", cb);
  return () => {
    window.removeEventListener(CHANGED, cb);
    window.removeEventListener("storage", cb);
    system.removeEventListener("change", cb);
  };
}
