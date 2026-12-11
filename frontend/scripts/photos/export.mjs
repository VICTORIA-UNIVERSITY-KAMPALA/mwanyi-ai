// Make the shipped photograph files from photos/exports.json.
//
// Run from frontend/:
//   node scripts/photos/export.mjs            encode, write the files, the module, the worker's list and the register
//   node scripts/photos/export.mjs --check    change nothing; fail if anything is out of step. Needs no sharp.
//
// A source is a master, or the cut-out made from it. Both are checked against their SHA-256 in
// photos/register.json before a pixel is read, so a shipped file can always be traced to an approved one.
// Each file's name carries a hash of its own bytes, so a name never changes what it holds and can be
// cached for ever. The files are committed: the site build never runs this script.
//
// It never mirrors, never enlarges, never flattens a cut-out onto a ground, and keeps no metadata
// (sharp drops it, location included, and writes sRGB).

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const at = (rel) => join(root, ...rel.split("/"));
const checkOnly = process.argv.includes("--check");

const OUT_DIR = "public/images/p"; // only this script writes here
const OUT_URL = "/images/p";
const MODULE = "src/lib/photos.gen.ts";
const WORKER_LIST = "public/sw-photos.js";
const REGISTER = "photos/register.json";
const MANIFEST = "photos/exports.json";
const NAME = /^([a-z0-9-]+)-(\d+)\.([0-9a-f]{10})\.webp$/;
const ENCODE = {
  photo: { quality: 78, effort: 6, smartSubsample: true },
  // the same settings clean-cutout.cjs writes its cut-outs with
  cutout: { quality: 82, alphaQuality: 90, effort: 6, smartSubsample: true },
};

const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const fail = (msg) => { throw new Error(msg); };
const whole = (n) => Number.isInteger(n) && n >= 0;

const registerText = readFileSync(at(REGISTER), "utf8");
const register = JSON.parse(registerText);
const manifest = JSON.parse(readFileSync(at(MANIFEST), "utf8"));

// Read one export row against the register. Throws on anything that would ship a wrong file.
function plan(x) {
  const say = (msg) => fail(`${x.id}: ${msg}`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.id ?? "")) fail(`export id "${x.id}" must be lower-case words joined by hyphens`);
  const row = register.photos.find((p) => p.file === x.photo) ?? say(`no register row for ${x.photo}`);
  const c = row.checks ?? {};
  if (c.noFace !== true || c.notMirrored !== true || c.realPhotograph !== true) say(`${x.photo} has not passed the by-eye checks in the register`);

  let source;
  if (x.from === "master") {
    source = { file: `photos/masters/${row.file}`, ...row.master };
  } else if (x.from === "cut-out") {
    source = row.derived.find((d) => d.kind === "cut-out") ?? say(`${x.photo} has no cut-out in the register`);
  } else say(`"from" must be "master" or "cut-out"`);
  const cutout = x.from === "cut-out";

  const crop = x.crop ?? { left: 0, top: 0, width: source.width, height: source.height };
  if (![crop.left, crop.top, crop.width, crop.height].every(whole) || crop.width < 1 || crop.height < 1) say("crop must be whole pixels");
  if (crop.left + crop.width > source.width || crop.top + crop.height > source.height) say(`crop runs outside the ${source.width} x ${source.height} source`);

  // Limits written on the register row by whoever checked the photo. They are in master pixels.
  const limits = row.limits ?? {};
  if (!cutout) for (const a of limits.avoid ?? []) {
    const apart = crop.left >= a.left + a.width || a.left >= crop.left + crop.width || crop.top >= a.top + a.height || a.top >= crop.top + crop.height;
    if (!apart) say(`crop touches an area the register says to keep out of every shipped file: ${a.why}`);
  }

  const widths = [...new Set(x.widths ?? [])].sort((a, b) => a - b);
  if (!widths.length || !widths.every((w) => whole(w) && w > 0)) say("widths must be a list of whole pixel widths");
  const widest = Math.min(crop.width, limits.maxWidth ?? Infinity);
  if (widths.at(-1) > widest) say(`widest file allowed is ${widest} px: a photo is never enlarged${limits.maxWidth ? ", and the register caps this one" : ""}`);
  if (x.precache != null && !widths.includes(x.precache)) say("precache must be one of the widths");

  const focus = x.focus ?? { x: crop.left + crop.width / 2, y: crop.top + crop.height / 2 };
  const fx = Math.round(((focus.x - crop.left) * 100) / crop.width);
  const fy = Math.round(((focus.y - crop.top) * 100) / crop.height);
  if (fx < 0 || fx > 100 || fy < 0 || fy > 100) say("focus lies outside the crop");

  if (x.quality != null && !(whole(x.quality) && x.quality >= 40 && x.quality <= 95)) say("quality must be a whole number from 40 to 95");
  const encode = { ...(cutout ? ENCODE.cutout : ENCODE.photo), ...(x.quality != null ? { quality: x.quality } : {}) };
  // What the shipped bytes depend on. --check compares it, so an edited export that was not run is caught.
  const recipe = (width) => sha(JSON.stringify([source.sha256, crop, width, encode])).slice(0, 16);
  return { x, row, source, cutout, crop, widths, encode, recipe, position: `${fx}% ${fy}%` };
}

