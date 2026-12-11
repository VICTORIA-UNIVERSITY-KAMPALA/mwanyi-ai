# Photo handoff, 9 December 2026

For the agent or person who builds the photographs into the Mwanyi Ai website and app.

The research is done, the photographs are fetched, the cut-outs are made and the tools are in the repository. **Nothing is placed in the site yet.** `frontend/public/` and `frontend/src/` are unchanged by this work. Placing the photographs is your job.

Branch: `mark52/photos`, cut from `feat/outbox-order-and-imagery`. Committed locally. Not pushed.

## 1. What the owner asked for

In the owner's words, over one day:

- Full research to find images. They must have no background, or the background must be removed cleanly. Put images all over the app, and reduce some of the drawings.
- Images can also be backgrounds. Reuse the ones already in the site or get new ones.
- High quality is a qualification for any image in the app.
- No faces. Hands are fine.
- Learn how good sites use images, including Framer templates, and use layouts that are not the usual picture in a square card.
- Document everything.

Standing rules that still hold, from `frontend/DESIGN.md` and the owner: people in photos are Black African; a cut-out has no frame; plain `<img>` only (the host has no image optimiser); no shadow, glass, blur or gradient; no em dashes, arrows or emoji in copy; every app screen fits one window; check every change at 375, 768 and 1280 px in a real browser.

## 2. Read in this order

| File | Why | Time |
|------|-----|------|
| This file | What exists, what to do first, what is still open | 10 min |
| `docs/PHOTO_LAYOUT_TECHNIQUES_2026-12-09.md` | Thirteen ways to place a photo that are not a card, each with flat CSS and where it fits in this product. Proposed rules for `DESIGN.md`. | 25 min |
| `docs/PHOTO_RESEARCH_2026-12-09.md` | The full reasoning. Section 5 maps every screen to a photo slot. Section 7 is how good products use photographs, delivery and weight, ethics and credit. | 30 min |
| `frontend/photos/README.md` | The tools, with commands | 5 min |
| `frontend/photos/register.json` | One row per photograph. The facts to build the credits page from. | as needed |
| `docs/PHOTO_REGISTER_2026-12-09.md` | All 120 photographs that passed the checks, if you need more than the 14 | as needed |
| `frontend/DESIGN.md`, Images section | The current rules, some of which this work proposes to replace | 5 min |
| `frontend/AGENTS.md` | Read before writing any Next.js code | 2 min |

Then look at the four contact sheets in `frontend/photos/proofs/`.

## 3. What is in the repository

```
docs/
  PHOTO_HANDOFF_2026-12-09.md             this file
  PHOTO_LAYOUT_TECHNIQUES_2026-12-09.md   the layouts
  PHOTO_RESEARCH_2026-12-09.md            the research
  PHOTO_REGISTER_2026-12-09.md            120 checked photographs
frontend/
  photos/
    README.md
    register.json                         14 rows: source, licence, checks, derived files
    masters/                              14 photographs as fetched (19 MB). Never edit, never ship.
    cutouts/                              7 background-removed WebP files with alpha (1.4 MB)
    proofs/                               contact sheets: cut-outs on cream and on espresso, masters
  scripts/photos/
    fetch-masters.mjs                     re-fetch a missing master and verify it
    cut.py                                background removal (rembg, model isnet-general-use)
    clean-cutout.cjs                      edge clean-up and WebP export
    cut-white.cjs                         cut-out from a white ground, no model
    proof.cjs                             side-by-side proof on chosen grounds
    requirements.txt                      the one Python package
```

Not in the repository, and why:

- The Python packages for background removal (about 140 MB) and the model file (170 MB). The model is over GitHub's 100 MB limit for one file. Two commands install them: see `frontend/photos/README.md`. On the machine where this was built they are already at `%USERPROFILE%\.venvs\cutout` and `%USERPROFILE%\.rembg\models\isnet-general-use\`.
- The other 106 photographs in the register. They were checked but not fetched. The owner approved the 14 by name; fetching any other needs the owner's yes, stating file, source and size.

## 4. The fourteen photographs

Nine are Ugandan, one is Kenyan, and four show no place. Every one was looked at for faces twice: on a contact sheet, then tile by tile at full size by independent checkers. No face was found. One open point is in section 13.

