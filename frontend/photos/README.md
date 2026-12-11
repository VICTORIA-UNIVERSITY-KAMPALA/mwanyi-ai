# Photographs: masters, cut-outs and the tools that make them

Nothing in this folder is served. It sits outside `public/` on purpose. The app is unchanged by it.

Start with `docs/PHOTO_HANDOFF_2026-12-09.md` at the repository root. This file is the short reference.

## What is here

| Path | What |
|------|------|
| `register.json` | One row per photograph: source page, author, licence, the exact address it was fetched from, pixel size, a SHA-256 of the master, the by-eye checks, and every file derived from it. |
| `masters/` | The 14 photographs as fetched on 9 December 2026. Never edited. Never shipped. |
| `cutouts/` | Background-removed WebP files with alpha, at working size. Sources for the shipped files, not the shipped files. |
| `proofs/` | Contact sheets, to judge the set by eye without opening each file. |
| `../scripts/photos/` | The tools. |

## The tools

All commands run from `frontend/`.

| Script | Needs | Does |
|--------|-------|------|
| `fetch-masters.mjs` | Node, `sharp` | Checks every master on disk against its SHA-256 in the register, and fetches any that is missing. Fails, and writes nothing, if a file or a source differs from the register. `--force` fetches all again. |
| `cut.py` | Python, `rembg` | Removes the background with the model `isnet-general-use`. Writes a raw PNG. |
| `clean-cutout.cjs` | Node, `sharp` | Turns a raw cut-out into the final file: takes the colour from the master, clears haze, makes the inside solid, drops loose specks, pulls the edge in, feathers, takes the old ground's colour out of the edge, trims, writes WebP. |
| `cut-white.cjs` | Node, `sharp` | Cuts an object off a plain white ground with no model. |
| `proof.cjs` | Node, `sharp` | Sets images side by side on chosen ground colours, to judge an edge. |
| `export.mjs` | Node, `sharp` | Makes the files the site ships, from `exports.json`. Run it as `npm run photos`. `npm run photos:check` changes nothing and fails if anything is out of step; it needs no `sharp`. |

### Setting up background removal

The Python packages (about 140 MB) and the model (170 MB) are **not in the repository**. The model alone is over GitHub's 100 MB limit for one file. Install them once per machine:

```powershell
py -3.13 -m venv "$env:USERPROFILE\.venvs\cutout"
```

```powershell
& "$env:USERPROFILE\.venvs\cutout\Scripts\python.exe" -m pip install -r scripts\photos\requirements.txt
```

