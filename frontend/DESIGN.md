# Mwanyi Ai: design system

**Direction:** the branch. Open paper ground, live data, in the colours of coffee. The main thing on a screen lies on the open ground; the rest hangs from a drawn branch like cherries. Almost nothing sits in a box. Simple, a little ancient, modern.
**Status:** approved on the design canvas, December 2026. Revised 8 December 2026 after three reference templates: cream and espresso colour (Ember Cafe), navigation as a bottom dock (Noirfolio), cut-out images on the ground (OX). The references are listed in section 11. Tokens live in [src/app/tokens.css](src/app/tokens.css). The logo lives in [src/components/logo.tsx](src/components/logo.tsx).

Read this before you build or change any screen. If a screen needs something this file does not cover, add it here first.

Brought up to date with the code on 10 December 2026, after the feel pass (`docs/ROADMAP.md`, last section). Where the code and this file still disagree, section 12 says so. The menu behind the top chip, the Settings screen and light and dark were built the same day, with no browser. What was not seen is in section 12, gaps 34 to 52.

## 0. Tokens at a glance

This block is a copy for reading. The design is decided in this file; the values the app runs on are in [src/app/tokens.css](src/app/tokens.css) and in the `@theme` block at the top of [src/app/globals.css](src/app/globals.css). The two must say the same. When a value changes, change both in the same commit. Values as built on 10 December 2026.

### Colour

| Token | Light | Dark | What it is |
|-------|-------|------|------------|
| `--background` | `#f2ece0` | `#241b15` | Paper, the ground. Espresso in dark mode. |
| `--foreground` | `#241b15` | `#f6ecd9` | Espresso, used as ink. Cream in dark mode. |
| `--card`, `--popover` | `#fffaf2` | `#30251d` | Milk, the raised surface and the fill of a field. Roast in dark mode. |
| `--stone` | `#e7dfcf` | `#19120d` | Sand, one shade under the ground. |
| `--border` | `#d9c9b4` | `#4a3b2f` | Hairline. |
| `--muted-foreground` | `#6b5a4b` | `#c4b29c` | Taupe: labels and secondary text. |
| `--input` | `#6b5a4b` | `#c4b29c` | The line of a field and of a chip that is not chosen. |
| `--muted` | `#efe3cc` | `#30251d` | A quiet block. |
| `--accent` | `#efe3cc` | `#3a2c22` | Hover fill, and the fill of a marked row. |
| `--primary` | `#241b15` | `#f6ecd9` | The fill of the priority action. |
| `--primary-foreground` | `#f6ecd9` | `#241b15` | Words on that fill. |
| `--primary-hover` | `#3a2c22` | `#fff8ec` | |
| `--primary-pressed` | `#140e0a` | `#d9c9b4` | |
| `--secondary` | `#6b5a4b` | `#c4b29c` | |
| `--secondary-foreground` | `#ffffff` | `#241b15` | |
| `--secondary-hover` | `#54463a` | `#d9c9b4` | |
| `--chrome` | `#241b15` | `#30251d` | |
| `--chrome-foreground` | `#f6ecd9` | `#f6ecd9` | |
| `--proven`, `--success`, `--ring` | `#17695c` | `#5fc2ae` | Verdigris: proven. Also the focus outline. |
| `--waiting` | `#7a5a0e` | `#e0b550` | Ochre as text or line: waiting. |
| `--warning` | `#e0b550` | `#e0b550` | Ochre as a fill. |
| `--refused`, `--destructive` | `#a8361f` | `#f08a6e` | Cherry: refused. |
| `--destructive-foreground` | `#ffffff` | `#241b15` | |
| `--success-subtle` / `--success-on-subtle` | `#d5e6d9` / `#0f4a41` | `#1c3a32` / `#9adccd` | |
| `--warning-subtle` / `--warning-on-subtle` | `#f2e2b4` / `#5a4208` | `#40321a` / `#ebcb7c` | |
| `--danger-subtle` / `--danger-on-subtle` | `#f6d9cb` / `#7a2413` | `#43231a` / `#f5b19e` | |

`--card-foreground`, `--popover-foreground`, `--accent-foreground` and `--brand-text` equal `--foreground`. The priority panel, the pop-up and the dock are espresso in light mode, so inside them the state colours take their dark values. On the priority panel and the pop-up `--input`, `--destructive` and `--destructive-foreground` take their dark values too, so a field or a button can stand on the fill. In dark mode both are cream, and all of these take their light values again.

**Light and dark.** The page is dark when `<html>` has the class `dark`. The choice is kept on this phone under `mwanyi.theme`: `light`, `dark` or `system`. Nothing stored means light. A script in the head of every page sets the class before the first paint ([src/lib/theme.ts](src/lib/theme.ts), [src/app/layout.tsx](src/app/layout.tsx)). The class `dark` on a part of a light page makes an espresso island (the dock). The class `light` on a part of a dark page makes a paper island: the public landing page carries it and stays light always. `color-scheme` follows the same classes, so the browser's own picker, caret and scroll bar match. The colour of the browser bar (`theme-color`) is espresso in both. No token value changed when dark was switched on (10 Dec 2026), so the table above is as it was. The full rules are under "Light and dark" in section 2.

### Type

| Token | Value | Weights loaded |
|-------|-------|----------------|
| `--font-display` | Big Shoulders Stencil, then Impact, Haettenschweiler, sans-serif | 700, 800, 900 |
| `--font-sans` | Schibsted Grotesk, then ui-sans-serif, system-ui, sans-serif | 400, 500, 600, 700 |
| `--font-mono` | Martian Mono, then ui-monospace, monospace | 400, 500, 700 |

`h1`, `h2` and `font-display` are weight 800, capitals, letter-spacing 0.005em. The body is 16 px on a line of 1.5. Sizes are not tokens: they are written on each element, and section 3 gives the steps and the sizes as built.

### Shape

| Token | Value | Use |
|-------|-------|-----|
| `--radius-sm` | 4 px | Tags. |
| `--radius-md` | 8 px | Buttons, fields, chips, a passing note. |
| `--radius-panel`, `--radius-lg` | 10 px, 12 px from 960 px wide | Panels and cards. |
| `--leaf` | 32 px 8 px 32 px 8 px, 48 px 10 px 48 px 10 px from 960 px wide | The one filled panel. |
| Pill, not a token | 999 px | The dock, the pill in it, the top chip. |
| Pop-up, not a token | 14 px | The menu and every pop-up (`.pop`). |

### Layout

| Name | Value | Use |
|------|-------|-----|
| `--breakpoint-sm` | 960 px | Where the wide drawing starts. Tailwind `sm:` means 960 px here. |
| `--top-space` | 64 px | Room each screen keeps for the top chip. |
| `--dock-space` | 76 px, 88 px from a window 640 px wide | Room each screen keeps for the dock. |
| `--fit` | 0.85 to 1.5 under 960 px, 0.75 to 1.3 from 960 px | The scale of the signed-in frame, set by `useFitScale`. See "Fit to the window". |
| `--dock-tap` | 44 px on the glass: `max(44px, 44px / --fit)` | The least width and height of a place in the dock. |

Spacing is not a token. Section 5 gives the scale.

### Motion

| Token | Value |
|-------|-------|
| `--ease` | `cubic-bezier(0.2, 0.7, 0.1, 1)` |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` |
| `--t-quick` | 120 ms |
| `--t-press` | 240 ms |
| `--t-spring` | 260 ms |
| `--t-move` | 480 ms |
| `--t-reveal` | 900 ms |

Section 7 says what each one is for, and lists the numbers that are not tokens.

## 1. Visual theme and atmosphere

Mwanyi Ai proves where coffee grew. The interface should feel like a record that can be trusted: flat paper surfaces, soft rounded cards, and numbers set like a ledger. Nothing glows. A few things overshoot once and then rest: a pressed control springing back, the dock turning, the stamp landing on a saved receipt (owner, 10 Dec 2026: a control should feel like a real button). In the app nothing loops; the public page may move more (see "The public page").

Four ideas carry the whole look:

1. **Stone, in coffee colours.** Grounds are paper (light) or espresso (dark). Corners are gently rounded, not pills: panels 12 px (10 px on phones), inputs, buttons and chips 8 px, tags 4 px. Only the dock, the pill of the current page inside it, the top chip, a cherry and the stamp on a saved receipt are fully round. There are no shadows. (The owner found full pills and 24 px cards "too much radius" on 8 Dec 2026.)
2. **Colour is evidence.** Colour appears only to state a fact: proven, waiting or refused. It is never decoration.
3. **Soft shapes.** The layout is rounded cards on a paper ground. Nothing leans and no corner is cut.
4. **The evidence is the ornament.** Nothing is drawn for decoration. What makes a screen rich is real data drawn large: a plot's true outline, one mark per receipt, the day's weight, a coordinate set like an inscription.

Clerks and field agents use the app outdoors on small Android phones, often offline. Light mode is the default for that reason. The public site alternates paper and espresso sections and never follows the dark choice. The importer's evidence page is not dark by itself: it follows the look kept on the phone that opens it, like every other page, so an importer who has chosen nothing sees it light. (This line said "The importer page uses dark mode" until 10 Dec 2026. That was never built.)

## 2. Colour palette and roles

### Neutrals

| Name | Hex | Role |
|------|-----|------|
| Espresso | `#241B15` | Ink on light. Ground in dark mode. The dock on a light page. |
| Roast | `#30251D` | Raised surface in dark mode. The dock on a dark page. Hairline in dark mode is `#4A3B2F`. |
| Paper | `#F2ECE0` | Ground in light mode (10 Dec 2026, see "The ground is paper" below). |
| Cream | `#F6ECD9` | Text in dark mode. Words on an ink fill. It was the light ground until 10 Dec 2026. |
| Milk | `#FFFAF2` | Raised surface and input fill in light mode. Hairline in light mode is `#D9C9B4`. |
| Sand | `#E7DFCF` on light, `#19120D` on dark | One shade under the ground. Gives a screen a third depth. Token `--stone`, Tailwind `bg-stone`. |
| Taupe | `#6B5A4B` on light, `#C4B29C` on dark | Labels and secondary text. |

### Evidence colours

| Name | On light | On dark | Meaning |
|------|----------|---------|---------|
| Verdigris | `#17695C` | `#5FC2AE` | Proven: mapped, screened, kept apart, sent. |
| Ochre | `#7A5A0E` | `#E0B550` | Waiting: not sent, not reviewed yet. |
| Cherry | `#A8361F` | `#F08A6E` | Refused: the system said no, and says why. |

