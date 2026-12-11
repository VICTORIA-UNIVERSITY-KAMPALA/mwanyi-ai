// Turn a model cut-out into a clean WebP with alpha. Needs only sharp.
//
// usage (from frontend/):
//   node scripts/photos/clean-cutout.cjs <cut.png> <out.webp> --rgb=<master> [options]
//
//   <cut.png>      output of cut.py. Only its alpha channel is used when --rgb is given.
//   --rgb=<file>   take the colour from this file, the untouched master. ALWAYS give it for a
//                  cut.py result: rembg stores colour already multiplied by alpha, so soft pixels
//                  come out too dark if the colour is read from its PNG. Any size; it is scaled.
//   --floor=11     alpha at or below this becomes fully clear. 11 only drops faint haze. Raise it
//                  (70 to 150) when the model leaves ghosts of a blurred ground.
//   --ceil=255     alpha at or above this becomes fully solid. The model's mask is rarely 255 even
//                  deep inside the object, which makes the object see-through. 150 to 200 fixes it.
//   --islands=0    drop every loose piece smaller than this percent of the largest piece.
//   --erode=1      pull the edge in by this many pixels.
//   --feather=0.6  soften the edge (values under 0.6 do nothing in sharp).
//   --max=2000     widest output in pixels.
//
// Order of work: floor and ceiling, loose pieces, edge pulled in, feather, colour of soft edge
// pixels replaced with colour bled from solid neighbours, trim, resize, WebP.
const sharp = require('sharp');

function options(argv) {
  const o = { floor: 11, ceil: 255, islands: 0, erode: 1, feather: 0.6, max: 2000, rgb: null };
  const rest = [];
  for (const a of argv) {
    const m = a.match(/^--([a-z]+)=(.*)$/);
    if (!m) { rest.push(a); continue; }
    if (!(m[1] in o)) throw new Error(`unknown option --${m[1]}`);
    o[m[1]] = m[1] === 'rgb' ? m[2] : Number(m[2]);
  }
  if (rest.length !== 2) throw new Error('usage: clean-cutout.cjs <cut.png> <out.webp> --rgb=<master> [options]');
  return { ...o, inPath: rest[0], outPath: rest[1] };
}

// 3x3 minimum filter, k passes: pulls the opaque area in by k px.
// Written by hand because sharp 0.35.6 returns 3 channels for 1-channel raw input,
// and its erode()/dilate() act in the opposite direction to the documentation.
function shrink(mask, w, h, k) {
  let src = mask;
  for (let p = 0; p < k; p++) {
    const dst = Buffer.alloc(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let m = 255;
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const v = src[yy * w + xx]; if (v < m) m = v; } }
      dst[y * w + x] = m;
    }
    src = dst;
  }
  return src;
}

// Clear every connected piece whose area is under pct% of the largest piece.
function dropIslands(alpha, w, h, pct) {
  const n = w * h;
  const label = new Int32Array(n);
  const areas = [0];
  const stack = [];
  for (let s = 0; s < n; s++) {
    if (!alpha[s] || label[s]) continue;
    const id = areas.length;
    let area = 0;
    label[s] = id; stack.push(s);
    while (stack.length) {
      const i = stack.pop(); area++;
      const x = i % w;
      if (x > 0 && alpha[i - 1] && !label[i - 1]) { label[i - 1] = id; stack.push(i - 1); }
      if (x < w - 1 && alpha[i + 1] && !label[i + 1]) { label[i + 1] = id; stack.push(i + 1); }
      if (i >= w && alpha[i - w] && !label[i - w]) { label[i - w] = id; stack.push(i - w); }
      if (i < n - w && alpha[i + w] && !label[i + w]) { label[i + w] = id; stack.push(i + w); }
    }
    areas.push(area);
  }
  let largest = 0;
  for (const a of areas) if (a > largest) largest = a;
  const min = largest * pct / 100;
  const out = Buffer.from(alpha);
  for (let i = 0; i < n; i++) if (label[i] && areas[label[i]] < min) out[i] = 0;
  return out;
}

const gray = (buf, w, h) => sharp(buf, { raw: { width: w, height: h, channels: 1 } });
const rawGray = (img) => img.toColourspace('b-w').raw().toBuffer();

async function main() {
  const o = options(process.argv.slice(2));
  const { width: w, height: h } = await sharp(o.inPath).metadata();
  const n = w * h;

  // 1. alpha: floor and ceiling, loose pieces, edge in, feather
  let alpha = await rawGray(sharp(o.inPath).ensureAlpha().extractChannel('alpha'));
  const span = Math.max(1, o.ceil - o.floor);
  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    alpha[i] = a <= o.floor ? 0 : a >= o.ceil ? 255 : Math.round(((a - o.floor) * 255) / span);
  }
  if (o.islands > 0) alpha = dropIslands(alpha, w, h, o.islands);
  const core = Buffer.from(alpha); // before the edge work: tells solid from soft
  if (o.erode > 0) alpha = shrink(alpha, w, h, o.erode);
  if (o.feather > 0) alpha = await rawGray(gray(alpha, w, h).blur(o.feather));

  // 2. colour: from the master when given, never multiplied by alpha
  const rgbSource = o.rgb
    ? sharp(o.rgb).rotate().resize({ width: w, height: h, fit: 'fill' })
    : sharp(o.inPath);
  const rgb = await rgbSource.removeAlpha().toColourspace('srgb').raw().toBuffer();

  // 3. soft edge pixels take colour bled from solid neighbours, so the old ground never shows in them
  const solid = Buffer.alloc(n);
  const pre = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) {
    if (core[i] >= 250) {
      solid[i] = 255;
      pre[i * 3] = rgb[i * 3]; pre[i * 3 + 1] = rgb[i * 3 + 1]; pre[i * 3 + 2] = rgb[i * 3 + 2];
    }
  }
  const preBlur = await sharp(pre, { raw: { width: w, height: h, channels: 3 } }).blur(2).raw().toBuffer();
  const solidBlur = await rawGray(gray(solid, w, h).blur(2));

  const out = Buffer.alloc(n * 4);
  let soft = 0, opaque = 0, shown = 0;
  for (let i = 0; i < n; i++) {
    let r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    if (core[i] < 250 && solidBlur[i] > 8) {
      const k = 255 / solidBlur[i];
      r = Math.min(255, Math.round(preBlur[i * 3] * k));
      g = Math.min(255, Math.round(preBlur[i * 3 + 1] * k));
      b = Math.min(255, Math.round(preBlur[i * 3 + 2] * k));
    }
    const a = alpha[i];
    if (a > 0) { shown++; if (a === 255) opaque++; else soft++; }
    out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = a;
  }

  // 4. trim to the object, cap the width, export WebP with alpha. sharp drops all metadata here.
  const trimmed = await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
    .png().toBuffer();
  const result = await sharp(trimmed)
    .resize({ width: o.max, withoutEnlargement: true })
    .webp({ quality: 82, alphaQuality: 90, effort: 6, smartSubsample: true })
    .toFile(o.outPath);
  console.log(JSON.stringify({
    in: `${w}x${h}`, out: `${result.width}x${result.height}`, bytes: result.size,
    solidPct: +((opaque * 100) / Math.max(1, shown)).toFixed(1), // share of the object that is fully solid
    softPct: +((soft * 100) / Math.max(1, shown)).toFixed(1),    // a few percent is a normal edge; much more means haze or a see-through object
  }));
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