| Master (`frontend/photos/masters/`) | Shows | Pixels | Licence | Cut-out | Best use |
|---|---|---|---|---|---|
| `hands-cherry.jpg` | Ripe cherry in a farmer's cupped hands, Uganda | 3840 x 2560 | CC BY-SA 4.0 | `hands-cherry.webp`, grade A, 1200 px wide | Harvest wheel (uncut, 4:5). Circle on the empty Farmers list. The cut-out is spare: no slot is fixed for it yet. |
| `ripe-ugandan-3.jpg` | A hanging branch, mostly green cherry with a ring of red, Uganda | 3840 x 2560 | CC BY-SA 4.0 | `ripe-ugandan-3.webp`, grade B | The real branch for the first screen and Sign in. Also strong uncut. |
| `ripe-ugandan-4.jpg` | A close cluster, red and green, Uganda | 3840 x 2560 | CC BY-SA 4.0 | none: it does not cut cleanly | Window photo: circle on the PIN lock, strip on Field home, Office home slant |
| `harvesting-1.jpg` | Hands stripping cherry from a branch; a checked shirt, no face, Uganda | 1920 x 1280 | CC BY-SA 4.0 | none | Window photo: harvest wheel, the circle in the foot |
| `basket-dry-coffee.jpg` | Dry coffee in a woven basket, from straight above, Uganda | 1920 x 1467 | CC BY-SA 4.0 | none; it is already a natural circle | Circle: PIN lock, empty states |
| `seedling-02.jpg` | One seedling with its root plug, Uganda | 3840 x 5100 | CC BY 4.0 | `seedling-02.webp`, grade B | Plants |
| `coffee-banana-garden.jpg` | Coffee under banana plants, Uganda | 1920 x 1080 | CC BY-SA 4.0 | none | Ground or strips; Prices panel |
| `sipi-landscape.jpg` | The valley near Sipi Falls, Kapchorwa, at dawn | 1920 x 1080 | CC BY-SA 4.0 | none | Ground on the public page. Calm sky across the top third. |
| `drying-beds-uganda.jpg` | Raised drying beds of cherry running to the hills, Uganda | 2048 x 1536 | CC BY 2.0 | none | Strip on Four hands; harvest wheel; ground |
| `leaf-rust.jpg` | Coffee leaves with rust, Kenya | 1920 x 1167 | CC BY-SA 4.0 | none | Plants, "What the AI looks for". Never captioned as Uganda. |
| `two-cherries.png` | Two ripe cherries on white, studio | 1920 x 1502 | CC BY-SA 4.0 | `two-cherries.webp`, grade A | Small specimen: page not found, a corner |
| `jute-sack.png` | One plain jute sack | 1218 x 1280 | Pixabay licence | `jute-sack.webp`, grade A | Specimen: record flip at the Lot step, empty Lots |
| `cherry-twig-heap.jpg` | A heap of cherry on a twig | 1280 x 852 | Pixabay licence | `cherry-twig-heap.webp`, grade B | Specimen beside the dock on wide windows |
| `cherry-twig.jpg` | Ripening cherry on a bare twig | 2560 x 1707 | Pexels licence | `cherry-twig.webp`, grade B | Second choice for the branch; a twig entering from the right edge of a window |

Grades: **A** is ready, clean and solid on cream and on espresso at its stored size. **B** is usable with a limit, written in that photo's row in `register.json` and here. The proof sheets show each cut-out only 420 px tall; judge an edge at full size with `proof.cjs` before giving a cut-out a large slot.

- `ripe-ugandan-3.webp`: pale fragments of two blurred cherries stay at the lower right end of the stem, from about 82% of the height down. Let a window or section edge crop that corner. The top of the branch is cut straight by the photo's own frame, so hang it from a top edge. The red band is sharp and the upper green cluster slightly soft: never draw it above its stored size. An ant sits on one lower red cherry; it is honest field detail, and the owner may prefer a crop above it.
- `cherry-twig-heap.webp`: the heap is solid and clean. One green cherry at the top right carries a small pale patch of the old ground, and the loose cherries at the right were slightly out of focus. Keep it under about 400 px drawn.
- `cherry-twig.webp`: the cherries and the right two thirds of the twig are clean. The left 16% of the twig was out of focus and is a pale, half-clear tube. Hide it behind a window edge, or let the twig enter from the right edge only.
- `seedling-02.webp`: capped at 850 px wide, because the phone photo is soft at full size. A thin pale rim on the leaf edges on cream, and one leaf tip burnt white by the sun in the photo itself.
- `hands-cherry.webp` (grade A) has one straight edge at the top, where the photo's frame cut the wrists. Put that edge against a window or section edge. It is capped at 1200 px wide on purpose: at full size the ridges of the palms and thumb are in sharp focus, and ridge detail can identify a person. Ship no file of these hands wider than 1200 px.
- `ripe-ugandan-3` and `ripe-ugandan-4` are the same branch, framed wider and closer. Do not use both on one screen.