async function make(sharp, p) {
  const bytes = readFileSync(at(p.source.file));
  if (sha(bytes) !== p.source.sha256) fail(`${p.x.id}: ${p.source.file} is not the file the register describes`);
  const meta = await sharp(bytes).metadata();
  if ((meta.orientation ?? 1) !== 1) fail(`${p.x.id}: ${p.source.file} is stored turned; crops are in stored pixels, so fix the source first`);
  if (meta.width !== p.source.width || meta.height !== p.source.height) fail(`${p.x.id}: ${p.source.file} is not the size the register gives`);

  const made = [];
  let hold = null;
  for (const width of p.widths) {
    const { data, info } = await sharp(bytes).extract(p.crop).resize({ width }).webp(p.encode).toBuffer({ resolveWithObject: true });
    if (!p.cutout && hold === null) {
      // The mean colour of the smallest file: a flat ground for the slot while the photo loads. A cut-out has no ground.
      const { channels } = await sharp(data).stats();
      hold = "#" + channels.slice(0, 3).map((ch) => Math.round(ch.mean).toString(16).padStart(2, "0")).join("");
    }
    const digest = sha(data);
    const file = `${OUT_DIR}/${p.x.id}-${info.width}.${digest.slice(0, 10)}.webp`;
    if (!existsSync(at(file))) writeFileSync(at(file), data);
    else if (sha(readFileSync(at(file))) !== digest) fail(`${file} exists with other bytes`);
    made.push({
      file, kind: "shipped", export: p.x.id, from: p.source.file, crop: p.crop,
      width: info.width, height: info.height, bytes: data.length, sha256: digest,
      changes: p.x.changes ?? (p.cutout ? "background removed, cropped" : "cropped"),
      method: `export.mjs; sharp ${sharp.versions.sharp}; webp ${JSON.stringify(p.encode)}`,
      recipe: p.recipe(info.width), hold, position: p.position,
      alt: p.x.alt ?? "", usedOn: p.x.usedOn ?? [], precache: p.x.precache === info.width,
    });
  }
  for (const m of made) m.hold = hold;
  return made;
}

// The module and the worker's list are written from the register alone, so --check can rebuild them without sharp.
function render(plans) {
  const url = (d) => `${OUT_URL}/${d.file.slice(OUT_DIR.length + 1)}`;
  const q = JSON.stringify;
  const all = [];
  const precache = [];
  let entries = "";
  for (const p of plans) {
    const files = p.row.derived.filter((d) => d.kind === "shipped" && d.export === p.x.id).sort((a, b) => a.width - b.width);
    const want = p.widths.map((w) => p.recipe(w)).join();
    if (files.map((d) => d.recipe).join() !== want || files.map((d) => d.width).join() !== p.widths.join()) {
      fail(`${p.x.id}: the register does not hold this export as photos/exports.json now describes it. Run the export.`);
    }
    for (const d of files) {
      if (!NAME.test(d.file.slice(OUT_DIR.length + 1))) fail(`${d.file}: not a name this script writes`);
      if (!existsSync(at(d.file)) || sha(readFileSync(at(d.file))) !== d.sha256) fail(`${d.file} is missing or is not the file the register describes`);
      all.push(url(d));
      if (d.precache) precache.push(url(d));
    }
    const widest = files.at(-1);
    const src = files.find((d) => d.width >= 640) ?? widest;
    entries +=
      `  ${q(p.x.id)}: {\n` +
      `    src: ${q(url(src))},\n` +
      `    srcSet: ${q(files.map((d) => `${url(d)} ${d.width}w`).join(", "))},\n` +
      `    width: ${widest.width},\n` +
      `    height: ${widest.height},\n` +
      `    hold: ${q(widest.hold)},\n` +
      `    position: ${q(widest.position)},\n` +
      `    cutout: ${p.cutout},\n` +
      `    alt: ${q(widest.alt)},\n` +
      `  },\n`;
  }
  // The credits page reads this list. A photograph is on it as soon as one of its files is shipped.
  const credits = register.photos
    .filter((row) => plans.some((p) => p.row === row))
    .map((row) => ({
      title: row.title, author: row.author, source: row.source, sourcePage: row.sourcePage,
      licence: row.licence, licenceUrl: row.licenceUrl ?? null, required: row.creditRequired === true,
      changes: [...new Set(plans.filter((p) => p.row === row).map((p) => p.x.changes ?? (p.cutout ? "background removed, cropped" : "cropped")))].join("; "),
    }));
  const module =
    "// Written by scripts/photos/export.mjs from photos/exports.json. Do not edit: change the export and run `npm run photos`.\n\n" +
    "export type Photo = {\n" +
    "  /** One file, for anything that does not read srcSet. */\n" +
    "  src: string;\n" +
    "  /** Every width, for the srcSet attribute. The slot gives its own sizes. */\n" +
    "  srcSet: string;\n" +
    "  /** Pixel size of the widest file. Its shape holds the room before the bytes arrive. */\n" +
    "  width: number;\n" +
    "  height: number;\n" +
    "  /** A flat colour for the slot while the file loads. null for a cut-out: it has no ground. */\n" +
    "  hold: string | null;\n" +
    "  /** Where the subject sits, for object-position when the slot cuts the photo. */\n" +
    "  position: string;\n" +
    "  cutout: boolean;\n" +
    "  alt: string;\n" +
    "};\n\n" +
    `export const PHOTOS = {\n${entries}} as const satisfies Record<string, Photo>;\n\n` +
    "export type PhotoId = keyof typeof PHOTOS;\n\n" +
    "/** One line of the credits page for each photograph that is shipped, in the order of the register. */\n" +
    "export type Credit = {\n" +
    "  title: string;\n" +
    "  author: string;\n" +
    "  source: string;\n" +
    "  sourcePage: string;\n" +
    "  licence: string;\n" +
    "  licenceUrl: string | null;\n" +
    "  /** The licence asks for the author to be named. The page names every author all the same. */\n" +
    "  required: boolean;\n" +
    "  /** What was done to the photograph, as the licences ask to be stated. */\n" +
    "  changes: string;\n" +
    "};\n\n" +
    `export const CREDITS: readonly Credit[] = ${JSON.stringify(credits, null, 2)};\n`;
  const list =
    "// Written by scripts/photos/export.mjs. Read by sw.js. Do not edit.\n" +
    `self.PHOTO_FILES = ${JSON.stringify(all.sort(), null, 2)};\n` +
    `self.PHOTO_PRECACHE = ${JSON.stringify(precache.sort(), null, 2)};\n`;
  return { module, list, all };
}