Every text pair above measures at least 5.4 : 1 against its ground, and at least 4.8 : 1 on sand, as flat colour, before grain (worked out again on 10 Dec 2026 for paper; the figures are under "The ground is paper"). The three evidence colours were kept when the neutrals changed from limestone and basalt to cream and espresso, because clerks read a state by its colour first.

### Rules

- Ochre and cherry are evidence only. Never use them for decoration or emphasis.
- Verdigris is also the brand's one colour, because it is the leaves of the mark. Outside evidence it may appear in four places only: the leaves, the focus outline (and the outline of a marked row, which stands in for it), the tick on a saved receipt, and the stamp on a saved receipt. The stamp was added in the feel pass on 10 Dec 2026; whether a receipt that is saved but not yet sent may carry the proof colour is an open question in section 12. (The current navigation link had a verdigris underline until 10 Dec 2026. It is now the cream pill of the dial and carries no colour.)
- Never signal a state with colour alone. A state is always a word, a shape and a line style together (see State tags in section 4).
- The priority action on a screen is filled with ink, not with colour. A verdigris fill is allowed only on an action that proves something, such as "Issue pack".
- Aim for roughly 70 % ground, 26 % ink, 4 % evidence colour on any screen.
- **Tone before hue.** A screen uses three depths, not one: milk for the top chip and a centre panel that is not the priority, paper for the ground, sand for the top-left and bottom-right panels of a hub and for every second panel of a form. A proven panel carries a 9 % verdigris wash.

### The ground is paper (10 Dec 2026)

The light ground changed from cream `#f6ecd9` to paper `#f2ece0`, milk from `#fff8ec` to `#fffaf2`, and sand from `#ece0c9` to `#e7dfcf`. The owner found the yellow cream to be the colour every generated site uses. Paper is cooler and quieter, and the grain does the rest.

- Cream `#f6ecd9` stays as the text colour in dark mode and as the words on an ink fill.
- A faint paper grain now lies on every signed-in screen, not only on hubs (section 6). It never moves.
- The app's manifest uses paper as its background colour. The app icon and the share image still use cream; whether they follow is the owner's call (section 12).
- Where an older note in this file says "cream ground", read "paper ground".
- As flat colour, on paper: ink 14.4 : 1, taupe 5.6, verdigris 5.6, ochre 5.4, cherry 5.6. On milk: 16.3, 6.3, 6.3, 6.1, 6.3. On sand: 12.8, 5.0, 4.9, 4.8, 4.9. These are worked out from the hex values with the WCAG formula, not measured on a screen.
- Grain lowers these a little. How much has not been measured (section 12).

Use the Tailwind names that map to the tokens: `bg-background`, `text-foreground`, `bg-card`, `border-border`, `text-muted-foreground`, `text-proven`, `text-waiting`, `text-refused`, `bg-success-subtle`, and so on. Do not write hex values in components.

### Light and dark

Built 10 Dec 2026 from the code, with no browser. No person has seen a dark screen yet (section 12). Code: [src/lib/theme.ts](src/lib/theme.ts), [src/components/theme.tsx](src/components/theme.tsx), [src/app/layout.tsx](src/app/layout.tsx), [src/app/tokens.css](src/app/tokens.css).

- **Three choices** (owner, 10 Dec 2026): "Light", "Dark", "Same as this phone". The only place to choose is Settings, under Look. The menu has no quick switch.
- **Light is the default.** A phone that has chosen nothing is light, whatever the phone itself is set to. A stored word this version does not know is light too.
- **Kept per phone, not per person.** `localStorage`, key `mwanyi.theme`, value `light`, `dark` or `system`. Signing out does not clear it, so the sign-in page and the PIN lock follow it too. If the phone refuses to store the choice, it holds until the page is closed.
- **One rule.** `resolveTheme(choice, systemIsDark)` in `src/lib/theme.ts`: "system" follows the phone, the other two are what they say. It is tested (`src/lib/lib.test.ts`, "light and dark").
- **How it is applied.** The page is dark when `<html>` has the class `dark`. Three things set the class, and all follow the one rule:
  - A short script in the `<head>` of every page (`THEME_SCRIPT`), which runs before the first paint. It is written by hand, and a test runs it against every stored value to check that it agrees with `resolveTheme`. If storage cannot be read, it does nothing and the page stays light.
  - `ThemeKeeper`, first in `<body>`, once React runs. It sets the class again and then follows a choice made in Settings, a choice made in another tab, and the phone itself going dark or light while the choice is "Same as this phone".
  - `setThemeChoice`, when the person chooses.
- `<html>` carries `suppressHydrationWarning`, because the script changes its class before React reads it. The layout reads no cookie, so pages stay static.
- **Tokens.** Light values are on `:root` and `.light`. Dark values are on `.dark`. Shape and motion tokens are in a second `:root` block and do not change. `color-scheme` follows the same classes.
- **Islands.** `.dark` on a part of a light page makes an espresso island. `.light` on a part of a dark page makes a paper island.
- **The public landing page stays light always** (owner, 10 Dec 2026). Its root is `lp-page light`, and `.lp-page` sets its own paper ground and ink text. `html:has(.lp-page)` sets the paper colour and `color-scheme: light` on `<html>`, for the overscroll and the page scroll bar. That is one hex in `landing.css`, because `<html>` holds the dark tokens on a dark phone.
- **Every other page follows the choice:** all signed-in screens, sign-in, the PIN lock, the error page, not found, credits, the evidence share page and the public frame of Prices. They use tokens only.
- **The dock on a dark ground.** On a light page the dock is espresso. On a dark page the ground is the same espresso, so the dock takes the roast fill (`--card`) and a hairline (`--border`), like the top chip (`html.dark .dock`). The hairline is an outline drawn 1 px inside the edge, not a border, so the dock keeps its size and the dial's measured places do not move. Worked out, not seen: dock on ground 1.13 : 1, hairline on ground 1.58, words on the dock 12.7.
- **The pop-up and the priority panel in dark.** Both are filled with `--primary`. That is espresso on a light page and cream on a dark page. So in dark the menu and every pop-up are a cream sheet with ink words, and the priority panel is a cream leaf. Inside them the state colours, `--input`, `--destructive` and `--destructive-foreground` take their light values again. The hover of a priority panel that is a link is named in the same rule (it took the wrong colours before). Whether the pop-up in dark should be cream or roast is the owner's call (section 12).
- **Do not put `Chips` inside a pop-up or a priority panel.** `--foreground` and `--background` are not rebound there, so a chosen chip would be ink on ink in light. Settings keeps its chips on the plain centre.
- **Grain in dark.** A cream noise tile lightens the ground at 12 % (section 6).
- **The browser bar** (`theme-color`) stays espresso in both. The launch screen the phone draws for the installed app stays paper: it comes from the manifest and cannot follow the choice.
- **Do not use the Tailwind `dark:` variant.** None is used. It would also match inside the light island of the landing page on a dark phone.
- **Old cached pages** have no head script. On those, a dark phone shows paper for a moment, then `ThemeKeeper` turns it dark. This ends when the page is fetched again.
- Contrast in dark, worked out from the hex values and not seen: text on ground 14.4 : 1, taupe 8.2 on ground and 7.2 on roast, cherry on roast 6.1. On the cream pop-up: ink 14.4, taupe 5.6, verdigris 5.6, ochre 5.4, cherry 5.6. Card on ground is 1.13 and sand on ground 1.10, the same steps as in light.

## 3. Typography

| Role | Family | Tailwind | Use |
|------|--------|----------|-----|
| Display | Big Shoulders Stencil, 800 (900 in the logo) | `font-display` | One line per screen, large. Never below 28 px. Always in capitals: `h1`, `h2` and `font-display` set them in CSS, so write the words in sentence case. Also the one large figure on a home screen. Chosen by the owner on 8 Dec 2026 ("font E"): stencil letters, like the marks painted on a coffee sack. |
| Reading and controls | Schibsted Grotesk, 400 to 700 | `font-sans` | Body text, buttons, labels above fields, navigation. |
| Numbers and codes | Martian Mono, 400/500/700 | `font-mono` | Every weight, price, receipt code, lot code, coordinate and date stamp. |

All three load with the `latin-ext` subset, which carries the Luganda eng (ŋ, Ŋ).

| Step | Size / line height | Family |
|------|--------------------|--------|
| Display | 96 / 0.95 | Display |
| Title | 48 / 1.0 | Display |
| Heading | 28 / 1.1 | Display |
| Body | 16 / 1.5 (the consent text read aloud is 17 / 1.45) | Sans |
| Small | 14 / 1.4 | Sans |
| Figure | 44 to 68 / 1.0, one per screen | Mono |
| Label | 12, capitals, letter-spacing 0.08em | Mono |

Sizes are not tokens. As built on 10 Dec 2026, where a reader will look for them:

| Thing | Size | Where |
|-------|------|-------|
| Label above a panel | 12 px mono, weight 500, capitals, 0.08em, taupe | `Label`, `components/hub.tsx` |
| State tag | 12 px mono, weight 500, capitals, 0.06em, 28 px tall, 4 px radius | `StateTag`, `components/hub.tsx` |
| Details line of a row | 12 px mono, capitals, 0.06em, taupe | Lots |
| Button | 16 px, weight 500 | `Button`, `components/ui.tsx` |
| Chip | 15 px | `Chips` |
| Filter chip | 14 px, its count 13 px mono at 75 % strength | `CountChips` |
| Top chip | 13 px, weight 500; initials 11 px mono | `TopChip` |
| Passing note | 14 px, weight 500 | `components/notes.tsx` |
| Receipt code | 44 px mono; from 960 px wide between 56 and 104 px, following the window | Buy, the saved receipt |
| Stamp | SAVED 11 px mono, 0.14em; the date 10 px mono | Buy, the saved receipt |

**Scale.** Every screen has one thing that is very large: the display line, the receipt code, or the day's figure. Everything else stays small. A screen where everything is medium is wrong.

Numbers always use tabular figures so columns line up and a wrong digit is visible. Add the `num` class where the mono family is not already applied.

## 4. Components

### The logo

**The M is the mark (11 Dec 2026).** The mark is not a picture beside the name: it is the first letter of the name. The M of Mwanyi, as the display stencil cuts it at weight 900, is split along its stencil cuts. Its heart (the two arms and the V) is verdigris; its two legs take the text colour. The rest of the name, "wanyi Ai", follows in the text colour. The owner asked for the mark to be part of the wordmark, never separate, after the owner's own app Phronesis, where the O of the name is the mark. The owner chose this cut over a redrawn "stamp M" and over every earlier mark.

