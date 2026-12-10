# Mwanyi Ai — Design System

**Direction:** the branch. Open cream ground, live data, in the colours of coffee. The main thing on a screen lies on the open ground; the rest hangs from a drawn branch like cherries. Almost nothing sits in a box. Simple, a little ancient, modern.
**Status:** approved on the design canvas, December 2026. Revised 8 December 2026 after three reference templates: cream and espresso colour (Ember Cafe), navigation as a bottom dock (Noirfolio), cut-out images on the ground (OX). The references are listed in section 11. Tokens live in [src/app/tokens.css](src/app/tokens.css). The logo lives in [src/components/logo.tsx](src/components/logo.tsx).

Read this before you build or change any screen. If a screen needs something this file does not cover, add it here first.

## 1. Visual theme and atmosphere

Mwanyi Ai proves where coffee grew. The interface should feel like a record that can be trusted: flat cream surfaces, soft rounded cards, and numbers set like a ledger. Nothing glows or bounces. In the app nothing loops; the public page may move more (see "The public page").

Four ideas carry the whole look:

1. **Stone, in coffee colours.** Grounds are cream (light) or espresso (dark). Corners are gently rounded, not pills: panels 12 px (10 px on phones), inputs, buttons and chips 8 px, tags 4 px. Only the dock, the lockup inside it, the top chip and a cherry are fully round. There are no shadows. (The owner found full pills and 24 px cards "too much radius" on 8 Dec 2026.)
2. **Colour is evidence.** Colour appears only to state a fact: proven, waiting or refused. It is never decoration.
3. **Soft shapes.** The layout is rounded cards on a cream ground. Nothing leans and no corner is cut.
4. **The evidence is the ornament.** Nothing is drawn for decoration. What makes a screen rich is real data drawn large: a plot's true outline, one mark per receipt, the day's weight, a coordinate set like an inscription.

Clerks and field agents use the app outdoors on small Android phones, often offline. Light mode is the default for that reason. The public site alternates cream and espresso sections. The importer page uses dark mode.

## 2. Colour palette and roles

### Neutrals

| Name | Hex | Role |
|------|-----|------|
| Espresso | `#241B15` | Ink on light. Ground in dark mode. The dock in both modes. |
| Roast | `#30251D` | Raised surface in dark mode. Hairline in dark mode is `#4A3B2F`. |
| Cream | `#F6ECD9` | Ground in light mode. Text in dark mode. |
| Milk | `#FFF8EC` | Raised surface and input fill in light mode. Hairline in light mode is `#D9C9B4`. |
| Sand | `#ECE0C9` on light, `#19120D` on dark | One shade under the ground. Gives a screen a third depth. Token `--stone`, Tailwind `bg-stone`. |
| Taupe | `#6B5A4B` on light, `#C4B29C` on dark | Labels and secondary text. |

### Evidence colours

| Name | On light | On dark | Meaning |
|------|----------|---------|---------|
| Verdigris | `#17695C` | `#5FC2AE` | Proven: mapped, screened, kept apart, sent. |
| Ochre | `#7A5A0E` | `#E0B550` | Waiting: not sent, not reviewed yet. |
| Cherry | `#A8361F` | `#F08A6E` | Refused: the system said no, and says why. |

Every text pair above measures at least 5.4 : 1 against its ground, and at least 4.7 : 1 on sand. The three evidence colours were kept when the neutrals changed from limestone and basalt to cream and espresso, because clerks read a state by its colour first.

### Rules

- Ochre and cherry are evidence only. Never use them for decoration or emphasis.
- Verdigris is also the brand's one colour, because it is the leaves of the mark. Outside evidence it may appear in four places only: the leaves, the underline of the current navigation link, the focus outline, and the tick on a saved receipt.
- Never signal a state with colour alone. A state is always a word, a shape and a line style together (see State tags in section 4).
- The priority action on a screen is filled with ink, not with colour. A verdigris fill is allowed only on an action that proves something, such as "Issue pack".
- Aim for roughly 70 % ground, 26 % ink, 4 % evidence colour on any screen.
- **Tone before hue.** A screen uses three depths, not one: milk for the top chip and a centre panel that is not the priority, cream for the ground, sand for the top-left and bottom-right panels of a hub and for every second panel of a form. A proven panel carries a 9 % verdigris wash.