async function main() {
  const ids = manifest.exports.map((x) => x.id);
  if (new Set(ids).size !== ids.length) fail("two exports share one id");
  const plans = manifest.exports.map(plan);

  if (!checkOnly) {
    const { default: sharp } = await import("sharp");
    mkdirSync(at(OUT_DIR), { recursive: true });
    const fresh = new Map();
    for (const p of plans) fresh.set(p, await make(sharp, p));
    // The register lists exactly what is shipped now: old "shipped" rows go, cut-out rows are left alone.
    for (const row of register.photos) row.derived = row.derived.filter((d) => d.kind !== "shipped");
    for (const [p, made] of fresh) {
      p.row.derived.push(...made);
      console.log(`${p.x.id}: ${made.map((m) => `${m.width}w ${(m.bytes / 1024).toFixed(1)} KB`).join(", ")}`);
    }
    for (const row of register.photos) {
      const used = [...new Set(row.derived.flatMap((d) => d.usedOn ?? []))].sort();
      if (used.length) row.usedOn = used; else delete row.usedOn;
    }
  }

  const { module, list, all } = render(plans);
  const onDisk = existsSync(at(OUT_DIR)) ? readdirSync(at(OUT_DIR)) : [];
  const strays = onDisk.filter((f) => !all.includes(`${OUT_URL}/${f}`));
  const nextRegister = JSON.stringify(register, null, 2) + "\n";

  if (checkOnly) {
    const stale = [];
    if (!existsSync(at(MODULE)) || readFileSync(at(MODULE), "utf8") !== module) stale.push(MODULE);
    if (!existsSync(at(WORKER_LIST)) || readFileSync(at(WORKER_LIST), "utf8") !== list) stale.push(WORKER_LIST);
    if (stale.length) fail(`out of step with the register: ${stale.join(", ")}. Run the export.`);
    if (strays.length) fail(`in ${OUT_DIR} with no row in the register: ${strays.join(", ")}`);
    console.log(`ok: ${all.length} shipped files match the register`);
    return;
  }
  // Files this script wrote for an export that has since changed are removed: the register no longer has a row for them.
  for (const f of strays) {
    if (NAME.test(f)) { unlinkSync(at(`${OUT_DIR}/${f}`)); console.log(`removed ${f}`); }
    else fail(`${OUT_DIR}/${f} was not written by this script. Move it out: only exports live there.`);
  }
  writeFileSync(at(MODULE), module);
  writeFileSync(at(WORKER_LIST), list);
  if (nextRegister !== registerText) writeFileSync(at(REGISTER), nextRegister);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