Two honest gaps in the set:

1. **No fully clean cut-out of a Ugandan branch.** The two Ugandan branch photos have soft, blurred grounds and the model leaves traces. `ripe-ugandan-3.webp` is close. `cherry-twig.webp` is clean but was not taken in Uganda. Nothing in its frame shows a place, so it may be used, never captioned as Ugandan.
2. **No photograph of sacks in a store and none of a weighing scale** that passed the checks at this quality. The harvest wheel's "sacks in a store" slot stays empty until one is found or taken.

## 5. Removing a background: what was learned

Two methods, both tested on these files.

**White ground: no model.** `cut-white.cjs` floods the white from the border, clears enclosed pockets, and takes the white back out of the edge colour. Under a second. Used for `two-cherries`. It needs an even white ground; a shadow or a grey gradient breaks it.

**Real ground: a model.** `cut.py` runs `rembg` with the model `isnet-general-use`, then `clean-cutout.cjs` cleans the edge. About 5 to 15 seconds a photo on a laptop with no graphics card.

What decides the result is the photo, not the tool:

| Ground in the photo | Result | Example |
|---|---|---|
| Plain white or already transparent | Clean | Two cherries, the sack |
| Smooth blur far behind a sharp subject | Clean | Hands, the Pexels twig |
| Soft blur with other cherries or leaves close behind | Ghosts of the blurred things survive | The two Ugandan branches |
| Subject and ground close in colour | Edge needs a high floor | The seedling's root plug on soil |

The knobs, in the order to try them:

1. Plain run: `cut.py master out.png`, then `clean-cutout.cjs out.png final.webp --rgb=master`. **Always pass `--rgb`** with the master: `rembg` writes colour already multiplied by alpha, so soft pixels come out too dark if the colour is read from its PNG.
2. The object looks see-through, or its colour shifts between cream and espresso: lower `--ceil` to between 150 and 200. The model's mask is rarely fully solid even deep inside the object. The script prints `solidPct`; a good cut-out is above 90.
3. Ghosts or haze left: raise `--floor` to 70, then 110, then 150. Too high and soft parts of the subject vanish.
4. Loose specks left: set `--islands` to between 0.4 and 4.
5. Still ghosts: `cut.py master out.png --matting`. Slower: 40 seconds at 1920 px, about 4 minutes at 3840 px. It gave the best result on `ripe-ugandan-3`.
6. Still not clean: do not ship it as a cut-out. Use the photo uncut, through a circle, a strip or a slant. That is what happened to `ripe-ugandan-4`.

Always proof on cream `#f6ecd9` and on espresso `#241b15` with `proof.cjs`, at full size, not only as a thumbnail. A fringe shows on one, never both. The exact settings used for each of the seven files are in `register.json`, under `derived[0].method`.

Tried and dropped: taking the object's extent from the matting pass and its opacity from the plain pass. It bit notches into solid cherries.

Not tried, and worth it on a machine with 16 GB of memory: the BiRefNet models in `rembg`, which are better on leaves and thin stems. They need more memory than the 7.7 GB this machine has.

The model's own licence is not stated on its page. Its code is Apache-2.0, and nothing found claims rights over output images. This is recorded as not confirmed.

## 6. Order of work

Do these in order. Steps 1 to 3 come before any photo is placed.

