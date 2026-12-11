// Cut an object off a plain white ground without any model.
// 1. Flood from the border through near-white pixels: that is the ground.
// 2. In a thin band beside the ground, turn whiteness into transparency and take the white back out of the colour,
//    so no pale fringe is left on a cream page.
// usage (from frontend/): node scripts/photos/cut-white.cjs <in> <out.webp> [threshold=238] [band=3] [T2=249] [MIN=120]
const sharp = require("sharp");

async function main() {
  const [src, out, tArg, bArg] = process.argv.slice(2);
  const T = Number(tArg ?? 238);
  const BAND = Number(bArg ?? 3);
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  const px = (i) => i * 4;
  const nearWhite = (i) => {
    const p = px(i), r = data[p], g = data[p + 1], b = data[p + 2];
    const lo = Math.min(r, g, b), hi = Math.max(r, g, b);
    return lo >= T && hi - lo <= 14;
  };

  // 1. ground = near-white pixels joined to the border
  const ground = new Uint8Array(n);
  const stack = [];
  const push = (i) => { if (!ground[i] && nearWhite(i)) { ground[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }

  // 1b. pockets: flat pure white shut in by the object (the gap between two leaves). A petal is white too,
  //     but it is shaded, so only large patches of flat white count.
  const T2 = Number(process.argv[6] ?? 249), MIN = Number(process.argv[7] ?? 120);
  const flat = (i) => { const p = px(i); const lo = Math.min(data[p], data[p + 1], data[p + 2]), hi = Math.max(data[p], data[p + 1], data[p + 2]); return lo >= T2 && hi - lo <= 5; };
  const seen = new Uint8Array(n);
  let pockets = 0;
  for (let s = 0; s < n; s++) {
    if (ground[s] || seen[s] || !flat(s)) continue;
    const comp = [s]; seen[s] = 1;
    for (let k = 0; k < comp.length; k++) {
      const i = comp[k], x = i % w, y = (i / w) | 0;
      const tryAdd = (j) => { if (!ground[j] && !seen[j] && flat(j)) { seen[j] = 1; comp.push(j); } };
      if (x > 0) tryAdd(i - 1);
      if (x < w - 1) tryAdd(i + 1);
      if (y > 0) tryAdd(i - w);
      if (y < h - 1) tryAdd(i + w);
    }
    if (comp.length >= MIN) { for (const i of comp) ground[i] = 1; pockets++; }
  }
  console.error(`pockets cleared: ${pockets}`);

  // 2. distance from the ground, up to BAND pixels (a few passes of a 3x3 grow)
  const dist = new Uint8Array(n).fill(255);
  let frontier = [];
  for (let i = 0; i < n; i++) if (ground[i]) { dist[i] = 0; }
  for (let i = 0; i < n; i++) {
    if (!ground[i]) continue;
    const x = i % w, y = (i / w) | 0;
    if ((x > 0 && !ground[i - 1]) || (x < w - 1 && !ground[i + 1]) || (y > 0 && !ground[i - w]) || (y < h - 1 && !ground[i + w])) frontier.push(i);
  }
  for (let d = 1; d <= BAND; d++) {
    const next = [];
    for (const i of frontier) {
      const x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (dist[j] > d) { dist[j] = d; next.push(j); }
      }
    }
    frontier = next;
  }

  let cleared = 0, soft = 0;
  for (let i = 0; i < n; i++) {
    const p = px(i);
    if (ground[i]) { data[p + 3] = 0; cleared++; continue; }
    if (dist[i] > BAND) continue;
    // whiteness to alpha, then un-mix the white
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const lo = Math.min(r, g, b);
    let a = 1 - lo / 255;                  // 0 for white, 1 for a channel at zero
    a = Math.min(1, a * 1.9);              // most real edge pixels stay solid
    if (a < 0.04) { data[p + 3] = 0; cleared++; continue; }
    if (a < 1) {
      data[p] = Math.max(0, Math.min(255, Math.round((r - (1 - a) * 255) / a)));
      data[p + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - a) * 255) / a)));
      data[p + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - a) * 255) / a)));
      data[p + 3] = Math.round(a * 255);
      soft++;
    }
  }

  await sharp(data, { raw: { width: w, height: h, channels: 4 } }).trim({ threshold: 1 }).webp({ quality: 86, alphaQuality: 92, effort: 6 }).toFile(out);
  const m = await sharp(out).metadata();
  console.log(JSON.stringify({ in: `${w}x${h}`, out: `${m.width}x${m.height}`, groundPct: +(100 * cleared / n).toFixed(1), softEdgePx: soft }));
}
main().catch((e) => { console.error(e); process.exit(1); });
