import { useSyncExternalStore } from "react";
import type { Lang } from "./types";

/**
 * The language the Assistant answers in, remembered on this phone. Chosen in the menu (components/app-shell.tsx),
 * read by the Assistant (app/(app)/planting/page.tsx). The app's own words stay English until Luganda is reviewed.
 */
const KEY = "mwanyi.assistantLang";
const EVENT = "mwanyi:assistantLang";

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useAssistantLang(): Lang {
  return useSyncExternalStore(
    subscribe,
    () => (localStorage.getItem(KEY) === "lg" ? "lg" : "en") as Lang,
    () => "en" as Lang,
  );
}

export function setAssistantLang(l: Lang) {
  localStorage.setItem(KEY, l);
  window.dispatchEvent(new Event(EVENT));
}