The model downloads itself on the first run of `cut.py`, from `https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx`, into `%USERPROFILE%\.rembg\models\isnet-general-use\`.

On the machine where this was first built, both are already installed at those two paths.

### Cutting out one photo

```powershell
& "$env:USERPROFILE\.venvs\cutout\Scripts\python.exe" -I scripts\photos\cut.py photos\masters\hands-cherry.jpg $env:TEMP\hands-raw.png
```

```powershell
node scripts\photos\clean-cutout.cjs $env:TEMP\hands-raw.png photos\cutouts\hands-cherry.webp --rgb=photos\masters\hands-cherry.jpg --ceil=150 --max=1200
```

```powershell
node scripts\photos\proof.cjs $env:TEMP\hands-proof.jpg 620 "#f6ecd9,#241b15" photos\cutouts\hands-cherry.webp
```

Then look at the proof at full size. A fringe shows on one of the two grounds, never both. If the object changes colour between the two grounds, it is see-through: lower `--ceil`.

`clean-cutout.cjs` options:

| Option | Default | Meaning |
|---|---|---|
| `--rgb=<master>` | none | Take the colour from the untouched master. **Always give it** for a `cut.py` result: `rembg` writes colour already multiplied by alpha, so soft pixels come out too dark otherwise. |
| `--floor` | 11 | Alpha at or below this is cleared. 70 to 150 when the model leaves ghosts of a blurred ground. |
| `--ceil` | 255 | Alpha at or above this is made solid. 150 to 200 for almost every model cut-out: the mask is rarely fully solid even deep inside the object. |
| `--islands` | 0 | Drop loose pieces smaller than this percent of the largest. |
| `--erode` | 1 | Pixels to pull the edge in. |
| `--feather` | 0.6 | Edge softening. |
| `--max` | 2000 | Widest output in pixels. |

The script prints `solidPct`, the share of the object that is fully solid. A good cut-out is above 90. The exact options used for each of the seven cut-outs are in `register.json`, under `derived[0].method`.

`sharp` is declared in `package.json` under `devDependencies`, pinned at 0.35.6, the version these files were made with. It is only for these tools: the site build and the Worker never load it.

To fetch a photo at a larger size: set `"master"` to `null` in its register row, change `fetchUrl`, delete the file, run `fetch-masters.mjs`, then make its cut-out again.

### Rules for the tools

- Always name the model. The default model in `rembg` is a 977 MB download under a non-commercial licence. `cut.py` names `isnet-general-use` for you.
- Run Python with `-I` when it reads a downloaded file.
- Cut from the largest master. A cut-out can be made smaller, never larger.
- Do not use `sharp`'s `erode()` or `dilate()`: on `sharp` 0.35.6 they act opposite to their documentation. `.blur(0.5)` does nothing; a feather needs 0.6 or more.
- `sharp` strips location data from a photo when it writes a file. Leave it that way. Do not call `keepMetadata()` or `withMetadata()`.

## Which photos to look for

The full rules are in `frontend/DESIGN.md`, section 4, "Images", under "What the photos show" (approved 11 Dec 2026). In short:

- Steps the app records, not only the farm: the plot, a sack on the scale, a moisture meter, a phone receipt at the scale, stacked jute sacks with stencilled lot codes, kiboko drying on tarps or raised beds, the store, the truck.
- Mostly Robusta. Red cherry on a neat branch is mostly Arabica: only where Arabica is named.
- Skilled work, never hardship. Hands, arms and backs; no faces.
- Best first: our own photos at the pilot cooperative with written consent; Wikimedia Commons from Uganda; Unsplash or Pexels from Uganda. Never AI-made, never without a known source and licence.

## Before a photo ships

1. It has a row in `register.json`, and the derived file is listed in that row.
2. No face, and no part of one, is in the file itself. A CSS crop does not count.
3. It is not mirrored. A flipped hand turns a right hand into a left.
4. It is not flattened into one image with the logo, a drawing or another photo. Layer them in CSS.
5. If its licence is CC BY or CC BY-SA, its credit line is on the credits page, with what was changed.

## Shipping a photograph

The site never reads this folder. A photograph reaches a screen in four steps:

1. Add a row to `exports.json`: a short `id`, the `photo` (a file name in the register), `from` (`master` or `cut-out`), a `crop` in pixels of that source, the `widths` to make, the `alt` text (empty when the photo only decorates), what was `changes`d, and where it is `usedOn`. Add `precache` with one of the widths only for a photo an app screen shows, so it is there with no network.
2. Run `npm run photos`. It checks the source against its SHA-256 in the register, refuses a crop that is enlarged or that touches an area the register says to avoid, writes the WebP files to `public/images/p/` with a hash of their bytes in the name, and writes `src/lib/photos.gen.ts`, `public/sw-photos.js` and the `shipped` rows of the register.
3. Look at every new file at full size. The script cannot see a face, a watermark or a bad edge: a person or a viewing agent must.
4. Use it: `<Photo id="hands" sizes="(min-width: 960px) 30vw, 1px" />` from `src/components/photo.tsx`. The slot's own CSS cuts it (a circle, a slant) or leaves a cut-out alone.

Commit the files in `public/images/p/` together with the generated module, the worker's list and the register. The build never runs the export. A shipped file is never overwritten: change the export and the name changes with it.

Limits live on the register row, under `limits`: `maxWidth` (the hands are capped at 1200 px, because ridge detail can identify a person) and `avoid` (boxes in master pixels that no shipped file may include).

The credits page (`/credits`) is written from the register by the same script. A photograph is on it as soon as one of its files ships.