1. **Settle the open decisions with the owner** (section 10). At least: where backgrounds may go, and the changes to `DESIGN.md`.
2. **Fix delivery first.** Three faults exist today:
   - In `frontend/public/sw.js` the cache-first rule covers `/_next/static/`, png, svg, ico and fonts. A `.webp` falls to the last branch: fetched from the network every time, stored in the versioned shell cache, and served from there only when offline. So a photo is re-fetched on every view, lost on each `VERSION` change, and missing offline until it has been seen once. Add `webp` and `avif` to a cache-first rule that writes to its own cache. The `activate` handler deletes every cache whose name starts with `mwanyi-` except the two it knows, so it must be told to keep the photo cache. Precache only the photos that app screens use.
   - There is no `frontend/public/_headers` file, so every static file is served `max-age=0, must-revalidate`. Add one, with a long immutable lifetime for files whose names carry a content hash.
   - `.panel-photo` in `src/app/globals.css` switches to its slant at 640 px, but the wide layout starts at 960 px.
3. **Write one export script** (`sharp`, in `frontend/scripts/photos/`): from a master or a cut-out to the shipped files. Crop, resize to the sizes a slot needs, write WebP (and AVIF where it is smaller), hashed names, and a manifest with each file's real width and height. Nobody types dimensions by hand: `src/app/market-board/page.tsx` declares 736 x 1307 for a file that is 960 x 1705. Add each shipped file to `derived` in `register.json`.
4. **Amend `DESIGN.md`** with the rules the owner accepts from `PHOTO_LAYOUT_TECHNIQUES`.
5. **Replace the five Pinterest files** in `frontend/public/images/` (`beans-burst`, `beans-falling`, `cherry-branch`, `cherry-picking`, `farm-hillside`). Their rights were never confirmed. Every reference to them is listed in section 13. Re-read every harvest-wheel caption (`src/components/landing/wheel.tsx`, lines 18 to 22) against what its photo's source states, and change any that claims a place or a fact the source does not.
6. **Place the photographs**, public page first, then Sign in, then the app. Use the slot map in section 7.
7. **Reduce the drawings** as section 8 says.
8. **Build the credits page** from `register.json` and link it from the foot. Eleven of the fourteen photographs require it. Add `alt` and `usedOn` to each row as photos are placed; the register does not have them yet.
9. **Check** at 375, 768 and 1280 px in a real browser, with the photo missing as well as present. Run `npx tsc --noEmit`, `npx eslint src` and `npm test` in `frontend/`.

Sizes to export, as a starting point to measure, not a rule: a cut-out at about 2 times its drawn size on the public page. In the app the signed-in frame is scaled with the CSS `zoom` property (`src/app/globals.css`, `zoom: var(--fit, 1)`): the range is 0.85 to 1.5 under 960 px and 0.75 to 1.3 on wide windows (`src/components/app-shell.tsx`, line 139), so the factor is up to 1.5 times the device pixel ratio on phones and tablets and 1.3 times on wide windows; a ground no wider than about 828 px for phones and 1920 px for laptops. Starting byte targets from the research: about 45 KB for a cut-out, 10 KB for a small circle, 70 KB for a phone ground, 100 KB of photo per phone app screen. Encode two real files and look at them on a phone before fixing these.

## 7. Where each photograph goes

"Wide" means 960 px and up. The pattern numbers refer to `PHOTO_LAYOUT_TECHNIQUES`.

**Public page**

| Scene | Slot | Pattern | Photograph |
|---|---|---|---|
| First screen | The real branch from the top right, in place of the drawn branch | 5, or 2 with 6 | `ripe-ugandan-3.webp`, or `cherry-twig.webp` |
| First screen, option | The valley held to the lower part, headline on cream above | 2, way (a) | `sipi-landscape.jpg`. Needs the owner's yes. |
| Record flip, Lot step | The sack in front of the giant word, in place of the drawn sack | 4 | `jute-sack.webp` |
| Four hands | One strip under the list on tall phones | 7 | `drying-beds-uganda.jpg` |
| Harvest wheel | More photos on the rim, each 4:5 | 11 | `hands-cherry.jpg`, `harvesting-1.jpg`, `drying-beds-uganda.jpg` |
| The rules | Leaves faintly under the green band | 3 | `ripe-ugandan-4.jpg`, cropped to leaves and cherry only. Not the garden photo: it shows a building. |
| Questions | A specimen in place of the roasted beans (`beans-falling`) and the white-ground branch (`cherry-branch`); check their positions in `sections.tsx` lines 285 and 290 | 5 | `cherry-twig-heap.webp` |
| Foot | A circle, on phones too | 8 | `harvesting-1.jpg` |

