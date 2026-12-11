# Photo research, 9 December 2026

Written by Mark 52 for the owner. It records the research behind putting more photographs in Mwanyi Ai: where photos can go, which photos qualify, how a photo's background is removed cleanly, and how good products use photographs. The full list of every photo that was checked is in `docs/PHOTO_REGISTER_2026-12-09.md`.

## 1. What the owner asked for

1. More photographs across the app and the public page, and fewer line drawings.
2. Photos may be cut-outs (the object alone, its background removed) or backgrounds.
3. Reuse the photos the site already has in more places, and add new ones.
4. High quality is a condition for any photo to enter the app.
5. People in photos show no faces. Hands are fine.
6. Search every library that carries high-quality free photos, not one or two.
7. Write the research down (this file).

## 2. The bar a photo must pass

| Test | Rule |
|------|------|
| Quality | Sharp on the subject, clean natural light, no heavy noise or compression. Long side at least 2400 px for a background and 1600 px for an object to cut out. |
| Subject | Real coffee farming: cherry on the branch, gardens and hillsides, picking, sorting, drying, sacks, green beans, seedlings, leaves. No cafe scenes, cups or roasted-bean glamour shots. |
| Place | Uganda first, then East Africa. Another origin only when nothing in the frame shows the place. |
| People | Black African, no faces. Hands, arms, backs, or a hat seen from above. |
| Honesty | A real photograph. No AI image, no render, no watermark, no text laid over it. |
| Rights | Free for commercial use on a website: the Unsplash, Pexels or Pixabay licence, CC0, public domain, CC BY or CC BY-SA. Paid tiers (Unsplash+ and the like) are out. Pinterest and "free PNG" sites are out, because their rights cannot be shown. |

Every candidate was found by one researcher and then re-opened by a second, whose job was to prove it wrong: read the licence on the page, look for a face, check the size, check it is a photograph.

## 3. What the site has today

Nine files in `frontend/public/images/`.

| File | Size | What it is | Used | Rights |
|------|------|------------|------|--------|
| `beans-burst.webp` | 670 x 731, cut-out | Roasted beans and grounds | Public page, first screen | Pinterest, not confirmed |
| `beans-falling.webp` | 481 x 978, cut-out | Roasted beans falling | Public page, questions | Pinterest, not confirmed |
| `cherry-branch.webp` | 436 x 883, on white | Branch with cherries and flowers; looks illustrated | Public page, questions | Pinterest, not confirmed |
| `cherry-picking.webp` | 418 x 418 | Picker from above, hat hides the face | Public page, foot | Pinterest, not confirmed |
| `farm-hillside.webp` | 960 x 1705 | Coffee on a hillside | Strips, wheel, Prices panel | Pinterest, not confirmed |
| `coffee-tree.webp` | 1100 x 733 | Coffee trees, Ibanda | Wheel | Unsplash licence |
| `cherry-hanging.webp` | 1100 x 1650 | Green cherry on the branch | Wheel | Unsplash licence |
| `cherry-cluster.webp` | 1100 x 698 | A green cluster | Wheel | Unsplash licence |
| `drying-beds.webp` | 1100 x 663 | Cherry on drying beds | Wheel | Unsplash licence |

Three things follow.

- Five of the nine have rights that were never confirmed. Using them in more places raises that risk. The research below found confirmed replacements for all five.
- Three of them break today's own rules: the two bean cut-outs are roasted beans, and the branch looks drawn or generated. `DESIGN.md` says "no floating beans".
- The files are small. The largest is 1100 px on its long side, which is soft on a phone's 2x screen once the signed-in frame is zoomed. New files are exported from the full originals.

Drawings in use today: `CoffeeBranch` (public first screen, Sign in, Field home, Plants), `CherryCluster` (Plants), `Sack` (public record flip). `DryingBed` and `Hills` are exported and used nowhere.

## 4. Removing a background cleanly

Two methods, both run on this machine. The first needs nothing new.

### 4.1 Photos shot on plain white: no model needed

