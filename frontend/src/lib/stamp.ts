/**
 * The moment a receipt is saved ends the buy on a win (DESIGN.md, section 4 "The saved receipt" and section 7 "The stamp": peak-end).
 * The stamp lands on the receipt and, at the same instant, a phone that can gives one firm double tap,
 * and, only if the clerk switched sounds on in Settings, one short low thud. Sounds are off unless chosen.
 */
const SOUND_KEY = "mwanyi.sounds";
const CHANGED = "mwanyi:sounds";

// A choice this phone could not store (storage full or refused). It holds until the page is closed.
let unsaved: boolean | null = null;

export function soundsOn(): boolean {
  if (unsaved !== null) return unsaved;
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(SOUND_KEY) === "on";
  } catch {
    return false;
  }
}
export function setSounds(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
    unsaved = null;
  } catch {
    unsaved = on;
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
}

/**
 * Calls back when the switch may have changed: here, or in another tab (the storage event).
 * A small store, like the theme (lib/theme.ts), so every place that shows the switch stays in step.
 */
export function subscribeSounds(cb: () => void): () => void {
  window.addEventListener(CHANGED, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(CHANGED, cb);
    window.removeEventListener("storage", cb);
  };
}

/** One short low thud, drawn by the browser: no sound file to download, nothing that repeats. */
function thud(): void {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(150, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.12);
  gain.gain.setValueAtTime(0.35, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.17);
  osc.onended = () => void ctx.close();
}

/** Call when the stamp lands. */
export function stampLanded(): void {
  navigator.vibrate?.([14, 50, 22]);
  if (soundsOn()) thud();
}