**Sign in and the app**

| Screen | Slot | Pattern | Photograph |
|---|---|---|---|
| Sign in | An edge panel on wide windows, a band on top on phones capped at 38% of the window height | 1 | `ripe-ugandan-3.jpg` uncut, or the cut-out as the public page |
| PIN lock | A 112 px circle above the label | 8 | `basket-dry-coffee.jpg` or `ripe-ugandan-4.jpg` |
| Field home | One strip from the top edge, wide only. The drawn branch stays: the links hang from it. | 7 | `ripe-ugandan-4.jpg` |
| Farmers | A circle in the centre, only while the list is empty | 8 | `hands-cherry.jpg` |
| Farmers, Office home, Lots | A specimen beside the dock, wide only, rising from the bottom edge | 5 | `cherry-twig-heap.webp`, `jute-sack.webp` |
| Lots | One sack, only while there are no lots | 5 | `jute-sack.webp` |
| Plants, camera frame | An example in place of the drawn branch, inside the camera corners, which act as its cut. The word "Example" sits beside the photo on cream, never on it. Needs the owner's yes: it puts a square photo in the app. | none yet | `ripe-ugandan-4.jpg`, square crop |
| Plants, "What the AI looks for" | A circle in place of the drawn cluster | 8 | `leaf-rust.jpg` |
| Plants | A specimen | 5 | `seedling-02.webp` |
| Office home | A slant on wide windows, a circle on phones, only when nothing is listed | 1 | `ripe-ugandan-4.jpg` |
| Prices | The slant that is already built | 1 | `coffee-banana-garden.jpg`, in place of the Pinterest hillside |
| Page not found, screen stopped | A small specimen cut by the bottom corner, precached, or no photo | 5 | `two-cherries.webp` |

This table is the single source for which photo goes where. Where the research document or a `plannedUse` value in the register differs, this table wins.

**No photograph, on purpose:** Buy, Register a farmer, the Lots forms, Admin, the shared evidence pack, the splash. A stock photo beside real plot evidence could be taken for a picture of that lot's plots.

The four Unsplash photographs already on the harvest wheel (`coffee-tree`, `cherry-hanging`, `cherry-cluster`, `drying-beds`) have clear rights and stay.

## 8. Drawings: which go, which stay

In `frontend/src/components/illustrations.tsx`:

- **Go:** `CoffeeBranch` on the public first screen (`src/components/landing/sections.tsx`), on Sign in (`src/app/login/page.tsx`) and in the Plants frame (`src/app/(app)/planting/page.tsx`); `CherryCluster`; `Sack` (`src/components/landing/story.tsx`). `DryingBed` and `Hills` are unused and can be deleted.
- **Stay:** `CoffeeBranch` on Field home, the twig with its cherry and leaf on every hanging panel (the cherry carries the state colour), the plot outline, tick marks, camera corners, the splash plant and the logo. These carry data or state, which a photograph cannot.

The direction in one line: photographs show the real things; line drawings stop depicting things and become the structure around them.

## 9. Rules that are not negotiable

Order of authority: the owner's words and this section first; then `frontend/DESIGN.md` as it stands today; then the proposals in `PHOTO_LAYOUT_TECHNIQUES`, each only once the owner accepts it. Where the research document and the layout document differ, the layout document wins.

1. No face, and no part of one, in any shipped file. The face must be absent from the file itself. A CSS crop hides it at one window shape and shows it at another.
2. In the app, no text sits on a photograph. Figures and labels stay espresso on cream.
3. Anything that carries text beside or over a photo sets its own solid background colour, so it reads with the photo missing.
4. No shadow, blur, glass, gradient, frame, ring or CSS filter on or under a photograph.
5. Plain `<img>` with `width`, `height`, `srcset` and `sizes`. For this round ship WebP in a plain `<img>`; AVIF inside `<picture>` waits until its decode speed is checked on a low-cost phone. Never a CSS `background-image` for a photograph, and never `next/image` optimisation (the host has no image binding). The strips on the public page (`.lp-slices`, `src/app/landing.css` line 591) are built today as a CSS background of the Pinterest hillside: rebuild them with `<img>` elements when that file is replaced.
6. The security header allows images from this site only (`img-src 'self' blob: data:`). Every photo is a local file.
7. Skin is never tinted. A photo of hands is never mirrored.
8. A photo from another country is never captioned as Uganda. `leaf-rust.jpg` is Kenya. The Pixabay and Pexels photos show no place.
9. A CC BY-SA photo is never flattened into one image with the logo, a drawing or another photo. Ship it as its own file and layer in CSS. A cut-out of it is credited "background removed, cropped" and offered under the same licence.
10. No AI-generated image and no generative fill to widen a photo.
11. Every shipped photo has a row in `register.json`.