Script: `frontend/scripts/photos/cut-white.cjs`. It uses `sharp`, which the project already has.

1. Flood from every border pixel through near-white pixels. That region is the ground.
2. Clear pockets: large patches of flat pure white shut in by the object, such as the gap between two leaves. A white petal survives because it is shaded, not flat.
3. In a band three pixels wide beside the ground, turn whiteness into transparency and take the white back out of the colour: `F = (C - (1 - a) * 255) / a`. This removes the pale rim that shows on a dark ground.
4. Trim to the object and export WebP with alpha.

Tested on `cherry-branch.webp`: clean on cream and on espresso, flowers kept white, six pockets cleared, under one second.

Limits: the ground must be even white. A shadow or a grey gradient breaks it.

### 4.2 Photos with a real background: a model

Recommended after reading the current package pages: **rembg 2.0.90** (MIT) with the model **isnet-general-use**, on the processor, followed by a clean-up pass in `sharp`.

| Choice | Why |
|--------|-----|
| isnet-general-use, 170 MB | Best edge score of the models that fit this machine's memory (7.7 GB). About 1 to 3 seconds a photo. |
| Not BiRefNet | Best edges on leaves and thin stems, but reported to need 6.7 GB of memory and more. It will not run here. Worth using on a 16 GB machine. |
| Never the rembg default | Since version 2.0.80 the default model is `bria-rmbg`: 977 MB and licensed CC BY-NC, so not for commercial use. The model name must be given on every call. |
| Not `@imgly/background-removal-node` | AGPL licence, last published February 2024, pins old versions of `sharp`. |

Clean-up order after the model: remove faint haze, fill pinholes, pull the edge in one pixel, feather by 0.6, replace the colour of half-transparent pixels with colour from their opaque neighbours, trim, export WebP at quality 82 with alpha quality 90.

Three facts measured here and worth keeping:

- In `sharp` 0.35.6 on this machine, `erode()` and `dilate()` act opposite to their documentation. Use a hand-written 3 x 3 minimum filter.
- `.blur(0.5)` does nothing. A feather needs 0.6 or more.
- Cut from the largest original. A cut-out made from a 1100 px file ends up 400 to 500 px across.

The owner approved both downloads on 9 December 2026: `rembg[cpu]` and its Python packages from pypi.org (about 140 MB), and `isnet-general-use.onnx` from the rembg releases on github.com (170 MB). They are installed on the build machine and are not in the repository; `frontend/photos/README.md` gives the two commands. Not confirmed: the licence of the model's weights is not stated on its page; the code is Apache-2.0 and nothing found claims rights over output images.

### 4.3 What happened on the real photographs

Seven cut-outs were made on 9 December 2026 and are in `frontend/photos/cutouts/`. Three are clean (cupped hands, two cherries, the sack). Four are usable with a stated limit (the Ugandan branch, the Pexels twig, the heap of cherry, the seedling). One photo, `ripe-ugandan-4`, would not cut cleanly by any of three methods and is kept uncut.

An independent check of the first attempt found two faults, both now fixed in the tools. `rembg` writes colour already multiplied by alpha, so soft pixels came out too dark: the clean-up script now takes colour from the untouched master. And the model's mask is rarely fully solid even deep inside an object, which left the hands see-through: the script now has a ceiling above which alpha is made solid.

The lesson: the photo decides the result. A sharp subject far in front of a smooth blur cuts clean. A subject with other blurred cherries or leaves close behind it keeps ghosts of them. Raising the haze floor in the clean-up script removes ghosts until it starts to turn soft parts of the subject milky; alpha matting gave the best result on the Ugandan branch. The steps, the settings used for each file and the grades are in `docs/PHOTO_HANDOFF_2026-12-09.md`, section 5, and in `frontend/photos/register.json`.

### 4.4 When not to cut out at all

`mix-blend-mode: multiply` on a white-ground photo beats a cut-out when the photo sits only on flat cream and the subject has gaps or fibres a mask would chew. Its costs: whites turn cream, it darkens what it overlaps, and a parent with `opacity`, `transform` or `filter` stops the blend. A cut-out is the right choice when the object crosses a dark band, overlaps other things, moves, or has white parts that must stay white.

