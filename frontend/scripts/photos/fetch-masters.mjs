// Fetch the master photographs listed in photos/register.json into photos/masters/.
//
// Run from frontend/:   node scripts/photos/fetch-masters.mjs [--force]
//
// A file that is already on disk is checked against its registered SHA-256 and never
// re-fetched, unless --force is given. A freshly fetched file is checked to be an image, and
// its size, pixel dimensions and SHA-256 are recorded in the register. If the source serves
// bytes that differ from a registered master, nothing is written and the run fails: the
// register is the proof of which file was approved, so it is never changed to fit the disk.
// To fetch a photo at a larger size: set "master" to null in its row, change fetchUrl,
// delete the file, and run again. Then re-make anything derived from it. It sends no cookie and no personal detail: only a generic client name.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const registerPath = join(root, "photos", "register.json");
const mastersDir = join(root, "photos", "masters");
const force = process.argv.includes("--force");

const register = JSON.parse(readFileSync(registerPath, "utf8"));
mkdirSync(mastersDir, { recursive: true });

const before = JSON.stringify(register);
let failed = 0;
for (const photo of register.photos) {
  const target = join(mastersDir, photo.file);
  let bytes;
  if (existsSync(target) && !force) {
    // A file already on disk is only verified. The register is never rewritten to match it.
    const have = createHash("sha256").update(readFileSync(target)).digest("hex");
    if (photo.master?.sha256 && photo.master.sha256 !== have) {
      console.error(`DIFFERS ${photo.file}: the file on disk is not the registered master`);
      failed += 1;
    } else if (!photo.master?.sha256) {
      console.error(`UNREGISTERED ${photo.file}: on disk but has no hash in the register; delete it and run again`);
      failed += 1;
    } else {
      console.log(`have   ${photo.file}`);
    }
    continue;
  } else {
    const res = await fetch(photo.fetchUrl, {
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (static site photo fetch)" },
    });
    if (!res.ok) {
      console.error(`FAILED ${photo.file}: HTTP ${res.status}`);
      failed += 1;
      continue;
    }
    bytes = Buffer.from(await res.arrayBuffer());
  }

  // Never trust the extension or the content type: let the decoder say what it is.
  let meta;
  try {
    meta = await sharp(bytes).metadata();
  } catch {
    console.error(`FAILED ${photo.file}: the bytes are not an image`);
    failed += 1;
    continue;
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (photo.master?.sha256 && photo.master.sha256 !== sha256) {
    // The source now serves different bytes from the approved file. Keep the register and the disk as they are.
    console.error(`CHANGED ${photo.file}: the source no longer serves the registered bytes; nothing written. To accept the new file, set "master" to null in its register row and run again.`);
    failed += 1;
    continue;
  }
  writeFileSync(target, bytes);
  photo.master = {
    bytes: bytes.length,
    width: meta.width,
    height: meta.height,
    format: meta.format,
    hasAlpha: Boolean(meta.hasAlpha),
    sha256,
    fetched: photo.master?.fetched ?? new Date().toISOString().slice(0, 10),
  };
  console.log(`ok     ${photo.file}  ${meta.width} x ${meta.height}  ${(bytes.length / 1048576).toFixed(2)} MB`);
}

if (JSON.stringify(register) !== before) writeFileSync(registerPath, JSON.stringify(register, null, 2) + "\n");
if (failed) {
  console.error(`${failed} photo(s) failed`);
  process.exit(1);
}