## 10. Decisions still open with the owner

The owner has approved: the fourteen downloads, the background-removal tool, and committing this work. These are not yet answered:

1. Where backgrounds may go. Proposed: the public page, Sign in and office screens; never Buy, Field home, or behind figures.
2. The changes to `DESIGN.md`: "one photo per screen at most", "Field home has no photo" and "a cut-out only on a home screen" are replaced by the three roles and a budget of one lead photograph and at most two small specimens per window.
3. A ground photo behind the first screen changes a scene the owner approved.
4. Replace the five Pinterest files, or keep them until their rights are confirmed.
5. A credits page. The licences require it for eleven photographs; the owner has not yet said yes in words.
6. Whether to write to the Ugandan photographers (Jameswasswa, Denis Kasozi, Geossegawa, Kateregga1) to tell them how their work is used. Optional.

More open points, with the editor's rulings, are at the end of `PHOTO_LAYOUT_TECHNIQUES`.

## 11. Credit lines, ready to use

For the credits page. Text only: title, author, source link, licence with its version, what was changed. The source and licence links are in `register.json`.

- "Coffee beans in a farmer's hands" by Jameswasswa, CC BY-SA 4.0, via Wikimedia Commons
- "Ripe Ugandan coffee 3" and "Ripe Ugandan coffee 4" and "Harvesting Ugandan coffee 1" by Denis Kasozi, CC BY-SA 4.0, via Wikimedia Commons
- "Well dry coffee beans in a locally woven basket" by Jameswasswa, CC BY-SA 4.0, via Wikimedia Commons
- "Coffee seedlings ready for planting 02" by Geossegawa, CC BY 4.0, via Wikimedia Commons
- "Coffee and banana plantation in Uganda" and "Landscape near Sipi Falls in Kapchorwa" by Kateregga1, CC BY-SA 4.0, via Wikimedia Commons
- "Ugandan coffee cherry" by Bex Walton, CC BY 2.0, via Flickr
- "Coffee leaves with rust at Fairview Estate, Kiambu, KE" by Daniel Case, CC BY-SA 4.0, via Wikimedia Commons
- "Coffee cherries on white background" by Filo gèn', CC BY-SA 4.0, via Wikimedia Commons, (c) 2020 Studio lab 1 (the notice the file itself carries)
- No credit required, given as a courtesy: Deepak315Singh and tristantan on Pixabay; Michael Burrows on Pexels

After each, state the change made to the shipped file: "cropped", or "background removed, cropped".

## 12. What was not done or not verified

- No photograph is placed in the site. No code in `src/` or `public/` was changed.
- The cut-outs are at working size, in WebP. No shipped sizes, no AVIF, no hashed names, no manifest.
- Nothing was tested on a real low-cost Android phone, in sunlight, or on a slow connection. Every byte budget is a starting guess.
- Whether low-cost phones decode AVIF fast enough is not confirmed.
- The by-eye checks were made by software agents, twice. Have a person look before launch, and have someone at a cooperative confirm the coffee looks right for Uganda.
- Species is not confirmed for any photo. Uganda grows mostly robusta. The Pixabay and Pexels cherries may be arabica.
- The Flickr drying-beds master is the 2048 px size. Flickr serves its original (5184 x 3888) only at 1024 px to anonymous clients.
- The Pixabay masters are the 1280 px previews. Full size needs a Pixabay account, which was not used.
- Seven of the thirty-eight Framer templates were read from page source only and never seen on screen.
- The branch is not pushed. The dev server and the worktree are as they were.

## 13. Found by the independent check