## 5. Where photos can go

Every screen was read against its CSS. The table gives the slots that hold up. "Wide" means 960 px and up.

### Public page

| Screen | Slot | Kind | Photo |
|--------|------|------|-------|
| First screen | In place of the drawn branch, top right | Cut-out | A real fruiting branch, ripe cherry, entering from the right |
| Record flip, Lot | In place of the drawn sack | Cut-out | One full jute sack |
| Four hands | One strip under the list on tall phones | Strip | Drying beds |
| Harvest wheel | Two more photos on the rim | 4:5 crop | Cherry in cupped hands; sacks in a store |
| The rules | Under the green band, flat tint over it | Background | Coffee leaves as texture |
| Questions | Bottom right on tall phones | Cut-out | Replaces the roasted beans |
| Foot | Under the whole espresso foot, flat tint | Background | Dark leaves and cherry |
| Foot, phones | The picker circle, now on phones too | Circle | Picker from above |

### Sign in and the app

| Screen | Slot | Kind | Photo |
|--------|------|------|-------|
| Sign in | In place of the drawn branch | Cut-out | The same real branch as the public page |
| PIN lock | Above the label | Circle, 112 px | Cherry, close |
| Field home | A strip hanging from the top edge, wide only | Strip | Cherry on the branch. The drawn branch stays: the screen's links hang from its knots. |
| Farmers | Centre, only while the list is empty | Circle | Hands or picker |
| Farmers, Office home, Lots | Beside the dock, wide only, in room that is empty today | Cut-out | A heap of cherry; a row of sacks |
| Plants, camera frame | In place of the drawn branch, tagged "Example" | Square | One part, close and in focus |
| Plants, "What the AI looks for" | In place of the drawn cluster | Circle | A leaf with rust |
| Office home | Centre, only when nothing is listed | Slant, circle on phones | Cherry on the branch |
| Lots | Centre, only while there are no lots | Cut-out | One sack |
| Prices | Already built | Slant | Hillside |
| Page not found, screen stopped | Beside the text | Cut-out | To be chosen from the new set |

### No photo, on purpose

Buy, Register a farmer, the Lots forms, Admin, the shared evidence pack, the splash. A clerk uses Buy all day and the farmer must read one thing on the receipt. A stock photo beside real plot evidence could be taken for a picture of that lot's plots.

### Drawings

- Go: `CoffeeBranch` on the public first screen, Sign in and the Plants frame; `CherryCluster`; `Sack`. `DryingBed` and `Hills` can be deleted.
- Stay: `CoffeeBranch` on Field home, the twig with its cherry and leaf on every hanging panel (the cherry carries the state colour), the plot outline, tick marks, camera corners, the splash plant and the logo. These carry data or state, which a photo cannot.

### Risks found while mapping

1. **Offline.** `public/sw.js` does not cache `.webp` files and precaches no image. A photo never seen before is missing at a buying post with no signal. The fix is to add WebP to the cache rule, precache the app's photos and raise the cache version.
2. **Zoom.** The signed-in frame is zoomed between 0.75 and 1.3 and phones are 2x, so app photos are exported at about 2.6 times their drawn size.
3. **An existing fault.** `.panel-photo` switches to its slant at 640 px but the wide layout starts at 960 px. Between the two the slant can reach the centred text.
4. **`DESIGN.md` must change first.** "One photo per screen", "Field home has no photo" and "a cut-out only on a home screen" all conflict with what the owner now asks.

## 6. Photos found

Two searches were run and both were checked by a second researcher.

| Search | How | Kept | Dropped |
|--------|-----|------|---------|
| By subject | Six researchers: cherries, objects to cut out, hands, landscapes, processing, and one on Wikimedia Commons and Flickr alone | 66 | 5 |
| Library by library | Pexels, Pixabay, Unsplash, the African libraries Iwaria and Nappy, eighteen smaller libraries, and public-domain and institutional collections | 54 | 17 |
| Total | | 120 | 22 |