- The whole lockup is drawn from the font's outlines, with the font's own spacing (`src/components/logo-paths.ts`), so it never waits for the font and the M sits in the word exactly. Big Shoulders Stencil is under the SIL Open Font License 1.1, which allows this.
- `Logo` is the lockup: use it wherever the product names itself. `Mark` is the M alone: the app icon, the favicon, and the Assistant's mark inside its four corners.
- Verdigris is the only colour in the logo, and it stays on the heart. On espresso the legs and the name turn cream; the heart takes the dark theme's verdigris.
- Earlier marks are retired: the hand-drawn seed, and the Phosphor plant icon (8 to 11 Dec 2026), which other products also use and could not be registered.
- Smallest sizes: the M alone 16 px tall, the lockup 96 px wide.
- Keep clear space of half the M's width on every side. Never box, outline, recolour or rotate it, and never set the name in live text beside a separate M.
- In the navigation the mark is no longer drawn (owner, 10 Dec 2026): home is a house icon with the word "Home". The page you are on takes the one filled pill, in the middle. The dock around it is a pill too. Apart from the top chip, nothing else is.

### Navigation

Navigation is a dock at the bottom centre of every signed-in screen, under the thumb.

- The dock is an espresso pill on a light page. On a dark page the ground is the same espresso, so there the dock is roast with a hairline, like the top chip. It is 560 px wide at most. It floats over the foot of the page and does not take a row of its own: every screen keeps `--dock-space` clear at its end (76 px, 88 px from a window 640 px wide), so nothing is ever hidden behind it. On a phone it keeps 8 px from the sides of the window.
- **The dock is a dial** (owner, 10 Dec 2026; built the same day). It has five places: two links, home, two links, so there are never more than four destinations besides home. A role with more keeps the rest in the menu behind the top chip. The page you are on sits in the middle, in a cream pill, in bold. The other places keep their order around it, as on a ring: the ring never changes its order, it only turns.
- **Icons (owner, 10 Dec 2026, merged with the dial the same day).** Under 1024 px each place is a Lucide icon at 20 px (`NAV_ICON` in `components/app-shell.tsx`), and its name opens beside it on hover or keyboard focus (220 ms, at once with reduced motion). The place in the middle keeps its name open, which is how a touch screen shows where you are. From 1024 px the icons go and every name shows as a word. A shut name is still in the page, so a screen reader always hears it.
- **Home.** A house icon and the word "Home". It is filled only when it is the middle. A page that is not in the dock leaves home in the middle, and then nothing is marked as the current page.
- **The turn.** Choosing a place turns the dial once, the shorter way round, so no place moves more than two places. Every place slides to its new spot in 480 ms (`--t-move`) with `--ease-spring` (owner, 10 Dec 2026: at 260 ms the turn was over before it was seen). A place that leaves one end does not cross the dock: it fades in at the other end from behind the dock's edge, which clips it. A second press during a turn starts the new turn from where the places are. With reduced motion nothing is animated: the dial has simply changed.
- **Why the turn is animated by hand, not with Motion's layout animation** (the roadmap named Motion; this was decided while building). The signed-in frame is scaled with CSS `zoom` (`.fit`). Motion measures with `getBoundingClientRect`, which zoom scales, and then moves things in the frame's own px, which zoom does not. Every place would start too far out by the factor `--fit`, about half as far again on a tablet. So `Dock` reads each place's centre from `offsetLeft` before and after, and plays the difference as a transform with the browser's own `element.animate`. Both are in the frame's own px, so they agree at any scale. The duration and the easing are read from the tokens, not written again.
- **The links never change place in the document,** only on the screen (CSS `order`). So the pressed link keeps the focus through the turn. Tab and a screen reader follow the order on the screen where the browser knows `reading-flow: flex-visual` (Chromium); elsewhere they follow the document, which is the ring from its start. `reading-flow` is set on the `nav` itself, because the CSS build drops a property it does not know.
- **Across Prices.** Prices sits outside the signed-in group of pages and mounts a shell of its own, so going there or back makes a new dock. Where the dial last stood is kept outside React, so the new dock still turns from the old places and the link that was pressed gets its focus back.
- The current page is told by the pill and the bold word, never by colour. There is no underline. `aria-current="page"` is set only on a real current page.
- Every place is at least 44 px under the finger after the frame is scaled (`--dock-tap`). The four places round the middle share the room equally, so the pill sits in the true centre; a short word gets a place a finger wide. In a window 340 px wide or less the gaps between places drop to 1 px, so every place keeps its 44 px.
- A dock link is a plain link (`next/link`), so the leave guard covers it with nothing added (see "Leaving a half-filled form"). A dock item that ever navigates without a link must call `askToLeave` first.
- The rules are in `src/lib/dial.ts` and are tested (`src/lib/lib.test.ts`, "the dock as a dial"). The drawing is `Dock` in `components/app-shell.tsx`. The styles are the block "The dock: a dial of icons that open into their names" in `globals.css`. During a turn the names open and shut at once (`data-turning`), so the places are measured one time.
- No blur, no glow and no shadow on the dock. It must read in sunlight.
- **The top is one floating chip, not a bar** (9 Dec 2026: the owner found the full-width strip "generic"; 10 Dec: the two corner chips became one). No line runs across the screen and the top-left corner is open ground.
  - **What it shows:** the person's initials in an ink circle, with the sync state as a small dot on the circle, then the state in a word ("All sent", "3 waiting", "1 sent back", "No network", "Sign in to send", "Nothing waiting", "Checking", and for a demo sign-in "Demo. Nothing is sent."). "All sent" is said only when the outbox is empty and a sync has finished on this phone at least once. An empty outbox on a phone where none has finished says "Nothing waiting", in no colour, and the menu adds "It has not brought down the records from the server yet." It does not say the server was never reached: a send can go through before the first read of the server does. A screen reader hears the word on the chip as well as the whole sentence. The chip and the menu take their words from one rule (`src/lib/sync-state.ts`, tested), so they cannot disagree. From 1024 px wide the person's name follows. Then, after a thin divider, where and when (10 Dec 2026): the name of the organisation, from 768 px wide and cut with an ellipsis at 10rem, and the local time, 24 hour, changing on the minute and never counting seconds. Space and the divider set them apart, never a dot. When the server has left notes to read, a count sits at the end in a dashed ochre ring. Colour never works alone: the dot has a shape and the word says it.
  - **What it opens:** the menu, a sheet that takes the centre like every pop-up (`Menu` in `components/app-shell.tsx`, rebuilt 10 Dec 2026). It holds, in this order:
    1. **On this phone.** The whole sentence about the records here, with its state shape. Under it, only when true: "Last reached the server at 14:02." (the day is named when it was not today), and why the last try did not work. For records the server sent back: one line of advice, then up to three of them with the server's reason, then "And N more." Then one button when a press can send something: "Send now", or "Send again" when any were sent back. The answer to the press is a line under the button ("Sent. All sent.", "Not sent." and why), because the open menu covers a passing note. The button stays while a press is being answered. When it then leaves because nothing is left to send, the focus goes to the answer. A session that ran out shows the link "Sign in again" and no button (the link is `/login?again=1`, see Settings). A demo sign-in shows "Demo. Nothing is sent." and no button, and the phone makes no call to a server.
    2. **Notes from the server,** when there are any. Each has "Dismiss". More than one adds "Dismiss all".
    3. **The person.** The co-op as a label, the name large, the role in plain words ("Buying agent", not a code).
    4. **Links.** "Settings" first, then the pages of this role that do not fit the dock. All are plain links, so the leave guard covers them.
    5. **"Sign out".** With records still on this phone it asks first (see Settings, Sign out).
    6. **"Close the menu",** a plain link, last.
  - The menu holds no switch. The sound switch and the look of the app are in Settings (the sound switch was a row here until 10 Dec 2026). There is no quick light and dark switch in the menu (owner, 10 Dec 2026).
  - When the menu opens, the focus goes to the sheet itself, not to its first control, so it always opens at its top whatever the state. A press on the dimmed ground closes it. A press on the sheet's own padding does not: the padding is on an inner wrapper (`.pop-in`).
  - The chip is a pill: milk fill, hairline border, 13 px words, at least 48 px tall so it stays above 44 px after the frame is scaled down on a small phone, and never wider than 20rem or the window less 24 px. No shadow and no blur.
  - It floats over the top of the screen (`TopChip`, `.top-chip`, in `components/app-shell.tsx`). Each screen leaves room for it with `--top-space` (64 px, in `globals.css`), so it never covers a heading or a field.
- The public site has no dock. Its navigation is one floating milk bar at the top (see "The public page").

### Images

A photograph is cut by its shape or cut out, never boxed. Revised 9 December 2026: the owner asked for photos cropped into circles, strips and other cuts, after seven Framer templates (section 11), to add to the page rather than replace or cover what is there. A photo replaces something only where the two would clash.

- No card, no frame and no shadow around an image. The shape is the cut: a circle, vertical strips, or the object alone on the ground.

**What the photos show (approved by the owner, 11 Dec 2026).** The buyers and exporters who come first want proof that a bag goes back to a plot. The first photo set (14, mostly red cherry on a branch and cupped hands) shows the farm but not the record, and reads like a roaster selling origin. New photos follow these rules; the current ones stay until better ones replace them.

1. **Show the record being made, not only the farm.** Each photo matches a step the app records: the plot (a hillside garden, Robusta under bananas, a boundary being walked); the buying post (a sack on the scale, a moisture meter in a hand); the receipt (a phone in a hand beside the scale); the lot (jute sacks stacked, stencilled with lot codes, which ties to the stencil logo); drying (whole cherry, "kiboko", on tarps or raised beds); the store and the truck leaving.
2. **Mostly Robusta.** Uganda grows far more Robusta than Arabica: dense clusters on the branch, dried whole, then hulled. Neat red cherry on a branch is mostly Arabica; use it only where Arabica is named (Elgon, Rwenzori). An exporter notices the difference.
3. **People with dignity.** Skilled work, never hardship as a hook. The rule on people below (hands, arms and backs; no faces) stays.
4. **Where photos come from, best first:** our own photos at the pilot cooperative, taken with written consent asked in the person's own language (a phone camera is enough); Wikimedia Commons photos from Uganda (credited on `/credits`); Unsplash or Pexels photos taken in Uganda. Never AI-made images: readers trust a company less once they know an image is generated. Never Pinterest or any image without a known source and licence.
5. **One look.** Warm, paper-toned colour, so a set from many sources sits together; cut-outs and shaped crops as above. Free satellite imagery is too coarse to show a smallholder's plot; a drone photo of hillside plots shows it better (with the flying permission Uganda requires).