Seven checkers went over this work before it was committed: three viewed every master tile by tile at full size, one judged the cut-out edges, one checked each licence against its source page, one ran the tools as documented, and one read these documents as the builder would. Their two blockers on the cut-outs (colour stored multiplied by alpha, and see-through interiors) are fixed, and the cut-outs were made again. What is left for the builder:

**One open point on a photo.** In `coffee-banana-garden.jpg`, a shape about 9 x 18 px at x 106 to 115, y 515 to 533 could not be told apart: most likely a banana flower bell, possibly a distant person. Keep every shipped crop clear of x under 170 between y 500 and 545, or have a person look at the 4032 x 2268 original on the source page.

**Every reference to the five Pinterest files.**

| File | Referenced in |
|---|---|
| `farm-hillside.webp` | `src/app/landing.css` line 591 (the four strips, as a CSS background); `src/app/market-board/page.tsx` line 194 (declares 736 x 1307; the file is 960 x 1705); `src/components/landing/wheel.tsx` line 18 |
| `beans-burst.webp` | `src/components/landing/sections.tsx` line 97 |
| `beans-falling.webp` | `src/components/landing/sections.tsx` line 285 |
| `cherry-branch.webp` | `src/components/landing/sections.tsx` line 290 |
| `cherry-picking.webp` | `src/components/landing/sections.tsx` line 326 |

**Photographs the patterns ask for that are not in the set.** No leaf cut-out for the corner frame. No dark leaves and cherry for the foot ground. No sacks in a store, no row of sacks, no weighing scale. Only two photographs of hands, so "one strip per hand" on Four hands cannot be built. Leave those slots unbuilt in this round, or ask the owner for a photo from `PHOTO_REGISTER` by its number.

**Masters that are smaller than their originals.** Fetched at 1920 px with a 4032 px original: `sipi-landscape`, `coffee-banana-garden`. At 1920 px with a 2602 px original: `two-cherries`. `harvesting-1` is 1920 px and its hands are only about 420 px wide. The two Pixabay files are 1280 px previews. For a full-width ground on a 2x screen, fetch the larger size first: the header of `fetch-masters.mjs` says how. A larger size of an already approved photo is the same photo from the same page; say so to the owner when it is done.

**`sharp` is not declared.** The tools and the export script rest on `sharp` 0.35.6, which is present only because `next` lists it as an optional dependency. Add it to `devDependencies` at that version. The lock file already resolves it, so nothing new is downloaded, but it changes `package.json`: tell the owner.

**The four Unsplash photographs already on the wheel have no row in `register.json`.** Add one row each when the register becomes the source of the credits page. Their source pages are in `PHOTO_REGISTER` and in `DESIGN.md`.

**The Pixabay and Pexels masters must not be redistributed unchanged.** They are in this repository only because it is private. Remove them before the repository is ever made public. Never serve a master.

**Safe to build now, before any owner answer:** the delivery fixes; the sack at the Lot step of the record flip; the Prices photo swap; the foot circle swap; the harvest-wheel swaps; the Plants circle with the leaf rust. Everything else in section 7 changes a rule in `DESIGN.md` or an approved scene, and waits for the owner.

**Two things for the owner to see.** `harvesting-1` shows under-ripe, orange-yellow cherry being stripped, which may not be the picking message a traceability product wants. An ant sits on a cherry in both Ugandan branch photos.

## 14. What was built on 10 December 2026

The pages changed on 10 December (the owner's other agent redid Story, Four hands, the harvest ring, the Rules and the Assistant), so parts of sections 6, 7 and 13 no longer describe the site. What stands now is in `frontend/DESIGN.md`, "Images", and in `frontend/photos/README.md`, "Shipping a photograph". In short:

- The export script, the generated module, the `Photo` component, the service worker's photo cache, `public/_headers` and the credits page are built. `sharp` is declared.
- All six Pinterest pictures are replaced and their files removed.
- Shipped: the heap of cherry (first screen), the garden (harvest ring), the seedling and the Ugandan branch (Questions), the cupped hands (foot, and Farmers while empty), the Sipi hills (Prices), the cluster (Office home when nothing waits), the basket (PIN lock).
- Not used yet: `harvesting-1`, `drying-beds-uganda`, `leaf-rust`, `two-cherries`, `jute-sack`, `cherry-twig`. Each waits for a slot the owner approves. Story and Four hands carry no photograph by the owner's decision of 10 December.