All 120 were then looked at by eye on one contact sheet. No face shows in any. Each is listed with its page, author, licence, size and best use in `docs/PHOTO_REGISTER_2026-12-09.md`.

### What the searches showed

- **The strongest source is Wikimedia Commons** (46 of the 120). Ugandan photographers entered the Wiki Loves Africa contest with coffee work at 6000 to 8256 px: Denis Kasozi (ripe Ugandan coffee, harvesting, drying, the coffee flower), Jameswasswa (cherry in a farmer's hands, dry coffee in a woven basket, the Elgon foothills), Geossegawa (seedlings), Kateregga1 (a coffee and banana garden, Sipi). This is real Ugandan coffee, photographed by Ugandans, at far higher quality than anything on the site now. The licences are CC BY 4.0 or CC BY-SA 4.0, so each needs a credit line.
- **Hands without faces exist.** Cherry in a farmer's cupped hands (Uganda), hands stripping a branch (Uganda), a hand holding cherries (Kenya), three Pexels photos of a picker whose face is out of frame.
- **True cut-out sources are few.** In most farm photos the subject is woven into leaves. The clean ones: two cherries on white, cherries on a twig against a smooth blur, a heap of cherry on a pale ground, a whole jute sack that already has a transparent ground, a seedling with its root plug.
- **The big free libraries are weak on Uganda.** Unsplash, Pexels and Pixabay returned almost nothing for Mount Elgon, Mbale or Rwenzori, and most of their coffee-farm photos are from Asia or Latin America. Iwaria and Nappy, the African and Black-focused libraries, have no coffee farming at all.
- **Place matters more than expected.** Uganda grows mostly robusta, which looks different from the washed arabica of most stock photos, and a buying agent will see the difference. A photo from another country may be used only where nothing in the frame shows the place, and it is never captioned as Uganda.

### Picked for the first build

Fourteen photos, nine of them Ugandan. Sizes are what the host reports for the size that would be fetched, not the full original.

| File | Photo | Author | Source and licence | Size | Use |
|------|-------|--------|--------------------|------|-----|
| `hands-cherry.jpg` | Cherry in a farmer's cupped hands, Uganda | Jameswasswa | Commons, CC BY-SA 4.0 | 1.45 MB | Cut-out; harvest wheel; Sign in |
| `ripe-ugandan-3.jpg` | A hanging branch of ripe and green cherry, Uganda | Denis Kasozi | Commons, CC BY-SA 4.0 | 0.96 MB | The real branch, cut out, for the first screen and Sign in |
| `ripe-ugandan-4.jpg` | A cluster of ripe and green cherry, Uganda | Denis Kasozi | Commons, CC BY-SA 4.0 | 0.97 MB | Cut-out cluster; second choice for the branch |
| `harvesting-1.jpg` | Hands stripping cherry from a branch, Uganda | Denis Kasozi | Commons, CC BY-SA 4.0 | 0.71 MB | Picking: wheel, the circle in the foot |
| `basket-dry-coffee.jpg` | Dry coffee in a woven basket, from above, Uganda | Jameswasswa | Commons, CC BY-SA 4.0 | 1.01 MB | A circle: PIN lock, empty states |
| `seedling-02.jpg` | A seedling in its planting hole, Uganda | Geossegawa | Commons, CC BY 4.0 | 4.31 MB | Plants |
| `coffee-banana-garden.jpg` | Coffee under banana, Uganda | Kateregga1 | Commons, CC BY-SA 4.0 | 0.77 MB | The garden: strips, Prices panel |
| `sipi-landscape.jpg` | The valley near Sipi Falls, Kapchorwa | Kateregga1 | Commons, CC BY-SA 4.0 | 0.64 MB | Background on the public page |
| `drying-beds-uganda.jpg` | Drying beds of cherry running to the hills, Uganda | Bex Walton | Flickr, CC BY 2.0 | 1.23 MB (the 2048 px size; Flickr serves the 5184 x 3888 original only at 1024 px to anonymous clients) | Drying: wheel, strip, background |
| `leaf-rust.jpg` | Coffee leaves with rust, Kenya | Daniel Case | Commons, CC BY-SA 4.0 | 0.44 MB | Plants, "What the AI looks for" |
| `two-cherries.png` | Two ripe cherries on white | Filo gèn' | Commons, CC BY-SA 4.0 | 2.99 MB | Small cut-out: page not found, corners |
| `jute-sack.png` | One plain jute sack, ground already removed | Deepak315Singh | Pixabay licence | 2.68 MB | Cut-out sack: record flip, Lots |
| `cherry-twig-heap.jpg` | A heap of cherry on a twig, pale ground | tristantan | Pixabay licence | 0.20 MB | Cut-out heap beside the dock |
| `cherry-twig.jpg` | Ripening cherry on a bare twig, smooth blur | Michael Burrows | Pexels licence | 0.35 MB | Fallback branch, if the Ugandan one cuts badly |

Total: 18.7 MB. The owner approved this list on 9 December 2026 and all fourteen were fetched the same day into `frontend/photos/masters/`, each with its size and a SHA-256 recorded in `frontend/photos/register.json`.

These fourteen replace all five Pinterest files, give the app its first Ugandan hands, and leave the four Unsplash photos on the wheel as they are.

## 7. How good products use photographs

Five studies were run: photo treatments on the web; photographs inside working apps; delivery and file weight; design styles and live references; people, ethics, accessibility and credit records. Each was then tested by a reviewer who re-opened its sources. What follows is what survived the review. A sixth study, of Framer templates, which the owner asked for, is in section 7.7.

One caution from the reviewers stands at the top: no measured evidence was found on whether photographs help or slow a working tool for this audience. The budgets below are judgement, to be settled by building and looking.

### 7.1 The direction: photographs for things, lines for structure

The style that fits every owner rule (flat colour, no shadow, no frame, no gradient, no blur) is the one a botanical plate and a coffee sack already use. Photographs show the real things: cherry, hands, sacks, land. Line drawings stop depicting things and become the structure around them: the stem that data hangs from, the plot outline, tick marks. The stencil type behaves like marks on a sack.

Three roles for a photograph, and no others:

| Role | What it is | Where |
|------|------------|-------|
| Ground | One photo behind a whole section | Public page, Sign in, office screens. Never behind data. |
| Specimen | A cut-out object standing on the cream | Anywhere there is empty room. Full colour. |
| Window | A photo seen through a shape: circle, strip, slant | Anywhere there is empty room. |

A starting budget, to be tuned by eye: one lead photograph per window, and at most two small specimens of the same family.

### 7.2 Text and photographs

- **Working screens: no text on a photograph.** Figures and labels stay espresso on cream. The photo has its own zone behind a hard cut. This is the single rule every reviewer came back to.
- Every common fix for text on a photo is banned here (gradient scrim, blur, text shadow, a see-through box). What is allowed: an opaque strip in cream or espresso that touches a window edge so it never reads as a card; a flat tint over the whole photo; a photo toned to one ink.
- A box that carries text over a photo must set its own solid background colour, so the text still reads when the photo is missing or not yet cached.
- Contrast is measured against the worst pixel under the text: 4.5 to 1 as the floor, 7 to 1 for anything field staff must read. A flat espresso tint needs about 66% to reach 4.5 to 1 on any photo and about 78% for 7 to 1. No checker tests text over a photo; it is done by sampling pixels.
- Computed from the project's own colours: cream on espresso is 14.4 to 1; cream on green or red is 5.6 to 1; espresso on green or red fails at 2.6 to 1; green against red is 1.0 to 1. So only cream type goes on green or red, and red never sits on green.
- Tinting changes skin. A green or red tint turns a hand green or red. Photos of people keep their natural colour.
- Sunlight adds the same reflected light to dark and light, so mid-tone grounds and dark photos lose the most. Field screens stay cream.

### 7.3 Inside the working app

- A photo is looked at when it shows a real, specific thing tied to the task. A decorative photo is skipped, and a large one that looks different from the rest of the screen is read as an advert.
- Design systems for working products (GOV.UK, Atlassian, Carbon, eBay) say imagery sparingly, photographs for concrete things and drawings for ideas. That cuts against "more photos, fewer drawings" as a blanket swap, and is the reason for the roles above.
- Good places for a large photograph: Sign in, loading, the home screen, an empty state, a success moment. Poor places: behind numbers, among form fields, on an error or offline screen (which must never need the network).
- An empty state shows the thing that will appear there, with words and one action doing the real work.
- A set reads as one family when light, viewpoint, distance, colour grade and cut are written down and held.
- In-app slots are small: a 112 px circle, a strip beside the dock. Subjects must be big simple shapes with strong contrast on cream.

### 7.4 Delivery and weight

Three faults exist in the project today and should be fixed before photos are added:

1. `public/sw.js` caches only png, svg, ico and fonts cache-first. Photos are fetched from the network every time and are missing offline.
2. There is no `public/_headers` file, so every static file is served `max-age=0, must-revalidate` and is checked again on every use.
3. Caches are keyed by the shell's version, so a deploy throws the photos away.

The plan the reviewers agreed on:

- Keep master files outside `public/`. One export script (`sharp`) crops, trims, resizes and writes the shipped files with content-hashed names, plus a manifest with each file's real width and height. Nobody types dimensions by hand: `market-board/page.tsx` declares 736 x 1307 for a file that is 960 x 1705.
- AVIF first with WebP as the fallback inside `<picture>`. For cut-outs, encode both and keep the smaller. Whether low-cost phones decode AVIF fast enough was not confirmed; if not, phones get WebP.
- Plain `<img>` with `width`, `height`, `srcset` and `sizes`, so a phone never downloads the laptop file. `<img>` with `object-fit: cover` for backgrounds, not CSS `background-image`. One high-priority image per screen; never lazy on a first-screen photo.
- Photos go in their own cache that survives a deploy. Only the photos field screens use are precached at install.
- The security header already allows images from this site only (`img-src 'self'`). Photos must be self-hosted, which is also right for data cost and privacy.
- A face must be absent from the file itself. A CSS crop hides it on one window shape and shows it on another, and the whole file can still be downloaded.
- `sharp` strips location data from a photo by default. Leave it that way.
- Budgets (kilobytes per screen and per file) are starting guesses until two real photos are encoded and looked at on a real low-cost phone. Today nine files weigh 904 KB, and the 285 KB hillside is drawn at 76 px on a phone.

### 7.5 People, honesty and credit

- A free stock licence is a copyright licence only. Unsplash, Pexels and Pixabay do not promise that the person or the property owner agreed. No face lowers the risk but does not end it: a scar, a tattoo, jewellery or a recognisable plot can identify someone.
- The recognised codes (Bond 2024, the Dóchas and CONCORD code, Africa No Filter) agree: dignity and skill over need, honest context, and no image standing in for people or a place it does not show.
- Selection checklist, by eye, for every photo: no face or profile; no tattoo, scar or distinctive jewellery; no readable print on a sack and no logo; a real photograph with no AI and no generative fill; not mirrored; no children; shows skill and good produce.
- Do not mirror a photo of hands. A flip turns a right hand into a left.
- Readable sack print is avoided because it is a trademark and can reveal an exporter or a place.
- Alt text is decided per use. Decorative photos in the app take `alt=""`. On the public page an informative photo gets one plain sentence.
- **A credits page is needed** the moment one CC BY or CC BY-SA photo is used. Text only: screen, title, author, source link, licence with its version, and what was changed.
- Share-alike binds an edited copy of the photo, never the site's code or other content. A CC BY-SA photo may be shipped as its own cut-out file, credited "CC BY-SA 4.0, background removed, cropped". It must not be flattened into one image together with the logo, a drawing or another photo.
- The register is one file in the frontend, one row per photo: source, author, licence and version, date fetched, country and how it is known, what is shown, the by-eye checks and who did them, changes made, alt text, where it is used. A build check should fail when a file in the photo folder has no row.
- The best Ugandan photos have named, reachable authors. Writing to them, with the owner's say-so, to tell them how the work is used would be the decent thing and would settle any doubt.

### 7.6 Corrections the review made

Claims that were dropped, so they are not repeated later: that eye-tracking supports the no-faces rule (the evidence is weak; the rule stands on the owner's decision, privacy and dignity); a sunlight contrast range taken from 2012 phone tests; device and data-cost figures from an old essay (the real figures are the phones the agents carry and what a megabyte costs them); and that `background-clip: text` is safe everywhere without its `-webkit-` form.

### 7.7 What the Framer templates teach

Where this section and `docs/PHOTO_LAYOUT_TECHNIQUES_2026-12-09.md` differ, the layout file wins. It was written after this section, by an editor who checked each idea against `DESIGN.md`. In particular it drops two ideas kept below: a lot code on a chip at the corner of a stock photo, and a hatch or drawn mark behind a cut-out.

Thirty-eight templates from the Framer marketplace were studied in five groups: food and drink, nature and farming, editorial and photography, product and shop, and app and software. Thirty-one live previews were opened in a browser at laptop width and at 375 px, and their image rules were read from the page. Seven of the nature group were read from the page source only, with no screenshots, because the shared browser had no free tab. An editor then merged the five reports into thirteen layout patterns, each with flat CSS and a place in this product: `docs/PHOTO_LAYOUT_TECHNIQUES_2026-12-09.md`. Nothing was downloaded, bought or signed in to.

Templates worth opening again, because they sit closest to this product:

| Template | Why |
|----------|-----|
| [Jatirasa](https://www.framer.com/marketplace/templates/jatirasa/) (coffee farm) | A photographed coffee branch fills one side of the window, edge to edge, no rounding; a line-drawn mark and quiet type on the other. On a phone the photo goes on top. The model for Sign in. |
| [Caracas cafe](https://www.framer.com/marketplace/templates/caracas-cafe/) (coffee) | Opens with one cut-out on bare cream; leaf cut-outs enter from the window corners as the only frame; one still landscape stays behind while the foreground changes. |
| [Heading Northwest](https://www.framer.com/marketplace/templates/heading-northwest/) | Cream ground and dark green ink. One hand-cut shape repeated on every photo. A photo multiplied onto the cream as a low band. |
| [Kruimel](https://www.framer.com/marketplace/templates/kruimel/) (bakery) | Cut-outs scattered round a heavy wordmark, some behind the letters and some in front. |
| [Blendbar](https://www.framer.com/marketplace/templates/blendbar/) and [Swell Soda](https://www.framer.com/marketplace/templates/swell-soda/) | One large cut-out standing in front of one giant word. The stencil face is made for this. |
| [Meridian logistics](https://www.framer.com/marketplace/templates/meridian-logistics/) | A working lookup field on a photograph on a laptop; on a phone the field leaves the photo and sits above it. The nearest match to the trace entry. |
| [Vignoble](https://www.framer.com/marketplace/templates/vignoble/) (vineyard) | Eight photos in the whole site. One photo per screen, one sentence per photo, a small step counter. |
| [Cultivate](https://www.framer.com/marketplace/templates/cultivate/) | Half the window is photo, half is type on plain ground. No text on the photo and no overlay. Large figures set between photos. |

**What the best ones share, and what is taken from it**

- **Few photos, each large.** The strongest pages carry 6 to 18 photos in all, one per screen for a background and three or four in a row. Photo sections alternate with type-only sections. More photographs does not mean a photograph in every section.
- **Two kinds, never mixed in one row.** Objects on a plain ground (cut-outs), and photographs of a place. This is the Specimen and Ground split of section 7.1, found independently.
- **One hero object, big.** The main cut-out stands 64% to 83% of the window height and is reused down the page. At least one cut-out runs off the window edge on purpose. Small ones are turned a few degrees.
- **On a phone the cut-out gets bigger, not smaller.** It is drawn 1.4 to 2 times the screen width and cropped at both sides, and the count of loose pieces is cut down.
- **A word and a cut-out share one space by layering.** The word sits behind the object, or between objects. On a phone they unstack: word above, object below.
- **The section edge cuts the object.** A sack or basket rising from the bottom line of a band needs no shadow, because it never lands.
- **One cut and one grade per site.** One repeated shape on every photo, one aspect ratio per row, one light and colour grade across the set. That is what makes photos from many sources read as one family. The grade is done in the file.
- **Half and half.** A photo fills one side and touches the window edges with no rounding; type sits on plain ground on the other side. On a phone the photo goes on top. Text never sits on the photo.
- **A small photo beside each row of a list.** Squares of 72 to 120 px beside timeline steps or names; steps not yet reached are dimmed. Suits the journey of a lot.
- **A fact on the corner of a photo.** A small solid chip, or a notch cut in the ground colour, carrying a lot code or a place.
- **A small picture inside a headline,** sized to the letters, between two words.
- **A pinned stage for a story.** A photo holds the window for two or three screens while captions pass, photos changing by opacity. Public page only, never longer than three screens, with a plain stacked list when motion is reduced.
- **A flat loading block** in the ground colour with a text label, in place of a blurred preview.
- **A focal point set per photo** (`object-position` in percentages), and for a phone a separate portrait crop of any background. The templates that skip this lose the subject on a phone.
- **Delivery as section 7.4 says:** an `<img>` with `object-fit: cover` behind the content, never a CSS background; `srcset` at about 512, 1024 and 2048 px; the first photo loaded at once and the rest lazily. Two templates show the cost of skipping it: a 1420 px file in a 268 px slot, and a 375 px file stretched to a full phone screen.

**What nearly all of them do that is left out, with the flat way to get the same result**

| They use | Flat replacement |
|----------|------------------|
| A dark gradient under text on a photo (most of the 38) | Type beside the photo; a solid strip; a calm part of the photo, tested; a photo toned evenly in the file |
| A soft shadow under each cut-out | The object's own contact shadow kept inside the file, a line-drawn mark or hatch behind it, or none |
| Rounded photo cards, photo on top and text below | The circle, strip and slant cuts, or a cut-out straight on the cream |
| Blurred glass bars and chips | Solid bars and chips |
| Blur on entry | A short rise and fade, once |
| Faces: avatars, hosts, staff | Hands, backs, objects, land |
| Hover-only changes | Tap, or the step control |
| Autoplay video and 3D objects | Still photographs |

**Two findings that matter most**

1. Almost none of the thirty-eight cuts a photograph with a circle, a strip or a slant, and almost none uses a true cut-out outside the food and product groups. The cuts this product already owns would set it apart from the whole marketplace.
2. No template has a sign-in page or an empty state that uses a photograph. Those two are designed here from first principles, with Jatirasa's half-and-half as the nearest model.

## 8. Decisions

**Made by the owner on 9 December 2026**

1. The fourteen photographs in section 6 are approved and fetched.
2. The background-removal tool is approved and installed.
3. The photographs, the research and the tools are committed, for a second agent to build into the site. That agent starts from `docs/PHOTO_HANDOFF_2026-12-09.md`.

**Still open**

1. **Replace the five Pinterest files**, or keep them until their rights are confirmed.
2. **Accept a credits page.** Eleven of the fourteen photos need the author named.
3. **Agree the changes to `DESIGN.md`:** the limit of one photo per screen, "Field home has no photo" and "a cut-out only on a home screen" are replaced by the roles and the budget in section 7.1. The full proposed wording is in `docs/PHOTO_LAYOUT_TECHNIQUES_2026-12-09.md`.
4. **Where backgrounds may go.** Proposed: the public page, Sign in and office screens. Not on Buy, Field home or any screen with figures.
5. **Write to the Ugandan photographers?** Optional, and the owner's call.
