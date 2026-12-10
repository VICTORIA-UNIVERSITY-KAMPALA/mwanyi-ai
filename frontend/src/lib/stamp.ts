/**
 * The moment a receipt is saved ends the buy on a win (DESIGN.md, "Motion": peak-end).
 * The stamp lands on the receipt and, at the same instant, a phone that can gives one firm double tap,
 * and, only if the clerk switched sounds on in the menu, one short low thud. Sounds are off unless chosen.
 */
const SOUND_KEY = "mwanyi.sounds";

export function soundsOn(): boolean {
  return typeof localStorage !== "undefined" && localStorage.getItem(SOUND_KEY) === "on";
}
export function setSounds(on: boolean): void {
  localStorage.setItem(SOUND_KEY, on ? "on" : "off");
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
