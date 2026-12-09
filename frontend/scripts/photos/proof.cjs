// Put images side by side on chosen grounds, to judge a cut-out's edge by eye.
// usage (from frontend/): node scripts/photos/proof.cjs <out.jpg> <tileHeight> <ground1,ground2,...> <img1> <img2> ...
const sharp = require("sharp");

async function main() {
  const [out, hArg, grounds, ...imgs] = process.argv.slice(2);
  const H = Number(hArg);
  const tiles = [];
  let x = 0;
  for (const g of grounds.split(",")) {
    for (const f of imgs) {
      const buf = await sharp(f).resize({ height: H }).flatten({ background: g }).png().toBuffer();
      const m = await sharp(buf).metadata();
      tiles.push({ input: buf, left: x, top: 0 });
      x += m.width + 8;
    }
  }
  await sharp({ create: { width: x, height: H, channels: 3, background: "#888888" } }).composite(tiles).jpeg({ quality: 90 }).toFile(out);
  console.log(out, x + "x" + H);
}
main().catch((e) => { console.error(e); process.exit(1); });