Use the Tailwind names that map to the tokens: `bg-background`, `text-foreground`, `bg-card`, `border-border`, `text-muted-foreground`, `text-proven`, `text-waiting`, `text-refused`, `bg-success-subtle`, and so on. Do not write hex values in components.

## 3. Typography

| Role | Family | Tailwind | Use |
|------|--------|----------|-----|
| Display | Big Shoulders Stencil, 800 (900 in the logo) | `font-display` | One line per screen, large. Never below 28 px. Always in capitals: `h1`, `h2` and `font-display` set them in CSS, so write the words in sentence case. Also the one large figure on a home screen. Chosen by the owner on 8 Dec 2026 ("font E"): stencil letters, like the marks painted on a coffee sack. |
| Reading and controls | Schibsted Grotesk, 400–700 | `font-sans` | Body text, buttons, labels above fields, navigation. |
| Numbers and codes | Martian Mono, 400/500/700 | `font-mono` | Every weight, price, receipt code, lot code, coordinate and date stamp. |

All three load with the `latin-ext` subset, which carries the Luganda eng (ŋ, Ŋ).

| Step | Size / line height | Family |
|------|--------------------|--------|
| Display | 96 / 0.95 | Display |
| Title | 48 / 1.0 | Display |
| Heading | 28 / 1.1 | Display |
| Body | 17 / 1.45 (16 minimum) | Sans |
| Small | 14 / 1.4 | Sans |
| Figure | 44 to 68 / 1.0, one per screen | Mono |
| Label | 12, capitals, letter-spacing 0.08em | Mono |

**Scale.** Every screen has one thing that is very large: the display line, the receipt code, or the day's figure. Everything else stays small. A screen where everything is medium is wrong.

Numbers always use tabular figures so columns line up and a wrong digit is visible. Add the `num` class where the mono family is not already applied.

## 4. Components

### The logo

A coffee seed, drawn soft and by hand, with its crease down the middle. The crease does not stop at the edge: it rises out of the top of the seed as a stem and opens into two leaves.

- Seed and stem take the text colour. The two leaves are verdigris and are the only colour in the mark.
- **The logo (8 Dec 2026): a plant symbol and the stencil name.** The symbol is a young plant, two leaves on one stem, in verdigris. The name is "MWANYI AI" in the display stencil at weight 900, as live text, in the text colour. The owner rejected every mark drawn in-house as "too fake and generic" and chose this one. It is the "plant" icon (fill weight) from Phosphor Icons, used unchanged under the MIT License, Copyright (c) 2023 Phosphor Icons; the notice stays beside the path in `src/components/logo.tsx` and in both `icon.svg` files. Other products may use the same icon, so it cannot be registered as a trade mark. The older seed drawing described above is retired.
- Smallest sizes: mark alone 16 px, lockup 96 px wide. The line thickens as the mark shrinks; the `Mark` component handles this.
- Keep clear space of half the mark's width on every side. Never box, outline, recolour or rotate it.
- In the navigation, the lockup sits inside a pill. The dock around it is a pill too. Apart from the top chip, nothing else is.

### Navigation

Navigation is a dock at the bottom centre of every signed-in screen, under the thumb.

- The dock is an espresso pill in both modes. It has its own row, so it never covers the page.
- The name sits in the middle of the dock, in a cream pill, and leads home. Two links sit on each side of it, so there are never more than four destinations.
- The current link is bold with a thin verdigris underline.
- No blur, no glow and no shadow on the dock. It must read in sunlight.
- **The top is one floating chip, not a bar** (9 Dec 2026: the owner found the full-width strip "generic"; 10 Dec: the two corner chips became one). No line runs across the screen and the top-left corner is open ground.
  - **What it shows:** the person's initials in an ink circle, with the sync state as a small dot on the circle, then the state in a word ("All sent", "3 waiting", "1 sent back", "No network"). Wide screens add the name. When the server has left notes to read, a count sits at the end in a dashed ochre ring. Colour never works alone: the dot has a shape and the word says it.
  - **What it opens:** the sheet, which takes the centre like every pop-up. From the top: what is on this phone (the whole sentence, when it last reached the server, and Send now when something waits), then the notes from the server (each with Dismiss), then the person (organisation, name, the extra links, Sign out).
  - The chip is a pill: milk fill, hairline border, at least 48 px tall so it stays above 44 px after the frame is scaled down on a small phone. No shadow and no blur.
  - It floats over the top of the screen (`TopChip`, `.top-chip`, in `components/app-shell.tsx`). Each screen leaves room for it with `--top-space` (64 px, in `globals.css`), so it never covers a heading or a field.