Sources for this, read 11 Dec 2026: Nielsen Norman Group on AI-made images and trust; Oxfam Global Ethical Content Guidelines; UCDA and CIRAD on Ugandan Robusta and drying; EFI and Fairtrade on EUDR plot geolocation.

- One photo per screen at most (the harvest ring is one set), and only in room the screen already has. Where there is no room (phones, short windows) the photo is left out, never squeezed in.
- A photo with its ground removed is a true cut-out with its own soft edge (made by `scripts/photos/`, proofed on paper and on espresso). `mix-blend-mode: multiply` is no longer used: the last photo that needed it left the page on 10 Dec 2026.
- Real coffee: cherry on the branch, a farm on a hillside, cherry being picked. No café scenes, no cups, no floating beans and no images with a watermark or a checkerboard baked in.
- Files are made, never hand-placed (10 Dec 2026). `photos/exports.json` names each shipped photo, its source in `photos/masters/` or `photos/cutouts/`, its crop and its widths; `npm run photos` writes the WebP files to `public/images/p/` with a hash of their bytes in the name, and writes `src/lib/photos.gen.ts`. A screen uses `<Photo id="..." sizes="...">` (`components/photo.tsx`), which is a plain `<img>` with the real width, height and `srcset`: the Worker has no image optimiser, and nobody types a file name or a size by hand. `npm run photos:check` fails if a file, the list or the register is out of step. The five older files in `public/images/` (four on the harvest ring, the sunrise) have no master and stay as they are.
- Delivery: hashed photo names are cached for a year (`public/_headers`), and the service worker keeps them in a cache of their own that a new version of the app does not empty. The photos the app's own screens use are stored when the app installs, so they show with no network.
- Field home has no photo: the branch drawing is the picture there.
- On the public page now (10 Dec 2026, every one a photograph from `photos/register.json`): a heap of picked cherry under the branch on the first screen (`.lp-hero-burst`, a cut-out, wide windows); on Questions a coffee seedling standing at the left (`.lp-faq-seedling`, a cut-out) and a branch of Ugandan cherry hanging from the top at the right edge (`.lp-faq-branch`, a cut-out), both on wide windows only; ripe cherry in a farmer's cupped hands in a circle in the foot (`.lp-foot-photo`). In the app: the hills near Sipi Falls cut on a slant into the Prices panel from 960 px, a circle on a tall phone, and left out on a tablet and on a phone under 740 px tall, where the panel has no room for it (`.panel-photo`).
- A screen with nothing on it yet may carry one small circle (`.empty-photo`, 112 px, no ring): the cupped hands on Farmers while no farmer is on the phone, a cluster of cherry on Office home when nothing waits for review. It is left out on a short window and on a tablet's short centre panel, and it goes as soon as there is something to show. Built 10 Dec 2026 on the owner's word that photos go everywhere; the owner has not yet seen these two.
- The PIN lock (redone 11 Dec 2026, the owner chose it from three drafts: the old one was too plain). The hills near Sipi Falls cut into five vertical strips, the even ones lifted, on the left 44% of a wide window; on a phone a band 168 px tall across the top, the even strips stopping short, left out on a phone under 640 px tall where the keyboard needs the room. On the right: the lockup, the person and the co-op, "Welcome back. Enter your PIN", six boxes that show how many digits are typed (one unseen input lies over them, so the phone's number keyboard, paste and autofill work), Unlock, Sign out, and under it the sync state in a word and when this phone last reached the server. A wrong PIN turns the boxes dashed in the refused colour and shakes them once.
- The harvest wheel (`#harvest`, `components/landing/wheel.tsx`), after "Four hands": five photos from garden to drying bed turn along a great arc as the page scrolls, each hanging from the rim by a cherry; the one at the crown stands full size and its line is written out beside the count. Phones and tablets get the same photos as a swipe row on a twig. Four are Uganda photos under the free Unsplash licence (Kia Sheikhy in Ibanda, starkie_pics), credited under the wheel.
- The harvest ring replaced the arc on 10 Dec 2026 (the owner liked the wheel and asked for a different style of it): the photo of the moment fills a large circle, the other four sit in small circles on a hairline ring that turns one fifth per photo, and a cherry at the top marks where the next arrives. Words on the left on wide windows, above the ring on phones. The first photo is now coffee under bananas in a Ugandan garden (Kateregga1, CC BY-SA 4.0, cropped); the other four are unchanged. Each line beside the ring says only what its photo shows.
- Story carries no photo (owner, 10 Dec 2026: a photo circle behind each record, then a sideways road of photo stops, were both turned down, "even the images"; so was a desk of papers tied by a red thread).
- Rules (redone 10 Dec 2026): one screen on espresso. First light over hills, cut as an arch (the sun's shape, straight foot for the horizon), beside the four rules in a ruled list with the figures in sunrise amber. The arch goes on top on phones.
- Photos need not be coffee itself (owner, 10 Dec 2026): a sunrise, as long as it fits where it sits. The sunrise is from Unsplash, free licence: Ravi Sharma (Nepal: it carries no place name on the page). No photo is used twice on the page.
- People in photos are Black African, and faces are left out: hands, arms and backs only.
- A cut-out (a photo with its ground removed) gets no frame or margin: it may run off the window's edge.
- Rights (settled 10 Dec 2026): the six Pinterest images are gone from the site and from `public/images/`. Every photograph now has a known source and licence. Eleven of the fourteen approved photographs are CC BY or CC BY-SA, so the site carries a credits page (`/credits`, linked from the foot), written from the register by the export script: title, author, source, licence and what was changed. A CC BY-SA photo is shipped as its own file and is never flattened into one image with the logo, a drawing or another photo.
- The record of every photograph is `photos/register.json`: source page, author, licence, the by-eye checks (no face, a real photograph, not mirrored), limits on how it may be cropped, and every file made from it. Read `photos/README.md` before adding one.
- In the app a cut-out appears only on a home screen. Form screens such as Buy have none. (The small circles for empty screens are window photos, not cut-outs.)
- On the public site one cut-out carries the scroll story: it stays in place while the stages change around it.
- Every cut-out has alt text that names the object, or empty alt text when it only decorates.

### Panels

A screen is a stage and a branch, not a grid of cards (rebuilt 8 Dec 2026). The main panel (`centre`) lies directly on the paper ground and takes the room: full width, top of the screen. Under it runs one branch, and the four other panels hang from it in a row (two to a twig on phones). Each hanging panel has a cherry on the branch and a verdigris leaf beside it. The cherry carries the state: hollow ink is plain, filled verdigris is proven, hollow ochre is waiting, filled cherry red is refused, and a word always says the same thing. The one filled shape on a screen is the priority panel, drawn as a leaf (`--leaf`: two corners fuller, two tight). Cards remain only for a form sheet, an alert and a pop-up. Panels carry no number and no arrow. The rules live in the `.hub` block of `src/app/globals.css`.

**The Assistant is a conversation, not a hub** (`src/app/(app)/planting/page.tsx`, was "Plants", redone 10 Dec 2026 from the owner's approved mock). The page uses the whole width (owner, 10 Dec 2026: not smashed in the centre): the stencil title stands in the top left corner, level with the top chip, with "Advice and estimates for the farm, never orders" under it; the English / Luganda switch for the answer language sits top centre from 1024 px wide, and below the top chip at the right on narrower screens; the conversation and the ask bar run wide, with side room that grows with the window. Answers keep a readable line (820 px at most, your messages 620 px).
- You ask in words or show it a photo. Your words are an ink bubble on the right; your photo a rounded thumbnail with its time and Sent or Waiting.
- Its answers hang from a stem, a hairline down the left, each under the Assistant's mark (the logo's M inside four corners, `AssistantMark`). An answer is a milk card with a **dotted ink edge**: dotted means an AI estimate or advice, beside solid (proven) and dashed (waiting). Estimates are never verdigris. Each carries its tag (Estimate, Advice) and a last line sending the reader to the agronomist. A check with no answer yet shows three still dots and "Answers when this phone has network".
- The conversation scrolls in its own space with no scroll bar, fading at both edges so nothing is cut by the title or the ask bar. When the reader is not at the newest message, a round arrow above the ask bar takes them there.
- The ask bar is one milk bar with an ink hairline: quick starts on top (Check a plant opens the camera; the others fill the field), then camera, field and send. It always ends clear of the navigation.
- Written questions are kept on this phone until the server can answer them; the Assistant says so in its reply.

**Field home and sign-in are open scenes, not hubs.** Field home (`src/app/(app)/field/page.tsx`): the day's kilos stand on the ground in the number face, very large; the branch drawing crosses the page; Farmers, Assistant, Prices and (on a wide window) the sync state hang on it as solid tags at its knots of cherries; Buy coffee is the one filled shape. Sign-in (`src/app/login/page.tsx`): the branch across the page, the headline on the ground, and each step as one line that holds the field and its action; three cherries count the steps.

**No clashes.** A drawing never runs through words. Anything placed over a drawing is a solid tag. A drawing may come near a headline but must not touch its letters. Check every screen at 375, 768 and 1280 px.

**Motion library.** Open scenes use Motion (`motion/react`, added 8 Dec 2026) inside `<MotionConfig reducedMotion="user">`: things spring in once, one after another, and answer hover and press. Under 300 ms, never looping, never on the Buy form. Motion is not used inside the scaled frame for anything that must be measured: the dock turns by hand for that reason (see Navigation).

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
- Focus: 2 px verdigris outline, 2 px offset, on every interactive element. A panel draws it 8 px inside its edge and a marked row 2 px inside, because their box cuts off what lies outside it.
- A button never uses the `disabled` attribute: it is marked `aria-disabled`, keeps its place and its focus, and a press on it does nothing (`Button`, `components/ui.tsx`).
- **44 px on the glass.** The signed-in frame is scaled to fit the window, down to 0.85 on a small phone, where a control drawn 48 px tall would measure under 41. A control that must stay a finger wide uses `.min-tap`: `min-height: max(48px, 44px / --fit)`. The dock does the same with `--dock-tap`. Built on the leave question, the sign-out question, the rows of the farmer list, and the rows and plain links of Settings; not yet on every control (section 12). The three chips of Look are drawn 44 px and use `.min-tap-chip`, the same sum from 44 px.
- How a button answers a press is in section 7, "Press".

### Fields and choices

- Labels sit above the field, never inside it.
- Inputs are 48 px tall with an ink hairline and a milk fill. Numbers are typed in the mono face.
- Choices with four options or fewer are chips, not dropdowns. Chips have an 8 px radius and are 44 px tall. The selected chip is filled with ink. An unselected chip has a quiet-text border, dark enough to see in sunlight.
- **Dropdowns** (five choices or more; 11 Dec 2026). Every `select` draws the app's chevron (`--chevron` in `tokens.css`, ink in light, cream in dark) instead of the browser's, with room on the right so a long name ends in an ellipsis. A prompt such as "Choose" is a disabled first option: shown, never picked again. On a phone the list that opens is the phone's own picker, which is large and works with one thumb. With a mouse, where the browser allows it (`appearance: base-select`), the open list is drawn in the app's look: a milk sheet with an ink edge, 44 px rows, a muted row under the pointer, the chosen row in bold and ticked, and the chevron turns over. Rules: `globals.css`, "Dropdowns".
- An error appears under its own field, in cherry with a dashed border on the field. Focus moves to the first field that needs fixing. A short refused panel beside the save action says how many fields are marked.
- **An error never empties a field** (feel pass step 9, 10 Dec 2026). A save that is refused, or that fails on the phone, leaves every value as it was typed and says so in a refused panel beside Save: on Buy "The receipt was not saved. Try again. If it keeps failing, the phone may be out of storage.", and the same sentence for a farmer on Register. On Register, Save or Enter in the middle of a plot capture is refused with "Finish the plot capture, or stop it, before you save.", so a walked boundary is never thrown away by a stray Enter.
- When a value is usually the same as another (net weight and gross weight), fill it in and let the clerk change it.
- A term the clerk may not know (FAQ, kiboko, EU segregated) gets one plain sentence under the control.

### A field that searches a list (the farmer field on Buy)

Built 10 Dec 2026 (feel pass step 8) by hand, with no new package: the WAI-ARIA 1.2 pattern of an editable combobox with a list, where a row is taken only when the person takes it. The rules are in `src/lib/combobox.ts` and are tested; the field is in `app/(app)/intake/page.tsx`.

- **The list lies in the page under the field.** It is not a floating box. It scrolls in itself. On a phone it shows three and a half rows (the half row says there is more); on a tablet and a wide window it takes the room the panel has, and never less than a row and a half.
- **The focus stays in the field,** so the phone keyboard stays open. A press on a row does not take the focus away.
- **What is searched.** A name needs two letters. A phone number needs three digits and may be typed the way people say it: a leading 0, spaces and dashes are ignored. Every farmer on the phone is searched at once, with no network and no wait. At most five rows are shown.
- **Keys.** Arrow down and arrow up mark a row and wrap round at the ends. Home and End jump to the first and last row once a row is marked; with none marked they move the caret as in any field. Enter takes the marked row, or the only row when there is just one. Escape closes the list; a second Escape empties the field. Alt with arrow down opens the list again, Alt with arrow up closes it. Tab leaves as usual.
- **The marked row** takes a fill (`--accent`) and the focus outline drawn 2 px inside it, never colour alone. A row is at least 44 px on the glass (`.min-tap`), with a hairline under it, the name in semibold and the phone number in the number face.
- **A status line tells a screen reader the count** when the list changes: "1 farmer found.", "4 farmers found.". It is shown to everyone only when the list was cut: "12 farmers match. The first 5 are shown. Type more to shorten the list."
- **Nothing found** is said only once enough is typed to search: "No farmer with that name or number on this phone.", with "Register them now" under it.
- Rows settle as the list changes (section 7), and a row answers a press like any control.
- Use this pattern for any field that searches a list. Do not add a combobox package for it.

### State tags

| State | Shape | Line | Colour |
|-------|-------|------|--------|
| Proven (EU segregated, mapped, sent) | Filled dot | Solid | Verdigris |
| Waiting (needs review, waiting to send) | Open dot | Dashed | Ochre |
| Refused | Cross | Dashed | Cherry |
| Conventional | Square | Solid | Quiet text |

"Conventional" is neutral on purpose. Conventional coffee is not an error.

### Lists

A list is rows on the open ground inside its own panel. Only the list scrolls, never the page. Built in the feel pass (steps 3 and 6, 10 Dec 2026).

- **Rows.** At least 56 px tall, with a hairline under each and no card. The name or the code comes first and is the heaviest thing in the row. State tags and figures sit at the right and wrap under the name on a phone.
- **The details line.** One quiet line under the code says what the row is: 12 px, number face, capitals, letter-spacing 0.06em, taupe. Its facts are set apart by space, never by a dot or a bar. On Lots it reads stage, form, status. It wraps and is never cut short. Farmers has no such line yet: its second line is the phone number at 14 px in the number face (section 12).
- **Filters with counts** (`CountChips`, `components/ui.tsx`). A row of chips above the list. Each chip carries its word at 14 px and, in the number face at 13 px, how many rows it keeps, so the reader sees the shape of the list before pressing anything. The chosen chip is ink, as in every chip, and says so to a screen reader (`aria-pressed`). Four filters at most. Farmers: All, Not sent, No plot, EU ready. Lots: All, Open, Closed, Shipped.
- **What a count counts.** The rows the list can show now. On Farmers that is the search result, so the counts change as the clerk types; on Lots it is every lot.
- **Shape and width, as built.** The chips are 44 px tall, drawn as full pills, and never wrap: on a narrow phone the row slides sideways under the finger and shows no bar. Both are against the chip rule above (8 px, and nothing hidden) and are open in section 12.
- **When a filter keeps nothing,** the line under the list says so and names the way back: "No farmer here with this filter. Press All to see everyone."
- **Settling.** Rows settle into place instead of jumping (`useSettle`): 160 ms. See section 7.
- **Exact verbs.** A button says what it does to what: "Load the lots again", "Remove this photo", "Stop walking, keep nothing", "Close the menu". Never "OK", "Retry" or "Cancel" alone.
- **Built on:** Farmers, Lots, the two lists inside a lot (issued packs, receipts to add), the queue on Today, and Farmers found on Buy.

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

- **Receipt:** see "The saved receipt" below. (This line said "milk card with an ink border" until 10 Dec 2026. As built, the receipt is the centre of a hub and has no card.)
- **Lineage:** four cards in a row, left to right: farm receipts, collection batches, dry mill lots, export lot. A step that needs checking is an attention panel.
- **GPS accuracy bar:** a track with marks at 10 m (warn) and 20 m (refuse). A shorter bar is better.
- **Notes come at three levels, each in one place** (`components/notes.tsx`):
  - **Passing** ("Sent", "Published for today"): a milk card with a state shape drops from under the top chip, stays four seconds and goes. A new one takes its place; they never stack and never cover a button. Call `note()`; it also says the words to a screen reader.
  - **Needs reading** (the server renumbered a receipt, merged a farmer): kept in the sheet's notes list, with a count on the top chip, until dismissed. Its arrival drops once as a passing note. Nothing is pinned across the top of a screen.
  - **Blocking** (a save refused, a wrong PIN): stays on the screen, on the control that was refused, with the shake and the refused panel. It never goes away on a timer.
- **Pop-up:** not a floating box. It takes the centre panel while the other panels dim. One safe button and one plain link. As built (`.pop`): an espresso panel on a light page and a cream panel on a dark page, 14 px radius, over the ground dimmed to 30 %. It is 640 px wide at most and never wider than 92 % of the window, or taller than 86 % of it. Both limits are divided by `--fit`, because the pop-up is drawn inside the scaled frame (10 Dec 2026: before that an upright tablet drew it wider than its window). The safe button has the focus; the menu is the one pop-up where the sheet itself has it. Escape and a press on the dimmed ground both mean the safe choice. A field, a field error or a destructive button may stand in a pop-up or on a priority panel. `Chips` may not (section 2, "Light and dark").
- **Seal:** a verdigris ring around the mark with the issue date and checksum. Shown only on an issued evidence pack.
- **Loading:** grey blocks that hold the panel's final size, so nothing jumps.

### The saved receipt

Saving a receipt is the win of the buy, and the screen says so once (feel pass step 4, 10 Dec 2026; `app/(app)/intake/page.tsx`, `src/lib/stamp.ts`, the block "The saved receipt" in `globals.css`).

- The receipt takes the centre of the screen on the open ground, with no card and no border. The receipt code is the largest thing on it, in the number face. A dashed ink line separates the amount paid.
- **Before it:** the check draws on the Save button and is held for 480 ms, so it is seen. Then the receipt takes the screen.
- **It prints.** The slip comes out of a slot from the top: it is uncovered from its top edge down while it drops 18 px, in `--t-move` (480 ms) with `--ease` (`.rc-print`). The small tick beside "Saved on this phone" draws in `--t-press` after a wait of 150 ms.
- **Then it is stamped.** A round stamp lands in the top right corner of the centre panel: 76 px across, 18 px in from the top and the right; 92 px and 28 px in from a window 640 px wide. A 2 px verdigris ring with a hairline ring 3 px outside it, the word SAVED and the day and month in the number face, tilted 12 degrees. It starts 520 ms after the slip, falls from 1.6 times its size, squashes to 0.92, and settles, in 420 ms with `--ease-spring` (`.rc-stamp`). It is at rest 940 ms after the receipt showed. It stays.
- **As it lands** (180 ms after the stamp starts to fall) a phone that can gives one firm double tap: 14 ms, a rest of 50 ms, 22 ms. If the clerk has switched sounds on, one short low thud plays: a tone falling from 150 to 55 hertz, gone in about a sixth of a second, drawn by the browser with no sound file.
- **With reduced motion** the slip and the stamp are simply there, with no wait. The tap and the thud are not motion and still come.
- The stamp says saved on this phone. Sent is still said by the top chip. It is the fourth place where verdigris may appear outside evidence (section 2).
- Nothing else on Buy moves. The stamp is not used on any other screen.
- Not yet seen by the owner on a phone: whether the stamp touches the "Saved on this phone" row at 375 px, and that the words paint over the stamp where they meet (section 12).

### Sound

The app is silent unless the clerk chooses otherwise.

- One sound exists: the thud of the stamp.
- The switch is a row in Settings, under "This phone": "Sound when a receipt is saved", with On or Off in the number face (`role="switch"`). It is off until chosen. It was a row in the menu until 10 Dec 2026.
- The choice is kept on the phone (`localStorage`, `mwanyi.sounds`, "on" or "off"), not with the person, so a shared phone keeps what was last chosen. Signing out does not clear it.
- The tap of the phone does not depend on the switch.
- Add no other sound without adding it here first.

### Settings

One screen at `/settings`, open to every role, reached from the "Settings" row in the menu. It is not in the dock, so home stays in the middle of the dial. Built like Admin: one section in the centre, four side panels to choose (`components/side.tsx`, shared with Admin). The rules are in `src/lib/settings.ts` and are tested.

Code: `app/(app)/settings/page.tsx`. Built 10 Dec 2026 with no browser and no canvas board. Nobody has seen it (section 12).

- **The frame.** The centre shows a small label "Settings" and the name of the section as the one `h1`. The four side panels are "Look", "You", "This phone" and "Sign out", in that order, each with an `h2`. The screen opens on Look. Choosing a side panel puts its section in the centre and moves the focus to the title. All four side panels choose a section. None is the priority panel. The panel of the section in the centre has its title underlined in ink, never in a colour (`aria-current` says it to a screen reader). Admin marks its section the same way.
- **What a side panel shows.** Look: the choice ("Light"). You: the person's name, or a tag "Not saved" while a typed name is not saved. This phone: "Sound on" or "Sound off", from 960 px wide only. Sign out: "N still here" while records are on this phone.
- **Look.** Three chips, read out as a radio group (`Chips` with `radio`: arrow keys move the choice, Tab reaches the chosen chip): "Light", "Dark", "Same as this phone". Light until chosen. Saved at once, with nothing to press after. One sentence under it: "The choice is kept on this phone, whoever signs in."
- **You.** Mobile number, role in plain words, co-op, and "Receipt code". A mobile number this phone does not hold reads "Not known yet", in quiet text, never a dash. Shown from this phone first. Then read again from the server (`GET /v1/auth/me`) when the screen opens and when the network comes back, and kept on this phone (`patchSession`, which does not put off the next PIN question). One line says where the details come from: "Read from the server at 14:02.", "No network. This is what this phone last knew.", and so on.
  - **Only an admin can change their own name.** One field, "Your full name", and the button "Save your name" beside it. It needs the network. The server has no other route (see `docs/BACKEND_REQUEST_PROFILE.md`). A name is 3 to 200 characters.
  - The button is dashed and says why when it cannot be pressed: "Needs the network" or "Nothing to save". While it works it says "Saving". When done, a passing note says "Name saved."
  - A save that fails keeps what was typed. The line under the field says why ("Not saved. The server did not answer. Press Save your name again when the network is back.").
  - With no network the field is read only and says "No network. Your name is kept on the server, so it cannot be changed now." A name already typed stays and can still be put right.
  - Every other role reads the name as a fact, and "Ask your admin to change your name." That line, and the link "Sign in again" when it shows, stand above the facts, so on a small phone only facts can be cut off.
  - A typed name that is not saved asks before leaving ("Your name is not saved."). The typed name is kept while the person looks at another section.
  - Nobody can change a mobile number, a role or a co-op here.
- **This phone.**
  - The sound switch: a row "Sound when a receipt is saved" with "On" or "Off" in the number face (`role="switch"`). The word is for the eye only: a screen reader hears on or off from the switch, and the name of the switch does not change.
  - A row "Change the PIN". It opens a form in the centre: "PIN now", "New PIN" (4 to 6 digits), "New PIN again", in one row, then "Save the new PIN" and a plain link "Keep the old PIN". It needs no network. An error stands under its own field and the focus goes to the first wrong field. When done, a passing note says "PIN changed." A phone with no PIN stored is not asked for the old one.
  - One line: "This phone last reached the server at 14:02.", or "This phone has not brought down the records from the server yet."
  - One line on storage: "Records on this phone are protected. The phone will not clear them to make room.", or that they are not.
- **Sign out.** With nothing held: one sentence and the button "Sign out of this phone". With records still on this phone, the centre becomes the priority panel and asks: "N records are still on this phone. They stay on this phone. They are sent when someone signs in here and this phone reaches the server." The button "Stay signed in" has the focus and goes back to Look. The plain link is "Sign out anyway". The menu asks the same question in the same words (`components/sign-out.tsx`). While the question is open the four side panels dim to 30 % and cannot be pressed, as in Admin. The question is a group named by its heading, and the button "Stay signed in" is described by the sentence under it, so a screen reader hears the count and what staying means. If the records go on their own while the question is open, the question leaves, the focus goes to the title, and a hidden status line says "Nothing is waiting to send from this phone now." While the phone is still being read it says "Checking this phone." and shows no button.
- **Demo.** A demo sign-in never asks the server and says so: "Demo. Nothing here is read from a server." The name cannot be changed.
- **A sign-in the server will not take** (it ran out, or the server answered 401): the screen says so and shows the link "Sign in again". Nothing is wiped. The link goes to `/login?again=1`. The sign-in page sends a person who is still signed in on this phone straight home, and lets them in only with that mark. The old session stays until the new sign-in is finished and then gives way to it. The records on the phone stay. With that mark and no network the page says "No connection to the server." and does not start a demo sign-in, so a demo session cannot take the place of a real one. When a save is refused, the link takes the place of "Save your name" and gets the focus the button held.
- **Choices taken at once are said by the control itself.** The radio group says the chosen look and the switch says on or off. The hidden status line is kept for a change that no control says (the sign-out question leaving, above).
- **What stays on the phone after sign out.** Sign out removes the session and the unlock time, nothing else. The look, the sound choice, the stored PIN, every record, the outbox, the time this phone last reached the server and the place the last pull stopped all stay (section 12).
- Left out of this version (owner, 10 Dec 2026): clearing this phone, the language of the app, lock now, the app version, changing the mobile number.

### Leaving a half-filled form

Typed work is never lost without a question (feel pass step 9, 10 Dec 2026; `components/leave-guard.tsx`, the rule for links in `src/lib/leave.ts`, tested).

- A form says it holds unsaved work with `useLeaveGuard(dirty, title, body)`. Built on Buy, on Register and on the name in Settings.
- **What counts as work.** On Buy: a typed weight, reason, moisture or price, or a photo. The chips and the plot are one press to set again, so they alone do not count. On Register: anything typed, chosen or walked; not the chips that start with a choice, and nothing once the farmer has said no. After a save that worked nothing is asked.
- **The question is a pop-up** (`LeaveDialog`, drawn once by the shell): a label "Before you leave", the title in the form's own words ("This receipt is not saved.", "This farmer is not saved."), one sentence on what would be lost, one filled button "Stay and finish", which has the focus, and one plain link "Leave without saving". Escape and a press on the dimmed ground mean stay.
- **Links inside the app** need nothing of their own. The shell's frame catches every press on a link (`guardLinks`), and if the person chooses to leave, the same link is pressed again, so it navigates exactly as it was written. A press that opens a new tab, a download and a link to a place on the same screen are not held.
- **Anything that leaves without a link** (a button that navigates, signing out) calls `askToLeave` first: `if (!askToLeave(() => router.push(href))) router.push(href);`
- **The browser's Back,** and the back gesture on Android, ask through the same pop-up. Next.js cannot stop a step back, so a dirty form adds one more history entry with the same address; the first step back lands on the same screen and the question is asked. When the form is saved or emptied the entry is taken out again.
- **Reload, closing the tab and a link to another site** ask through the browser's own box (`beforeunload`). Its words are the browser's, not ours.
- **Not covered:** a jump of more than one step through the history, a second step back while the question is open, the PIN lock, and a session that runs out.

### Icons

One line weight (1.5 px at 24 px), square ends, sharp corners. An icon always sits beside a word and is never used alone.

## 5. Layout

- **Every screen is one full page.** Nothing scrolls on the main screens. Long lists scroll inside their own panel.
- **The most important thing sits in the centre.** Four smaller panels sit around it, two on each side, mirrored.
- **Choosing a link swings that section into the centre.** The frame never changes.
- **The diagonal.** Unproven things are hatched at 135°. In the app that hatch is the only slanted thing. Panels do not lean and corners are not cut (dropped 8 Dec 2026: a cut edge cannot be round). On the public page the record slip and the photos on the harvest wheel may tilt, because they hang.
- **Spacing scale:** 4, 8, 12, 20, 28, 44, 72 px. This is the aim. The code uses Tailwind's 4 px steps freely (6, 10, 14, 16 px and more), so the scale is not yet what is built (section 12).
- **Form screens** such as Buy use a plain grid of equal panels with the save action last, under the thumb.

## 6. Depth and elevation

There is none. No shadows, no blur, no gradients. Depth comes from four things only: a hairline, the three tones (milk, paper, sand), the ink fill of the priority panel, and grain.

- **Grain.** Every signed-in screen carries a faint paper grain (10 Dec 2026; before that, hub screens only and never Buy). It is one tile of noise, 200 px square, at 40 % strength, darkening the ground in light mode; in dark mode a cream tile of the same noise lightens it, at 12 % (10 Dec 2026: the ink tile used before added nothing on espresso). On a hub it lies over the whole page, words included (`.hub::after`). On a full screen it lies under the content (`.shell-main > .full::after`), so the panels of a form such as Buy cover it and only the open ground between them shows it. It never moves and never carries meaning. That the two placements differ is noted in section 12.
- **The large mark.** A home screen may place the mark behind its centre panel, large, pushed to the right edge and cropped: hairline seed and stem, leaves in verdigris (`<Mark faint className="watermark" />`). Home screens only, one per screen, never behind a form. A pop-up is shown by dimming everything else to 30 % opacity.

## 7. Motion

Motion only ever shows that something happened: pressed, opened, saved, closed, proven, refused. In the app nothing loops. Three things may overshoot, once: a pressed control springing back, the dock turning, and the stamp landing on a saved receipt. The numbers below were read from the code on 10 December 2026.

| Token | Value | Use |
|-------|-------|-----|
| `--t-quick` | 120 ms | Hover on a hub panel. The app arriving after the splash, and the splash fading over it. |
| `--t-press` | 240 ms | The receipt tick, the hover wipe on a panel that is a link, a refusal shaking, the page fading across under a screen that grows or when going back. |
| `--t-spring` | 260 ms | A pressed control springing back. |
| `--t-move` | 480 ms | A home screen arriving, receipt marks rising, a row growing into its screen, the receipt printing, the ring where a press landed, the dock turning. |
| `--t-reveal` | 900 ms | Headline rise, count-up, a boundary drawing closed. Public site and one-off moments. |
| `--ease` | `cubic-bezier(0.2, 0.7, 0.1, 1)` | Everything that is not a spring. |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | A small overshoot, then rest. Presses, the dock and the stamp only. |

### Press

Every press is answered, the same way everywhere (owner, 10 Dec 2026: it should feel like a real button). The rules are the block "Every press is answered" in `globals.css` and `components/press.tsx`.

- **A control squeezes.** A button, a `summary`, anything with `role="button"` or `role="option"`, and a link in the dock shrink to 97 % of their size under the finger, in 60 ms, and spring back when let go in 260 ms (`--t-spring`) with `--ease-spring`.
- **A link sinks.** Any other link sinks one pixel, at once. A panel that is a link does this too, and does not squeeze.
- **A ring opens where the press landed:** 44 px wide, a 1.5 px line, from 30 % of its size to full while it fades, in `--t-move`. It is drawn in difference, so the one ring reads on paper and on ink alike.
- **A phone that can gives one short tap** of 8 ms. Touch only: a mouse has its own click.
- **A control that is switched off** (`aria-disabled`) does none of this. Nothing happened, so nothing moves, no ring opens and the phone does not tap.
- **With reduced motion** there is no ring and no spring: the squeeze is an instant change. The tap of the phone stays.
- Hold to confirm (something that cannot be undone) gives a tap of 15 ms (`components/confirm.tsx`).

### Opening out of what was pressed

A row that opens a screen grows into it, so the reader sees where the screen came from (`src/lib/grow.ts`; the block "Opening out of what was pressed" in `globals.css`).

- Call `grow(update, pressed)`. Put `data-grow` on the one element the change opens.
- The pressed thing grows into that element in `--t-move` with `--ease`. Both keep their own shape while the box grows, so words are never stretched. The rest of the page fades across in `--t-press`.
- Going back fades across in `--t-press`. Nothing shrinks back into its row (section 12).
- It uses the browser's view transitions, under the one name `grow`. Where they are missing, or with reduced motion, the change simply happens.
- Built on Lots only: a lot's row into the lot, and the New lot panel into the form. Use it for any row that opens a screen. Never use it on a save.

### Lists settle

A list never jumps (`useSettle`, `components/settle.ts`, on the package `@formkit/auto-animate`). A row that arrives slides in, a row that leaves folds away, and the rest close the gap, in 160 ms with the curve of `--ease`. It is short on purpose: a list used all day must never feel slow. It is off with reduced motion. See "Lists" in section 4 for where it is built.

### The dock turns

480 ms (`--t-move`) with `--ease-spring`, by hand. See "Navigation" in section 4 for the rules and for why Motion's layout animation is not used.

### The stamp

The one moment that is a little louder: a saved receipt ends the buy on a win. Slip 480 ms, then the stamp from 520 ms to 940 ms, the tap at 700 ms. The full numbers are in "The saved receipt" in section 4.

### Rules

- **Buy.** The form itself (step 2, the six panels) does not move: it is used hundreds of times a day. The one motion on it is the check that draws on Save (240 ms), held 480 ms. Its refused panels do not shake. Finding the farmer and the saved receipt are not the form: the list of farmers found settles, and the receipt prints and is stamped. (This file said "The Buy form has no motion at all" until 10 Dec 2026; the owner approved the settling list and the stamp as feel pass steps 3 and 4.)
- A home screen arrives once: the centre opens from its middle (from 96 % of its size, `--t-move`), the four side panels settle after it, 80, 140, 200 and 260 ms later, the leaves of the large mark open at 520 ms, plot outlines draw closed and receipt marks rise (`<Hub motion>`).
- The leaf beside each hanging panel stirs once, for 900 ms, starting 300, 380 or 460 ms after the screen arrives.
- A refusal shakes once, in `--t-press`, and never repeats. A refused PIN shakes its field the same way.
- A passing note drops 8 px in 240 ms and stays four seconds.
- Count-ups use real figures only, and take 900 ms.
- With `prefers-reduced-motion`, every motion becomes an instant change. This is enforced globally in `globals.css`, and the dock, the grow and the press ring also check it themselves. A tap of the phone and the sound are not motion and stay.
- Smooth scrolling and scroll-driven effects are for the public site only, never the app.
- A duration belongs in `tokens.css`. The numbers above that are not tokens yet are listed in section 12.

### Splash

The whole-app loading screen is the logo being stamped, large, in the centre of the screen, once. Component: [src/components/splash.tsx](src/components/splash.tsx).

- **In (about 1.5 seconds).** The two legs of the M rise from the baseline. The green heart stamps down between them, the same motion as the SAVED stamp on a receipt. The M stands alone in the centre for a moment, then steps left while the rest of the name is uncovered beside it. It ends on the lockup and stands still.
- **Out (about 1.3 seconds), chosen by the owner on 11 Dec 2026.** The entry runs back: the name is covered again right to left while the M returns to the centre (380 ms), its legs sink (260 ms), and the green heart alone shrinks to a point (300 ms). Then the app opens out from that point in a growing circle (520 ms). The last thing seen before the app is the heart.
- With reduced motion there is no entry and no fold: the lockup stands still, and the splash only fades (240 ms).
- Use it only for whole-app waits: opening the app, first sign-in on a phone, after an update, a first visit to a public page.
- Never use it inside a screen, between screens, or near Buy. Panels use holding blocks instead.
- Nothing loops or spins. If the wait goes on, the finished lockup holds still and one plain line says what is happening, with real counts and a thin progress line (`message` and `progress` props).
- The splash is seen whole. When the app is ready, the splash stays until the entry has finished and the name has been read (1.9 seconds from when it first showed, `SPLASH_MIN_MS`), then leaves over the app (`SplashVeil`). The owner found a splash that left at once "like a flash" and useless (8 Dec 2026). With reduced motion there is no hold.
- One wait, one splash. A page that takes over from another page's splash carries it on from the same moment; it does not start again. Signing out shows no splash.
- If six seconds pass with nothing else to say, one line appears: "Still opening. Check the network, then reload."

### Moving between screens

The owner found page switches "snappy" (11 Dec 2026). Inside the signed-in shell, a page switch is a view transition (React `<ViewTransition>` keyed by the address, in `app-shell.tsx`; styles in `globals.css`).

- The old page leaves fast so it never competes (140 to 160 ms fade). The new one arrives more gently: it fades in over 260 ms after a short wait while it moves into place over `--t-move` (480 ms), so the eye has time to take it in.
- From the dock, the new page comes in from the side its place stands on in the dial (56 px) and the old one goes out the other way (48 px), so the screen moves the way the dock turns. Any other link: the new page rises 14 px into place.
- The top chip and the dock are named apart and stand still: the one fixed point that says the page moved, not the whole screen.
- Clicks pass through during a switch (`::view-transition { pointer-events: none }`).
- With reduced motion the pages only cross-fade. Browsers without view transitions simply show the new page.

### Fit to the window

Screens are drawn for a window of 1280 by 760, and for a phone 390 wide. A window under 960 px wide, such as a tablet held upright, gets the phone drawing scaled up (to 1.5 at most), never the wide drawing squeezed down. The signed-in frame is scaled as a whole to fit the window it is in (between 0.75 and 1.3), so a screen stays one page on a small laptop, a large monitor, or a display set to 150 % scaling. Nothing scrolls except a long list inside its own panel, and that bar is a hairline.

- The scale is `--fit`, set on the page by `useFitScale` in `components/app-shell.tsx` and applied as CSS `zoom` on `.fit`. Under 960 px wide it is the smaller of width / 390 and height / 700, kept between 0.85 and 1.5. From 960 px it is the smaller of width / 1280 and height / 760, kept between 0.75 and 1.3.
- So a phone 375 by 812 is drawn at 0.96, an upright tablet 768 by 1024 at 1.46, a window 1280 by 800 at 1.0 and 1440 by 900 at 1.125.
- Two things follow. A control drawn 44 px tall is under 44 px on the glass wherever the scale is under 1, so a control that must stay a finger wide uses `.min-tap` or `--dock-tap` (section 4, Buttons). And anything measured on the screen (`getBoundingClientRect`) is in scaled px while the layout is in the frame's own px, so a library that measures and then moves, such as Motion's layout animation, is wrong inside the frame by the factor `--fit` (section 4, Navigation).
- Media queries read the real window, not the frame. Tailwind `sm:` is 960 px here; `md:` (768) and `lg:` (1024) keep their own values, and a few plain rules use 640 px (`--dock-space`, the size of the stamp).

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
| Phone and upright tablet, under 960 px | The centre panel comes first and spans the full width. The four other panels follow in two pairs. The dock keeps its five places, with smaller gaps. Body text 16 px minimum. |
| Wide, 960 px and up | The centre panel spans the full width on top. The four other panels hang under it in one row of four equal columns. (This row said "three columns in the ratio 1 : 2 : 1" until 10 Dec 2026. The code has built four columns under a full-width centre since the branch layout of 8 Dec, as "Panels" in section 4 says.) |

The same screen, the same words and the same order of panels appear at both sizes. Only the grid changes.

## 10. Notes for anyone building with an AI agent

- Start from the tokens (section 0). If a colour, size or duration is not in `tokens.css`, it is not in the design. Section 12 lists the numbers in the code that break this today; do not add to them.
- Inside the signed-in frame, never trust a measured rectangle: the frame is scaled with CSS `zoom` (section 7, "Fit to the window").
- Ask for "the one priority panel in the centre, four panels around it, mirrored" and name each panel's state (default, priority, attention, refused, proven).
- Reference screens by their canvas names: Landing, Field home, Buy, Receipt, Farmers, Register, Plot capture, Assistant, Office home, Review, Lots, Lot, Issue, Admin, Centres, Import, Prices, Pack, Sign in, Language, Sell ready, plus the pop-ups, notices and states. Settings is built but has no canvas board.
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

## 12. Known gaps

Things that are built but do not match this file, or that this file does not yet decide. As of 10 December 2026, after feel pass steps 1 to 11 and the menu, Settings and light and dark work (gaps 34 to 52). Each line was read from the code; "not seen" means nobody has yet looked at it in a browser. Take a line out when it is closed.

**Not yet seen in a browser**

1. Feel pass steps 1 to 6 were built without a browser check: the grow on Lots, the place of the stamp on the saved receipt, text contrast under grain, and the filter chips on a 375 px phone. Step 12 of the roadmap is that check.
2. The stamp comes before the slip in the document and both make a layer of their own, so where they meet the receipt's words paint over the stamp. Whether they meet at 375 px (the stamp ends 94 px below the top of the panel) is not seen.
3. Contrast under grain is not measured. Flat, the lowest pair is ochre on sand at 4.8 : 1.

**Built against this file**

4. Filter chips with counts (`CountChips`) are full pills. Chips are 8 px, and the owner found pills "too much radius" on 8 Dec 2026.
5. Filter chips never wrap. On a narrow phone the row slides sideways with no bar and nothing to show that it moves, and the row can cut off the focus outline of a chip.
6. Other full pills this file does not allow: on the Assistant the tags. The Assistant's quick starts are now 8 px topic chips 44 px tall (11 Dec 2026), and its language switch is gone.
7. Chips and filter chips are 44 px tall before the frame is scaled, so about 42 px on a 375 px phone. Only the dock, the leave question, the sign-out question, the rows of the farmer list and the controls of Settings (its rows, plain links and the three chips of Look) use `--dock-tap`, `.min-tap` or `.min-tap-chip` so far.
8. Since the spring press, the rule that gives every button its spring also replaces a `Button`'s 150 ms colour fade and the hover fade of a hub panel that is a button: their hover colour changes at once. A `Button` both sinks one pixel and squeezes. A dock link does both too.
9. Going back from a lot fades. It does not shrink into its row, although the comment in `src/lib/grow.ts` says it does.
10. On a hub the grain lies over the words. On a full screen it lies under the content.
11. Two things in the app loop, against "nothing loops": the verdigris hairline that runs along the top while a screen loads (`.wait-line`, 1.1 s, again and again; it is also verdigris outside the four places of section 2), and the spinner on a busy button. With reduced motion both stand still.
12. The Assistant's conversation fades out at its top and foot through a mask, which is a gradient. Section 6 says there are none.
13. The spacing scale of section 5 is not what the code uses. Type sizes are written on each element.
14. A passing note can drop over the corner of the stamp if one arrives as a receipt is saved. Buy itself raises none.

**Not tokens yet**

15. Durations written as plain numbers: 60 ms (press in), 160 ms (lists settle), 420 ms and 520 ms (the stamp), 180 ms (the tap after the stamp starts), 480 ms (the check held on Save), 240 ms (the drawn check, the PIN shake), 4 s (a passing note), 900 ms with waits of 300, 380 and 460 ms (the leaf stir), 80 to 260 ms and 520 ms (a home screen arriving), 1.1 s (the wait line), 2.8 s and 6 s (the splash).
16. `--t-arrive` is used by the passing note and by the Assistant's "newest" button but is defined nowhere. Both fall back to 240 ms.
17. The easing of the settling list is `--ease` written out as numbers, because the package takes a string.
18. Hex written outside `tokens.css`: the state colours, the field line and the cherry of an error inside the priority panel and the pop-up (both sets, light and dark), the paper colour on `<html>` under the landing page, the light verdigris on the pill of the dock, the white ring of a press, and cream in the app icon and the share image.
19. Radii that are not tokens: the pop-up (14 px), the pills (999 px), the leaf of the priority side panel on a wide window (36 px 10 px 36 px 10 px), and the Assistant's cards and bubbles.

**Not decided (for the owner)**

20. The stamp is verdigris on a receipt that is saved but not yet sent, while the top chip says "1 waiting" in ochre at the same moment. Verdigris means proven.
21. The app icon and the share image still use cream `#f6ecd9`. The ground is paper.
22. The sound switch is kept per phone, not per person (decided 10 Dec 2026: per phone, as the look of the app is). Its label is now in `src/lib/i18n.ts` (`settings.sound`), English only.
23. With reduced motion the tap of the phone and the thud still come.
24. The Farmers list has no details line in the form Lots has.
25. On Farmers the counts on the filter chips follow the search. On Lots they count every lot.
26. Which side gives way where they differ and nobody has ruled: this file now follows the code on the focus offset (2 px, was 3), the height of a field (48 px, was 52) and the body text (16 on 1.5, was 17 on 1.45).

**The dock as a dial**

27. Closed by the icon dock: measured after the merge at 320, 360, 375, 768, 1024 and 1280 px for `buying_agent` and `org_admin`, the pill is within 1 px of the true centre and no name is cut off. Not seen by eye while turning: the check tab draws no frames.
28. At 320 px wide the gaps drop to 1 px and the words stand close together.
29. Tab follows the order on the screen only where the browser knows `reading-flow` (Chromium). Elsewhere it follows the ring from its start.

**Leaving a half-filled form**

30. Not covered: a jump of more than one step through the history, a second step back while the question is open, the PIN lock, and a session that runs out.
31. Reload and closing the tab ask in the browser's own words, which the app cannot set.

**This file against itself**

32. The public page: "The rules" is described as one band of verdigris in "The public page" and as one screen on espresso under Images. The harvest wheel is described both as an arc and as the ring that replaced it, and sections 5 and 8 still speak of the wheel. These lines belong to the photo and landing work and were left alone on 10 Dec 2026.

**Stale comments in code**

33. Closed 11 Dec 2026: the stale comments listed here were corrected.

**The menu, Settings, light and dark: not seen**

Built on 10 December 2026 by reading and arithmetic only. No browser, no build and no server was used. The three checks pass (`tsc`, `eslint`, `vitest`).

34. No person has seen a dark screen. Every claim about dark in this file is arithmetic on the hex values. It needs eyes at 375, 768 and 1280 px on every signed-in screen, sign-in, the PIN lock, the error page, not found, credits, the evidence share page and the public frame of Prices.
35. In dark, not judged by eye: the strength of the cream grain, the hairline on the dock, sand blocks with no hairline (1.10 : 1 on the ground, on Buy, Lots and Register), the photos graded for paper now standing on espresso, the review form on the cream priority panel of Today, and the browser's own picker, autofill and caret.
36. First paint is not checked: that there is no flash, that React gives no warning about `<html>` or the head script, and that the class `dark` stays through moves between pages in a production build. Also not seen: a dark signed-in person opening `/`, where an espresso splash covers a page whose `<html>` is paper, and the overscroll colour of the landing page on a real phone.
37. The service worker registers in production only and was not run. Not checked: that `/settings` opens offline from the stored pages (version v5), and a move to `/settings` inside the app with no network.
38. The menu was not seen. Not checked: its size at 430, 768 and 1280 px (the division by `--fit` is arithmetic), a press on its padding, what a screen reader says when it opens, and the focus going back to the chip. The sheet takes the focus with no outline, so a keyboard user sees no ring until the first Tab.
39. Settings was not seen at any size. Its fit on a phone 375 by 667 is arithmetic: about 298 px for the centre. The admin's name form with a two-line error is at the edge. If it is too tall the panel cuts it off, since the page does not scroll; the field and its button come first, so the facts would be cut and not the button. For the other roles the status line and the link "Sign in again" come first for the same reason. Not checked: the phone keyboard open over the name field or the PIN form, and three PIN fields side by side at 375 px with two-line errors.
40. Not checked: the arrow keys and the screen reader on the radio chips, and the focus on the title after a section opens.
41. No server call was run. `GET /v1/auth/me`, `PATCH /v1/admin/users/{own id}`, and a sync that fails with 401 or a 5xx answer were written from a reading of the backend code.
42. A record the server sent back shows the server's reason as the server wrote it. Nobody has reviewed those words for a clerk.

**The menu, Settings, light and dark: known faults**

43. "Sign in again", in the menu and in Settings, led nowhere: the login page sent anyone with a usable session straight home. Put right in the review of 10 Dec 2026: the links go to `/login?again=1` and the login page lets that through (Settings, "A sign-in the server will not take"). Not run in a browser or against a server. Still open: a person who signs in again as someone else sends the first person's waiting records under the new sign-in (gap 47).
44. "Sign out" on the PIN lock does not ask about records still on this phone. The menu and Settings do. The shared question (`components/sign-out.tsx`) is ready for it.
45. `src/lib/api.ts` does nothing special on a 401. Only Settings and the sync reason say "The server did not accept this sign-in." A person the admin has switched off stays signed in on the phone until then.
46. Profile editing is small. Only an admin can change a name, and only their own from here. No role can change a mobile number, a language, a role or a co-op. The server has no route for it. The request to the backend owner is `docs/BACKEND_REQUEST_PROFILE.md`. A name is never kept on the phone alone.
47. Sign out leaves data on the phone. It removes the session and the unlock time only. What stays: every record, the outbox, the time this phone last reached the server, the last sync fault, the place the last pull stopped (`pullCursor`), the stored PIN, the look and the sound choice. So a second person on the same phone sees the first person's "last reached" time, pulls only what changed since the first person's last pull, and sends the first person's waiting records under their own sign-in. The sign-out question says the records are sent "when someone signs in here", which is true. Whether that is right is not decided. "Clear this phone" is left out of this version.
48. The menu is a pop-up with more than one button and one link, and it scrolls inside itself when there are many notes or many records sent back. Both are against the pop-up rule (section 4) and "nothing scrolls".
49. Closed 11 Dec 2026: Admin reads role names from `src/lib/i18n.ts`; `sync.rejected` removed.
50. A demo sign-in holds no mobile number, so You says "Not known yet" for it there. A sign-in made before 10 Dec 2026 says the same until the server is read.

**The menu, Settings, light and dark: not decided (for the owner)**

51. In dark the menu and every pop-up are a cream sheet, as the CSS was written. A roast sheet is the other choice. Judge it on a real phone at night.
52. Three smaller ones. The importer's evidence page follows the phone's choice and is light by default: section 1 once said it was dark. Settings has no board on the design canvas: only the built screen exists. The launch screen of the installed app stays paper on a dark phone, because the manifest cannot follow the choice.

**Found in the review of 10 Dec 2026 and left in**

53. The wide values of two tokens never apply. `globals.css` sets `--radius-panel: 12px` and `--leaf: 48px 10px 48px 10px` on `:root` from 960 px wide, but inside `@layer components`. `tokens.css` sets the same names on `:root` outside any layer, and a rule outside a layer wins. So on a wide window panels are 10 px and the leaf is 32 px and 8 px, against the token table and section 1 of this file, which say 12 px and the larger leaf. Read from the cascade rules, not seen. It was so before the Settings work. Left alone because moving the rule changes every panel on every wide screen with nobody looking. For the owner: move the rule into `tokens.css`, or keep what is on screen and correct this file.
54. The PIN gate takes the page off the screen. When the 12 hours are up, or the session runs out, the next draw of the shell shows the gate in place of the page, and a half-filled form is lost (the leave guard does not cover it). The shell is drawn again when a record is saved or sent, when the network comes or goes, and on a move between pages. It is no longer drawn on the minute: the chip and the menu keep clocks of their own. A full fix keeps the page under the gate.