- The public site has no dock. Its navigation is one espresso bar at the top.

### Images

A photograph is cut by its shape or cut out, never boxed. Revised 9 December 2026: the owner asked for photos cropped into circles, strips and other cuts, after seven Framer templates (section 11), to add to the page rather than replace or cover what is there. A photo replaces something only where the two would clash.

- No card, no frame and no shadow around an image. The shape is the cut: a circle, vertical strips, or the object alone on the ground.
- One photo per screen at most (the harvest ring is one set), and only in room the screen already has. Where there is no room (phones, short windows) the photo is left out, never squeezed in.
- A photo taken on white is set on cream with `mix-blend-mode: multiply` instead of a cut-out, so no ragged edge shows.
- Real coffee: cherry on the branch, a farm on a hillside, cherry being picked. No café scenes, no cups, no floating beans and no images with a watermark or a checkerboard baked in.
- Files live in `public/images/` as WebP, sized for their slot. Plain `<img>`: the Worker has no image optimiser.
- Field home has no photo: the branch drawing is the picture there.
- On the public page now: a burst of beans and grounds above the headline on the first screen (`.lp-hero-burst`, a cut-out), falling beans down the left of the questions (`.lp-faq-beans`, a cut-out), the cherry branch beside them (`.lp-faq-branch`), the picker in a circle in the foot (`.lp-foot-photo`). In the app: the hillside cut on a slant into the Prices panel, a circle on phones (`.panel-photo`).
- The harvest wheel (`#harvest`, `components/landing/wheel.tsx`), after "Four hands": five photos from garden to drying bed turn along a great arc as the page scrolls, each hanging from the rim by a cherry; the one at the crown stands full size and its line is written out beside the count. Phones and tablets get the same photos as a swipe row on a twig. Four are Uganda photos under the free Unsplash licence (Kia Sheikhy in Ibanda, starkie_pics), credited under the wheel.
- The harvest ring replaced the arc on 10 Dec 2026 (the owner liked the wheel and asked for a different style of it): the photo of the moment fills a large circle, the other four sit in small circles on a hairline ring that turns one fifth per photo, and a cherry at the top marks where the next arrives. Words on the left on wide windows, above the ring on phones. Same five photos and credit.
- Story carries no photo (owner, 10 Dec 2026: a photo circle behind each record, then a sideways road of photo stops, were both turned down, "even the images"; so was a desk of papers tied by a red thread).
- Rules (redone 10 Dec 2026): one screen on espresso. First light over hills, cut as an arch (the sun's shape, straight foot for the horizon), beside the four rules in a ruled list with the figures in sunrise amber. The arch goes on top on phones.
- Photos need not be coffee itself (owner, 10 Dec 2026): a sunrise, as long as it fits where it sits. The sunrise is from Unsplash, free licence: Ravi Sharma (Nepal: it carries no place name on the page). No photo is used twice on the page.
- People in photos are Black African, and faces are left out: hands, arms and backs only.
- A cut-out (a photo with its ground removed) gets no frame or margin: it may run off the window's edge.
- Rights: the Pinterest images (hillside, branch, picker, the three bean cut-outs) are still to be confirmed before launch.
- In the app a cut-out appears only on a home screen. Form screens such as Buy have none.
- On the public site one cut-out carries the scroll story: it stays in place while the stages change around it.
- Every cut-out has alt text that names the object, or empty alt text when it only decorates.

### Panels

A screen is a stage and a branch, not a grid of cards (rebuilt 8 Dec 2026). The main panel (`centre`) lies directly on the cream ground and takes the room: full width, top of the screen. Under it runs one branch, and the four other panels hang from it in a row (two to a twig on phones). Each hanging panel has a cherry on the branch and a verdigris leaf beside it. The cherry carries the state: hollow ink is plain, filled verdigris is proven, hollow ochre is waiting, filled cherry red is refused, and a word always says the same thing. The one filled shape on a screen is the priority panel, drawn as a leaf (`--leaf`: two corners fuller, two tight). Cards remain only for a form sheet, an alert and a pop-up. Panels carry no number and no arrow. The rules live in the `.hub` block of `src/app/globals.css`.

**The Assistant is a conversation, not a hub** (`src/app/(app)/planting/page.tsx`, was "Plants", redone 10 Dec 2026 from the owner's approved mock). The page uses the whole width (owner, 10 Dec 2026: not smashed in the centre): the stencil title stands in the top left corner, level with the top chip, with "Advice and estimates for the farm, never orders" under it; the English / Luganda switch for the answer language sits top centre from 1024 px wide, and below the top chip at the right on narrower screens; the conversation and the ask bar run wide, with side room that grows with the window. Answers keep a readable line (820 px at most, your messages 620 px).
- You ask in words or show it a photo. Your words are an ink bubble on the right; your photo a rounded thumbnail with its time and Sent or Waiting.
- Its answers hang from a stem, a hairline down the left, each under the Assistant's mark (the logo's plant inside four camera corners, `AssistantMark`). An answer is a milk card with a **dotted ink edge**: dotted means an AI estimate or advice, beside solid (proven) and dashed (waiting). Estimates are never verdigris. Each carries its tag (Estimate, Advice) and a last line sending the reader to the agronomist. A check with no answer yet shows three still dots and "Answers when this phone has network".
- The conversation scrolls in its own space with no scroll bar, fading at both edges so nothing is cut by the title or the ask bar. When the reader is not at the newest message, a round arrow above the ask bar takes them there.
- The ask bar is one milk bar with an ink hairline: quick starts on top (Check a plant opens the camera; the others fill the field), then camera, field and send. It always ends clear of the navigation.
- Written questions are kept on this phone until the server can answer them; the Assistant says so in its reply.

**Field home and sign-in are open scenes, not hubs.** Field home (`src/app/(app)/field/page.tsx`): the day's kilos stand on the ground in the number face, very large; the branch drawing crosses the page; Farmers, Plants, Prices and the sync state hang on it as solid tags at its knots of cherries; Buy coffee is the one filled shape. Sign-in (`src/app/login/page.tsx`): the branch across the page, the headline on the ground, and each step as one line that holds the field and its action; three cherries count the steps.

**No clashes.** A drawing never runs through words. Anything placed over a drawing is a solid tag. A drawing may come near a headline but must not touch its letters. Check every screen at 375, 768 and 1280 px.

**Motion library.** Open scenes use Motion (`motion/react`, added 8 Dec 2026) inside `<MotionConfig reducedMotion="user">`: things spring in once, one after another, and answer hover and press. Under 300 ms, never looping, never on the Buy form.

| Panel | Look | Meaning |
|-------|------|---------|
| Default | Hairline border, milk fill | Information or a secondary destination. |
| Priority | Filled with ink | The one thing to do on this screen. One per screen. |
| Attention | Dashed ochre border, hatched at 135° | Not yet proven, waiting, needs a look. |
| Refused | Dashed cherry border, hatched at 135° | The system blocked something. Says what, why and the next step. |
| Proven | Solid verdigris border | A fact that has been checked. |

### Buttons

- Height 48 px (44 px minimum on phones). Radius 8 px. No shadows.
- Primary: ink fill. Secondary: ink hairline, no fill. Quiet: underlined text.
- Proof: verdigris fill, used only where the press proves something.
- A button that cannot be pressed has a dashed border and says why in its label.
- Focus: 2 px verdigris outline, 3 px offset, on every interactive element.

### Fields and choices

- Labels sit above the field, never inside it.
- Inputs are 52 px tall with an ink hairline and a milk fill. Numbers are typed in the mono face.
- Choices with four options or fewer are chips, not dropdowns. Chips have an 8 px radius. The selected chip is filled with ink. An unselected chip has a quiet-text border, dark enough to see in sunlight.
- An error appears under its own field, in cherry with a dashed border on the field. Focus moves to the first field that needs fixing. A short refused panel beside the save action says how many fields are marked.
- When a value is usually the same as another (net weight and gross weight), fill it in and let the clerk change it.
- A term the clerk may not know (FAQ, kiboko, EU segregated) gets one plain sentence under the control.

### State tags

| State | Shape | Line | Colour |
|-------|-------|------|--------|
| Proven (EU segregated, mapped, sent) | Filled dot | Solid | Verdigris |
| Waiting (needs review, waiting to send) | Open dot | Dashed | Ochre |
| Refused | Cross | Dashed | Cherry |
| Conventional | Square | Solid | Quiet text |

"Conventional" is neutral on purpose. Conventional coffee is not an error.

### Evidence drawings

Components in [src/components/evidence.tsx](src/components/evidence.tsx). Each needs a real record; none is shown without data.

- **Plot outline** (`PlotShape`): a walked boundary drawn as its true shape, scaled to fit. A single point is a cross in a dashed ring. Verdigris only when the plot is screened low risk; otherwise quiet text.
- **Coordinate inscription** (`fmtCoord`): latitude and longitude to six decimals, 12 px mono, under the outline.
- **Receipt marks** (`Ticks`): one vertical mark per receipt today, as tall as its weight.
- **Count-up** (`useCountUp`): the day's figure counts up to its real value, once.

### Panel details

- Panels carry no number and no arrow (see Panels). A panel that can be pressed answers hover and press; a panel that cannot is information only.
- The leaf beside each hanging panel stirs once as the screen arrives, one after another, then stands still.
- The focus outline of a panel is drawn 8 px inside its edge, so a rounded corner never hides it.

### Other components

- **Receipt:** milk card with an ink border. The receipt code is the largest thing on it, in mono. A dashed line separates the amount paid.
- **Lineage:** four cards in a row, left to right: farm receipts, collection batches, dry mill lots, export lot. A step that needs checking is an attention panel.
- **GPS accuracy bar:** a track with marks at 10 m (warn) and 20 m (refuse). A shorter bar is better.
- **Notes come at three levels, each in one place** (`components/notes.tsx`):
  - **Passing** ("Sent", "Published for today"): a milk card with a state shape drops from under the top chip, stays four seconds and goes. A new one takes its place; they never stack and never cover a button. Call `note()`; it also says the words to a screen reader.
  - **Needs reading** (the server renumbered a receipt, merged a farmer): kept in the sheet's notes list, with a count on the top chip, until dismissed. Its arrival drops once as a passing note. Nothing is pinned across the top of a screen.
  - **Blocking** (a save refused, a wrong PIN): stays on the screen, on the control that was refused, with the shake and the refused panel. It never goes away on a timer.
- **Pop-up:** not a floating box. It takes the centre panel while the other panels dim. One safe button and one plain link.
- **Seal:** a verdigris ring around the mark with the issue date and checksum. Shown only on an issued evidence pack.
- **Loading:** grey blocks that hold the panel's final size, so nothing jumps.

### Icons

One line weight (1.5 px at 24 px), square ends, sharp corners. An icon always sits beside a word and is never used alone.

## 5. Layout

- **Every screen is one full page.** Nothing scrolls on the main screens. Long lists scroll inside their own panel.
- **The most important thing sits in the centre.** Four smaller panels sit around it, two on each side, mirrored.
- **Choosing a link swings that section into the centre.** The frame never changes.
- **The diagonal.** Unproven things are hatched at 135°. In the app that hatch is the only slanted thing. Panels do not lean and corners are not cut (dropped 8 Dec 2026: a cut edge cannot be round). On the public page the record slip and the photos on the harvest wheel may tilt, because they hang.
- **Spacing scale:** 4, 8, 12, 20, 28, 44, 72 px.
- **Form screens** such as Buy use a plain grid of equal panels with the save action last, under the thumb.

## 6. Depth and elevation

There is none. No shadows, no blur, no gradients. Depth comes from four things only: a hairline, the three tones (milk, cream, sand), the ink fill of the priority panel, and grain.

- **Grain.** Hub screens carry a faint stone grain over the whole page (`.hub::after`). Form screens such as Buy do not.
- **The large mark.** A home screen may place the mark behind its centre panel, large, pushed to the right edge and cropped: hairline seed and stem, leaves in verdigris (`<Mark faint className="watermark" />`). Home screens only, one per screen, never behind a form. A pop-up is shown by dimming everything else to 30 % opacity.

## 7. Motion

Motion only ever shows that something happened: saved, closed, proven, refused.

| Token | Value | Use |
|-------|-------|-----|
| `--t-quick` | 120 ms | Hover and press feedback. |
| `--t-press` | 240 ms | Receipt tick, notice drop, pop-up arrival. |
| `--t-move` | 480 ms | A section swinging into the centre, lot code growing into the title, seal press. |
| `--t-reveal` | 900 ms | Headline rise, count-up, boundary drawing closed. Public site and one-off moments. |
| `--ease` | `cubic-bezier(.2, .7, .1, 1)` | Everything. |

- The Buy form has no motion at all.
- A home screen arrives once: the centre opens from its middle, the four side panels settle after it, the leaves of the large mark open, plot outlines draw closed and receipt marks rise (`<Hub motion>`).
- A refusal shakes once and never repeats.
- Count-ups use real figures only.
- With `prefers-reduced-motion`, every motion becomes an instant change. This is already enforced globally in `globals.css`.
- Smooth scrolling and scroll-driven effects are for the public site only, never the app.

### Splash

The whole-app loading screen is the mark alone, large, in the centre of the screen, growing once: a short line of ground draws, the plant rises out of it from the foot of its stem, then sways once and stands still. Then a wave flows from its centre outwards: two thin verdigris rings that grow past the edges of the screen and fade (asked for by the owner, 8 Dec 2026; not shown with reduced motion). No name. About 2.8 seconds in all. Component: [src/components/splash.tsx](src/components/splash.tsx).

- Use it only for whole-app waits: opening the app, first sign-in on a phone, after an update, a first visit to a public page.
- Never use it inside a screen, between screens, or near Buy. Panels use holding blocks instead.
- Nothing loops or spins. If the wait goes on, the finished mark holds still and one plain line says what is happening, with real counts and a thin progress line (`message` and `progress` props).
- The splash is seen whole. When the app is ready, the splash stays until the plant has finished growing and the wave has gone out (2.8 seconds from when it first showed, `SPLASH_MIN_MS`), then fades away over the app in 120 ms (`SplashVeil`). The owner found a splash that left at once "like a flash" and useless (8 Dec 2026). With reduced motion there is no hold.
- One wait, one splash. A page that takes over from another page's splash carries it on from the same moment; it does not start again. Signing out shows no splash.
- If six seconds pass with nothing else to say, one line appears: "Still opening. Check the network, then reload."

### Fit to the window

Screens are drawn for a window of 1280 by 760, and for a phone 390 wide. A window under 960 px wide, such as a tablet held upright, gets the phone drawing scaled up (to 1.5 at most), never the wide drawing squeezed down. The signed-in frame is scaled as a whole to fit the window it is in (between 0.75 and 1.3), so a screen stays one page on a small laptop, a large monitor, or a display set to 150 % scaling. Nothing scrolls except a long list inside its own panel, and that bar is a hairline.

### Press

Every press is answered: the thing pressed sinks one pixel, and a small ring opens and fades where the press landed. Phones that can give one short tap. No mark for people who ask for less motion.

## 8. Do and do not

**Do**
- Give every screen its own page title, one `h1`, and `h2` titles on panels.
- Say how many steps a task has ("Step 1 of 2").
- Put one priority panel on a screen, and make it the centre.
- Say what happened, why, and what to do next in every refusal.
- Use the mono face for every number.
- Keep touch targets at 44 px or more.
- Write short sentences. No jargon the clerk would not say aloud.

**Do not**
- Do not use colour for decoration, or colour alone for a state.
- Do not add shadows, gradients, glass effects or emoji. Never put a card inside a card.
- Do not draw curves for decoration. The only curves are drawn plants: the branch, the twigs that panels hang from, and the rim of the harvest wheel. No swooshes, waves or curved boxes.
- Do not use more than four navigation links.
- Do not put an image in a card or a frame. Cut it out or leave it out.
- Do not slant text.
- Do not show a language in the switcher until a native speaker has reviewed it.

## 9. Responsive behaviour

| Width | Layout |
|-------|--------|
| Phone and upright tablet, under 960 px | The centre panel comes first and spans the full width. The four other panels follow in two pairs. Corner slots in the navigation are hidden. Body text 16 px minimum. |
| Wide, 960 px and up | Three columns in the ratio 1 : 2 : 1. The centre panel spans both rows. |

The same screen, the same words and the same order of panels appear at both sizes. Only the grid changes.

## 10. Notes for anyone building with an AI agent

- Start from the tokens. If a colour, size or duration is not in `tokens.css`, it is not in the design.
- Ask for "the one priority panel in the centre, four panels around it, mirrored" and name each panel's state (default, priority, attention, refused, proven).
- Reference screens by their canvas names: Landing, Field home, Buy, Receipt, Farmers, Register, Plot capture, Assistant, Office home, Review, Lots, Lot, Issue, Admin, Centres, Import, Prices, Pack, Sign in, Language, Sell ready, plus the pop-ups, notices and states.
- This project runs Next.js 16. Read the guide in `node_modules/next/dist/docs/` before writing Next code, as [AGENTS.md](AGENTS.md) says.


### The public page (landing, `/`)

Rebuilt on 8 Dec 2026 after the owner found the earlier page "very generic". The layout is the product's own branch layout; the premium feel is borrowed from the Framer template "Fizz" (https://fizz-template.framer.website/), which the owner pointed to and asked not to copy. Code: [src/app/page.tsx](src/app/page.tsx), [src/components/landing/](src/components/landing/), [src/app/landing.css](src/app/landing.css).

- **Every screen is one window tall** (`.lp-scene`, `100dvh`) and holds all of its own content. Big type is sized against the window's width and height together, for example `min(9.5vw, 11vh)`, so it shrinks before anything is cut.
- **Floating bar.** Logo, the parts of the page, and "Sign in". It is solid milk with a hairline, so nothing shows through it.
- **First screen.** The same open scene as sign-in: the branch across the top, swaying slowly; the headline on the ground; the way in beside it; a thin espresso band of moving stencil words along the foot.
- **Each record holds the one before it (Story).** The screen holds still while the page scrolls. It opens close on the plot; at each step the view pulls back and the record just read turns out to sit, small, in a marked corner of the next ("Holds the plot"): plot in receipt, receipt in lot, lot in the sealed pack. The chain of custody as nesting: nothing in the pack that cannot be opened back down to a plot. One transform on the nested cards moves the view and eases between records (0.7 s). Words on the left, cards on the right; cards above the words on phones (`components/landing/flip.tsx`, `.lp-nest`).
- **Four hands.** One record tag hangs from the twig and is stamped once by each pair of hands as the page scrolls: a round stamp around the plot (garden), a weight stamp (buying post), a red wax seal pressed with the lot code (office), an oval "opened in the EU" (importer). No photo. One screen on phones (`components/landing/hands.tsx`, `.lp-tag`).
- **The rules.** One band of verdigris with four big stencil figures.
- **Questions.** One open at a time (`<details name>`), so the list always fits.
- **The foot.** Espresso, with the name set as wide as the window.
- **Motion here may loop** in two places only: the band of words and the sway of the branch. Both are transform-only and stop with reduced motion. Everything else arrives once. (On 9 Dec 2026 seven loops ran after the owner asked for more movement; cutting back to two is item U6 in `docs/AUDIT_2026-12-08.md`.) No shadows, blur or filters are used, and nothing measures the page while it scrolls.

## 11. References

Three Framer templates were studied on 8 December 2026. Take the idea named here from each, and nothing else.

| Template | Preview | What we took | What we left |
|----------|---------|--------------|--------------|
| Ember Cafe & Coffe | https://cafe-coffee.framer.website/ | Cream and espresso colour. One product shown being made as the page scrolls, with numbered stage captions. | Rounded photo cards, glows, italic headline words, the ticker strip. |
| Noirfolio | https://noirfolio.framer.website/ | Navigation as a dock at the bottom centre, two links on each side of the centre. | Blur, glow, the custom cursor, the chat bubble. |
| OX | https://ox.framer.website/ | One cut-out object on the ground, overlapping the display line. | Images that appear only on hover: a phone has no hover. |

Seven more were studied on 9 December 2026 for how photos are cut: Nubo, TD Tomas, Noir Hotel, Ateliers, Principal Career, TD Lovera and Furnevora (all on framer.com/marketplace/templates/). What we took: one photo split into strips (Lovera), a photo seen through a shape at the edge of a section (Nubo, Tomas). What we left: full-bleed hero photos under the type (Noir), photo cards with prices (Furnevora), blur and glow.
