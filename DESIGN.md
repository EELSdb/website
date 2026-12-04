---
name: EELS Data Base
description: Open reference spectra for electron energy-loss and X-ray absorption spectroscopy, in a quiet interface where the data and the logo's two traces carry the colour.
colors:
  bg: "light-dark(#fbfaf8, #141312)"
  surface: "light-dark(#ffffff, #1c1b19)"
  sunken: "light-dark(#f3f1ed, #23211f)"
  ink: "light-dark(#1b1a19, #ece8e2)"
  muted: "light-dark(#5d5852, #a9a29a)"
  line: "light-dark(#e2ddd5, #36332f)"
  rule: "light-dark(#eeeae4, #262422)"
  accent: "light-dark(oklch(0.46 0.075 248), oklch(0.80 0.075 248))"
  accent-ink: "light-dark(oklch(0.43 0.085 250), oklch(0.82 0.08 248))"
  on-accent: "light-dark(#ffffff, #141312)"
  accent-soft: "light-dark(oklch(0.95 0.02 248), oklch(0.30 0.035 248))"
  plot: "light-dark(oklch(0.45 0.08 250), oklch(0.80 0.08 248))"
  edge: "light-dark(oklch(0.60 0.12 85), oklch(0.82 0.12 90))"
  danger: "light-dark(oklch(0.52 0.19 18), oklch(0.76 0.13 18))"
  note: "light-dark(oklch(0.52 0.10 65), oklch(0.80 0.10 75))"
  type-coreloss: "light-dark(oklch(0.52 0.14 255), oklch(0.80 0.07 250))"
  type-lowloss: "light-dark(oklch(0.66 0.15 65), oklch(0.82 0.09 78))"
  type-xrayabs: "light-dark(oklch(0.57 0.13 155), oklch(0.80 0.08 160))"
  logo-red: "light-dark(#a21e16, #e86f63)"
  logo-ochre: "light-dark(#b96716, #e3a35d)"
  avatar-a: "light-dark(oklch(0.90 0.035 248), oklch(0.36 0.045 248))"
  avatar-b: "light-dark(oklch(0.91 0.045 75), oklch(0.38 0.05 70))"
  avatar-c: "light-dark(oklch(0.91 0.035 160), oklch(0.36 0.04 160))"
  avatar-d: "light-dark(oklch(0.91 0.03 20), oklch(0.36 0.04 20))"
  avatar-e: "light-dark(oklch(0.91 0.03 300), oklch(0.36 0.04 300))"
typography:
  headline:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.3rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  title-sm:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  lede:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
    fontFeature: "tnum"
  button:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 600
  table:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.92rem"
    fontWeight: 400
    lineHeight: 1.55
    fontFeature: "tnum"
  small:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
  label:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 600
  column-head:
    fontFamily: "Mona Sans, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
  mono:
    fontFamily: "ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.88em"
rounded:
  cell: "3px"
  control: "4px"
  tile: "6px"
  panel: "8px"
  card: "10px"
  pill: "999px"
spacing:
  hair: "0.35rem"
  tight: "0.5rem"
  base: "1rem"
  section: "1.5rem"
  gutter: "2rem"
  column: "4.5rem"
  band: "5.5rem"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "0.5rem 1rem"
  button-secondary:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "0.5rem 1rem"
  button-secondary-hover:
    backgroundColor: "{colors.surface}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.5rem 0.7rem"
  type-filter-on:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.4rem 0.75rem"
  type-filter-off:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
    padding: "0.4rem 0.75rem"
  tooltip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
    padding: "0.6rem 0.75rem"
  example-tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
    padding: "0.7rem 0.8rem 0.5rem"
  doi-chip:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 0.7rem"
    height: "2.625rem"
  avatar:
    backgroundColor: "{colors.avatar-a}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "1.9rem"
  chip:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0.15rem 0.7rem"
  chip-hover:
    backgroundColor: "{colors.accent-soft}"
  notice:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "1rem 1.25rem"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "1.25rem 1.5rem 1.5rem"
  pager-current:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.control}"
    padding: "0.25rem 0.65rem"
  auth-panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "2rem 2rem 1.75rem"
    width: "26rem"
  last-used-tag:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 0.45rem"
  account-nav-current:
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    padding: "0.3rem 0 0.3rem 1rem"
  orcid-banner:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.ink}"
    padding: "0.45rem 0"
---

# Design System: EELS Data Base

## Overview

**Creative North Star: "The Instrument Readout"**

The site reads like the output of a well-kept spectrometer: neutral warm-grey paper, black ink, numbers in tabular figures, and exactly two strong colours, the red and ochre traces of the logo. Everything else is quiet. Links are coloured but not underlined except inside running text, tables have hairline rules instead of boxes, spectrum types are coloured dots, and the interface accent is a calm slate blue chosen so it never competes with the logo. Real data carries the page: the homepage shows real spectra, real counts and the real people who shared them.

The system is light and dark from one source: every colour is a `light-dark()` pair, the OS picks the scheme, and the header's light/dark toggle pins one (`data-theme` on the root): remembered in the browser, and saved to the account when signed in. Dark mode is built for the darkened microscope room: warm near-black paper, warm off-white ink, and lighter, softer versions of every hue.

Density is that of a reference tool used on wide desktop monitors: a 1320px column (1920px for wide pages such as browse), a sticky header, and multi-column layouts that fold to one column on narrow screens. Motion is limited to four things: the homepage logo's scan, the header logo's fade, the burger menu's drop-in, and the tooltip's fade. All respect reduced motion.

**Key Characteristics:**
- Two strong colours only, both in the logo; the interface accent is a muted slate blue.
- Flat surfaces separated by 1px rules and tonal steps (bg, surface, sunken); one soft shadow, on dialogs, tooltips and suggestion lists.
- Mona Sans variable throughout, self-hosted, the same face as the logo's lettering; tabular figures site-wide.
- Chemical formulas typeset with real subscripts and superscripts, variable stoichiometry in italics.
- Spectrum types shown as a coloured dot plus a label.
- Square-ish 4px controls; labels never wrap.
- Full `light-dark()` palette.

## Colors

A warm-neutral paper-and-ink palette with one restrained slate-blue interface accent, a small set of meaning colours, and the logo's red and ochre held apart from the interface.

### Primary
- **Slate Instrument Blue** (`accent`): fill of primary buttons, the active nav underline, the periodic-table shade scale, the focus ring, avatar hover rings and the scan head. Low chroma (0.075) on purpose, so the logo's red stays the strongest colour on any screen.
- **Slate Link Ink** (`accent-ink`): link text, hover colour of titles and arrows in linked rows and tiles, and keywords in code samples; a touch darker and more saturated than the accent so text links pass contrast on paper.
- **Slate Wash** (`accent-soft`): text selection highlight, chip hover, and the fill of a selected compact control.
- **Plot Trace Blue** (`plot`): the spectrum line in plots and example tiles (with a 9% wash of itself under the line in tiles), a sibling of the accent so the data reads as interface-native rather than as a third brand colour.

### Secondary
- **Edge Gold** (`edge`): absorption-edge markers drawn over spectrum plots (dashed in example tiles, with 600-weight labels in the same colour), and string literals in code samples. Minor edges in the full viewer use `muted`. Yellower than the logo's ochre, so a marker never reads as part of the logo.
- **Field Note Amber** (`note`): warnings in checks and the "value read from the file" provenance marker.

### Tertiary (type coding)
- **Core-loss Slate** (`type-coreloss`), **Low-loss Amber** (`type-lowloss`), **X-ray Absorption Green** (`type-xrayabs`): the dot colour of each spectrum type. Zero loss uses `muted`. These appear only as small dots, never as fills or outlines.

### Avatar backgrounds
- **Five low-chroma washes** (`avatar-a` slate, `avatar-b` amber, `avatar-c` green, `avatar-d` rose, `avatar-e` violet): backgrounds for contributor initials when there is no picture. Chroma stays at or below 0.05 so a wall of avatars stays calm.

### Logo colours
- **Trace Red** (`logo-red`) and **Trace Ochre** (`logo-ochre`): the two spectrum traces in the logo and favicon, and nowhere else. In dark mode they lift to lighter, softer versions so the traces stay visible on near-black.

### Neutral
- **Paper** (`bg`): page background, and the sticky header's background once the page scrolls.
- **Card White** (`surface`): inputs, example tiles, tooltips, active type-filter badges, dialogs, secondary-button hover.
- **Bench Grey** (`sunken`): secondary buttons, code blocks, the DOI chip, notices, chips, hover rows, empty periodic-table cells.
- **Ink** (`ink`): body text, headings, nav links, table links; also the hover ring on periodic-table cells.
- **Graphite** (`muted`): secondary text, labels, counts beside type links, axis text, the footer, the secondary-button hover border.
- **Line** (`line`): input, tile and tooltip borders, the dividers between the homepage's ways in, the plot baseline. Mixed 25% towards `muted` it becomes the border of secondary buttons and type-filter badges.
- **Rule** (`rule`): the faintest divider: table rows, tile footers, plot gridlines, the header's bottom edge once scrolled, the footer's top edge.
- **Error Crimson** (`danger`): error text and the border of fields in error. Cooler and more saturated than the logo's red, so an error never reads as branding.

### Named Rules
**The Two Traces Rule.** The logo's red and ochre belong to the logo and favicon. Interface elements use the slate accent; they never borrow `logo-red` or `logo-ochre`, and no interface colour sits close to them.

**The One Selected Rule.** A picked option is marked with the accent, never by inverting to `ink`. Option cards (picture, technique, download format) get an `accent` border plus a 1px inset `accent` ring. Compact controls (pager, choice buttons, segmented controls) get the same ring on an `accent-soft` fill with `accent-ink` text.

**The Quiet Accent Rule.** The accent marks what is actionable or current (primary button, active nav, selection, focus) and the one data scale that needs it (periodic-table shading). Nothing decorative. If a screen has more than one or two blue areas outside the periodic table, something is over-using it.

**The Paired Value Rule.** Every colour is written once as `light-dark(light, dark)` in `:root`. Never add a colour that only exists in one scheme, and never re-theme with a separate dark-mode block.

## Typography

**Body Font:** Mona Sans variable (wdth 75–125, wght 200–900), self-hosted (with system-ui, -apple-system, Segoe UI, sans-serif)
**Mono Font:** ui-monospace (with SF Mono, Menlo, Consolas, monospace), for code, DOIs and similar identifiers

**Character:** One family, the same one the logo's lettering is set in, so the page and the mark speak the same voice. Weight and size do the work: 800 and 400 only in the logo, 700 for page titles, 600 for section heads, buttons and labels, 500 for nav, names and table titles, 400 for reading. Width stays at the default (100); the wdth axis is loaded but not used for hierarchy.

### Hierarchy
- **Display** (the logo): the homepage hero is the large logo lockup, up to 480px wide. There is no typeset display size.
- **Headline** (700, 2rem, 1.2, -0.025em): page `h1` on inner pages; 1.5rem below 560px.
- **Title** (600, 1.3rem, 1.2, -0.015em): section `h2`. In the homepage's list of ways in it drops to 1.12rem. All headings use balanced wrapping.
- **Title small** (600, 1.05rem, 1.25): `h3`; 0.95rem with ellipsis truncation for example-tile names.
- **Lede** (400, 1.15rem, 1.5): the one-sentence homepage lede in `ink` at max 38ch; the muted intro under an inner page title at max 62ch. 1.08rem on phones.
- **Body** (400, 16px, 1.55): secondary paragraphs in `muted` at 0.93–0.95rem. Text has no width cap of its own; its container sets the measure (see Do's and Don'ts).
- **Button** (600, 0.95rem): every button and button-styled link.
- **Table** (0.92rem): data tables; edges column 0.85rem.
- **Small** (0.875rem): footer, dates, definition-list terms; tooltips and tile footers at 0.85rem.
- **Label** (600, 0.8rem, muted): filter labels and legends; field labels in the submit form are 0.85rem in `ink`.
- **Column head** (500, 0.75rem, muted, no wrap): table header cells.

### Named Rules
**The Tabular Figures Rule.** `font-variant-numeric: tabular-nums` is set on the body. Counts, energies and dates line up in columns; never switch it off for a numeric cell.

**The Typeset Formula Rule.** Chemical formulas always render through the Formula component: stoichiometric numbers as subscripts at 0.72em, charges as superscripts, and variable stoichiometry (`n`, `m`, `x`, `y`) as italic subscripts, so `(C2H4)n` shows as (C₂H₄)<sub><i>n</i></sub>. Edge names follow suit (Ti L<sub>2,3</sub>). Never print a raw formula string.

**The Sentence Case Rule.** Headings, buttons and labels are sentence case. There is no uppercase or tracked-out text anywhere in the build.

**The Plain Copy Rule.** Copy is plain and factual: say what a thing is or does in as few words as it takes, and cut any sentence that only explains the page to itself. "290 spectra from 41 microscopists, shared since 2005." is the model.

## Layout

A single centred column, `min(1320px, 100% - 2rem)`, widened to `min(1920px, 100% - 3rem)` for data-heavy pages (browse).

**Header.** Sticky at the top on every page. One flex row inside the column: the small logo (170px) on the left, nav pushed right, ending in a "Sign in" secondary button. Vertical padding 0.8rem. On inner pages the header has the `bg` background and `rule` bottom border and shows the small logo at all times. On the homepage it starts transparent with no logo, so the large hero logo sits level with the nav; as soon as the page scrolls at all it takes the `bg` background and `rule` border and the small logo fades in. Below 1000px (where the full row stops fitting) the row is just the logo and a burger button; the search box, light/dark toggle, links and Sign in (or the avatar with the name) move into a dropdown panel below the header. There the small logo always shows and the header always has the `bg` background and `rule` border, homepage included, with no fade. Below 560px the small logo is 104px.

**Homepage**, top to bottom, sections 5.5rem apart (3.5rem on phones):
- Intro row: large logo | one-sentence lede | two stacked buttons of equal width (min 12.5rem), aligned to the bottom; columns 1fr / 1fr / auto, gap 2rem 3.5rem.
- Hero row (1fr / 1.35fr, gap 3rem 4.5rem): the ways in on the left stretched to the exact height of a 3×2 grid of example tiles on the right (gap 0.75rem). The ways in are separated by `line` rules and share the height equally after the search row.
- Browse by element: the periodic table with its shade key; the type-filter badges sit in the table's empty top gap.
- Shared by microscopists (1fr / 1.4fr, `line` rule above): count sentence and button left, avatar wall right.
- Load spectra in Python | How to cite: two equal columns, gap 2rem 4.5rem.
- Footer, 5rem below.

**Other recurring grids** (inner pages):
- **Browse:** an 18.75rem filter rail with a `rule` right border, sticky below the header, beside the results table, gap 2rem; the page title sits over the results so the rail starts level with its sticky offset. The rail scrolls on its own (1.25rem right padding keeps overlay scrollbars off the fields) and pins Apply and Clear to its foot. With JavaScript, filters apply as they change (text fields after a 400ms pause) by swapping in the results section, and Apply and Clear are hidden; a muted "Clear all" ends the active-filter chips instead. Below 860px the results come first and the filters drop beneath them behind a "jump to filters" link.
- **Account pages:** a 13rem account nav, sticky below the header, beside the page, gap 3.5rem. Below 860px it becomes one wrapping row of links above the page.
- **Spectrum page:** full-width plot (min 360px tall, 280px below 860px); then two equal tool boxes, "Compare spectra" left and the "Adjust the plot" / "Use in HyperSpy" tabs right (gap 4.5rem, one column below 860px), aligned at the top; then two equal metadata columns, gap 2rem.
- **Forms:** a 60rem form with 2-, 3- and 4-column field grids (gap 0 1.25rem) that collapse to one (or two, for the 4-grid) below 860px.

Breakpoints: 560px (phone: smaller header logo, periodic table becomes a list, type column shrinks to dots), 860px (inner pages to one column), 960px (homepage rows to one column, tiles to 2 columns), 1000px (header nav folds into the burger menu), 1180px (homepage buttons move under the logo and lede, smaller filter badges), 1440px (`hide-md` table columns hidden below it).

Spacing rhythm in rem: 0.35 between chips and pager items; 0.5 between buttons in a row; 0.75 between tiles; 1 for card padding; 1.5 between blocks; 2 for gutters; 4.5 for wide column gaps; 5.5 between homepage sections.

## Elevation & Depth

Flat by default. Depth comes from three tonal steps (paper `bg`, raised `surface`, recessed `sunken`) and from 1px `line` and `rule` borders. One soft shadow exists, used by the two things that float over the page: the modal dialog (over the `backdrop` scrim: warm 45% dark in light mode, 60% black in dark mode) and the tooltip.

### Shadow Vocabulary
- **Soft lift** (`box-shadow: 0 1px 2px var(--shadow-color), 0 8px 24px var(--shadow-color)`, where `--shadow-color` is `light-dark(rgb(40 30 20 / 0.08), rgb(0 0 0 / 0.4))`): dialogs, tooltips and suggestion lists.

### Named Rules
**The Flat Page Rule.** Cards, tiles, notices, tables, buttons and inputs carry no shadow. If something needs to stand out, give it `surface` on `bg` or `sunken` on `surface`, or a `line` border. Hover rings (2px `ink` on periodic-table cells, 2px `accent` on avatars) are outlines, not shadows.

## Shapes

Firm, lightly rounded corners. Controls (buttons, inputs, type-filter badges, the DOI chip, pager items) are 4px. Example tiles, code blocks and tooltips are 6px. Notices are 8px; dialogs 10px. Periodic-table cells are 3px. Chips and avatars are full rounds; type markers are 0.5em circles. Borders are always 1px; the only 2px lines are the nav underline, the focus ring, hover rings and the selected ring. Dashed lines mean "off" or "not here": edge markers in plots, the off state of a type-filter badge, and the lanthanide and actinide placeholders in the periodic table.

## Components

### Buttons
Plain and firm: a solid slate block or a grey one, never a gradient or a shadow. Labels never wrap (`white-space: nowrap`).
- **Shape:** 4px corners, 1px border, inline-flex with a 0.45rem gap for an optional 16px stroked icon (usually a right arrow).
- **Primary:** `accent` fill and border, `on-accent` text, 600 at 0.95rem, padding 0.5rem 1rem. For the main action in a group: Browse all spectra, Search, Share a spectrum.
- **Secondary:** `sunken` fill, `ink` text, 1px border of `color-mix(in oklab, var(--line), var(--muted) 25%)`. It has a fill so it reads as the same size as a primary beside it; a plain outline looked smaller. Used for Share your spectra, Sign in, HyperSpy, exSpy, Read the paper, and cancel actions.
- **Hover / Focus:** primary brightens (`filter: brightness(1.08)`); secondary turns `surface` with a `muted` border. Focus is the global 2px `accent` outline offset 2px.

### Type filter badge
A toggle button for one spectrum type, used in groups (`role="group"`, `aria-pressed`).
- **On:** `surface` fill, the secondary-button border, `ink` text, filled type dot. 4px corners, padding 0.4rem 0.75rem, 0.9rem text (0.8rem and 0.3rem 0.55rem below 1180px).
- **Off:** transparent, dashed border, `muted` text, hollow dot (a 1.5px ring in `currentColor`).
- **Hover:** border to `muted`.
- **Behaviour:** all start on, and either all or exactly one are on. A click shows just that type; clicking the lone type again turns all back on. The controlled view recounts at once.

### Tooltip
One shared tooltip element for the periodic table and contributor avatars.
- **Style:** `surface`, 1px `line` border, 6px corners, the soft lift, padding 0.6rem 0.75rem, min width 11rem, 0.85rem text. A 600-weight 0.95rem heading, then rows or a muted line. A 9px rotated-square arrow points at the target.
- **Placement:** above the target, or below if the sticky header is in the way; centred on the target and clamped 8px inside the window, with the arrow following the target.
- **Timing:** 0.12s fade with a 4px rise towards the target. 80ms delay on first show, instant when moving between targets, 60ms before hiding; hides on scroll. With reduced motion it appears and disappears without transition.
- **Access:** keyboard focus shows it; targets point at it with `aria-describedby`. Targets carry no `title` attribute, so no native tooltip doubles it.

### Example tile
A small credited spectrum on the homepage.
- `surface`, 1px `line` border, 6px corners. Body (padding 0.7rem 0.8rem 0.5rem) links to the spectrum: name (0.95rem 600, one line with ellipsis), then a muted 0.8rem meta line "formula · type dot type", then a 78px real plot in `plot` with a faint wash and dashed `edge` markers labelled above in 0.68rem 600 `edge`.
- Footer under a `rule` line (padding 0.45rem 0.8rem, 0.85rem): a 1.5rem avatar and the contributor's name (500) linking to their page.
- Hover: the name turns `accent-ink`. No lift.

### Avatar
- A circle with the contributor's picture when they have one; otherwise their initials (600, `ink`) on one of the five avatar washes.
- Sizes: 1.5rem in tiles, 1.9rem default, 2.6rem in the contributor wall, 3rem large.
- In the wall each avatar is a link with an `aria-label` and the shared tooltip (name, spectra count, year of first spectrum); hover adds a 2px `accent` ring.

### DOI copy chip
A button that copies a DOI to the clipboard.
- `sunken` fill, transparent 1px border (`line` on hover), 4px corners, height 2.625rem to match the buttons beside it, padding 0 0.7rem.
- Contents: a 0.75rem 600 muted "DOI" key, the DOI in the monospace stack at 0.85rem, and a 16px muted clipboard icon.
- On click the icon becomes a tick and a status line says "Copied" for 1.6s. If the clipboard is unavailable the DOI text is selected instead.

### Chips
- **Style:** `sunken` pill, 0.8rem `ink` text, no border, padding 0.15rem 0.7rem.
- **State:** linked chips (active filters, tags) wash to `accent-soft` on hover.

### Cards / Containers
- **Notice:** 8px corners, padding 1rem 1.25rem. Every message gets a tone: a border in the tone's colour and a background of that colour mixed into `bg` (10–13%). `success` (`type-xrayabs`) for a finished action; `info` (`accent`) for a next step or a neutral fact; `warning` (`note`) for something not done, pending or that needs care; `error-summary` (`danger`) for a failed action or input to fix. A plain `sunken` notice with a `line` border is only for empty states. On the contact page the `info` notice also carries a 1.3rem info icon and 1.05rem text.
- **Dialog:** `surface`, `line` border, 10px corners, the soft lift, max 42rem wide.
- **Code block:** `sunken`, 6px corners, padding 0.9rem 1rem, line height 1.6, scrolls sideways.

### Inputs / Fields
- **Style:** one rule for every text field, select and textarea: `surface` background, 1px `line` border, 4px corners, padding 0.45rem 0.6rem, inherited font, `muted` placeholder. Contexts change only size and padding. Selects draw their own `muted` chevron 1rem in from the right edge, with 2rem right padding.
- **Hover / Focus:** border darkens to `muted` on hover; focus uses the 2px `accent` outline.
- **Error:** `danger` border on the field and a 0.85rem 600-weight `danger` message beneath; hints are 0.8rem `muted`.
- **Choice buttons:** visually hidden radios drawn as outlined segments; the checked one takes the compact selected style (see the One Selected Rule).
- **Element picker (browse):** a native multi-select of the elements with spectra ("Ti · Titanium (38)"), which JavaScript turns into a combobox: a text input whose suggestion list (`surface`, `line` border, 6px corners, the soft lift, at most 8 rows, the active row on `sunken`) matches symbols first, then names; picks show as removable chips above the input.
- **Author picker (browse):** the same combobox over the plain `author` text field (with a native datalist of contributors when JavaScript is off). Suggestions are contributors with published spectra, matched from the start of any word in the name, most spectra first; picks become chips, and the field submits them comma-separated (any of them matches), plus any unpicked typed text.
- **Histogram filters (browse):** energy range and resolution are bar charts of how many published spectra sit at each value on a log axis (40 bars, square-root heights), with range-slider thumbs (14px, `surface` fill, 2px `accent` ring) on a 2px `line` track under the bars; the selected span of track is `accent` and the bars inside it are `plot` at 55%, the rest `line`. Energy has two thumbs (start ≥, end ≤), resolution one (≤). The current value reads out in `ink` at the right of the legend ("Any" when open), joined to it by a faint dotted leader. Without JavaScript the sliders are hidden and the same filters show as comparator fields: a `muted` ≥ or ≤ prefix split off by a `rule` line, the number, and "eV" inside on the right.
- **Type and phase toggles (browse):** two columns of 4px toggle chips under "Type" and "Phase", all on by default. On: `surface` fill, solid border, `ink` text, filled type dot. Off: transparent, dashed border, `muted` text, hollow dot, 65% opacity. All on (or all off) submits nothing, so it does not filter.

### Navigation
- **Sticky header:** see Layout. The header's background and border transition over 0.25s. The homepage's small logo fades up into place (opacity plus a 6px rise, 0.2s, `cubic-bezier(0.16, 1, 0.3, 1)`) when the page leaves the top, and fades straight out with no movement when it returns to the very top. While hidden it is out of the tab order. Below 1000px it is never hidden.
- **Main nav:** `ink` text at weight 500 with a 2px transparent bottom border. Hover shows a `line` underline; the current page shows an `accent` underline. No backgrounds, no pills. "Sign in" is a secondary button; signed in, the account avatar takes its place. It stays in the header on the sign-in pages too: the header looks the same on every page, and a control that vanishes on one page reads as a glitch. Before the links: a search box (13rem, 4px, magnifier icon, searches titles in browse) and a 2rem light/dark toggle (a half-filled circle icon in `muted`, `sunken` on hover) with 0.6rem extra space before Browse.
- **About menu:** "About" is a disclosure button (`aria-expanded`, `aria-controls`) with a small `muted` caret, styled like the other nav links and underlined in `accent` on any of its pages: About EELSdb (`/about/`), How to cite (`/citation/`), Moderators (`/moderators/`), Statistics (`/stats/`), Logo and colours (`/logo/`) and Contact (`/contact/`). On wide screens the links drop into a small `surface` panel under the button, right-aligned to it: `line` border, 6px corners, the soft shadow, rows that tint `sunken` on hover and underline the current page in `accent`. It opens on click (never on hover), and closes on Escape (focus returns to the button), an outside click, a chosen link or tabbing out. In the burger panel it is a tap row with the caret on the right, and the six links follow as rows indented 1rem; Escape folds the group first, then closes the panel. Without JavaScript it opens on hover or keyboard focus on wide screens and is always open in the burger panel.
- **Burger menu (below 1000px):** a 2.5rem icon button (three lines, an X when open) with `aria-expanded`, on the right. The panel spans the full width under the header: `bg`, a `rule` bottom border and the soft shadow; a full-width search box, then the links as tap rows split by `rule` hairlines, the current one underlined in `accent`, then one row with Sign in or the avatar and name on the left and the icon-only light/dark toggle (2.5rem) on the right. The toggle is a second copy of the button, so each copy sits in DOM and Tab order where it shows; CSS hides the other. It fades and drops 6px in over 0.18s (motion allowed only), and closes on Escape (focus returns to the button), an outside click, a chosen link, or widening past 1000px. Without JavaScript the panel is simply shown, in flow.
- **Back link:** "← Parent" above a page title, 0.875rem, no underline until hover (class `back-link`).
- **Wide pages:** only `main` widens (browse uses 1920px); the header and footer keep the 1320px column on every page.
- **Pager:** text items with 4px corners, `sunken` on hover, the current page in the compact selected style.
- **Footer:** small `muted` text on a `rule` top border, links not underlined (they turn `ink` on hover), the licence line pushed right.

### Account nav
Every page under `/account/` (overview, submissions, drafts, and the five settings pages) uses one `AccountLayout` component (`worker/src/pages/layout.tsx`), so the nav is the same on all of them.
- **Structure:** a `nav` labelled "Your account" with the pages Overview, Submissions and Drafts. The five settings pages (Profile, Email addresses, Sign-in methods, Two-step and passkeys, API tokens) are a second list under a `muted` 0.8rem 600 "Settings" label. Staff get a third list under a "Staff" label of the same style, holding the pages their role opens: Moderation for moderators; Moderation, Accounts, Site settings and Messages for admins. "Sign out" closes the nav as a `muted` text button. "Submit a spectrum" stays a primary button on the overview page, not in the nav.
- **Style:** links are `ink` at weight 500, 0.95rem, on a 1px `rule` rail; hover shows a 2px `line` mark on the rail and the current page a 2px `accent` mark with weight 600 (`aria-current="page"`). It is the main nav's underline turned on its side: no fills, no pills.
- **Below 860px:** like the submit steps, the rail folds into one wrapping row above the page: the page links, the settings links, the staff links and Sign out, with the current page underlined in `accent` like the main nav. The group labels are left out there.

### Settings pages
Settings is five short pages, each about one thing, at `/account/settings/profile/`, `/emails/`, `/sign-in/`, `/two-step/` and `/tokens/` (`/account/settings/` redirects to the first). Each is a page of `h1` and sections: Profile (picture, details, links), Email addresses, Sign-in methods (linked services, password), Two-step and passkeys, API tokens (make, list and revoke). A section is an `h2` under a 1px `rule` top border; a page with one section (Email addresses, API tokens) has no `h2` and no border.

**Profile page:** under the `h1`, a `lede` ("How you appear on EELSdb: on your author page and beside the spectra you share.") and either a secondary "View public profile" button (when the account has a username and a public page) or a `hint` saying when the page appears. Sections: Picture, Details, Links. Field hints ("Shown as the author of your spectra.", "Your page: " plus the address as a link) show in every state: first load, after a save, after an error.
**One form:** the whole page (picture, details, links and both public switches) is one `multipart/form-data` form with one primary "Save profile" button at the end, and one notice after saving ("Profile saved."). An error re-renders the page with what was typed and "Nothing was saved."; a chosen file cannot be kept, and the picture error says to choose it again.
**Picture:** a `fieldset` whose `legend` holds the "Picture" `h2`, with three radio cards side by side (max 40rem; one column below 560px, the preview left of the text): "Initials", "Gravatar" and "Your picture". Each card is `surface` with a `line` border and 6px corners, a native radio (`accent-color`) in the top-left corner, a large avatar preview of what people will see, the option name (600) and a `hint`. The label's `::after` covers the card, so a click anywhere picks it; the checked card has an `accent` border plus a 1px inset `accent` ring, and keyboard focus puts the focus ring round the whole card. "Gravatar" previews the Gravatar of the confirmed primary address (`d=blank`, so the initials show through when there is none) and names the address; with no confirmed primary address it is disabled: `sunken`, dashed border, dimmed, and the hint says why. "Your picture" previews the upload, or a dashed empty circle, and holds a secondary "Choose a picture" button (a label for the visually hidden file input; without JavaScript the native file input shows instead). Choosing a file, or dropping one on the card (dashed `accent` border and `accent-soft` while dragging), selects the card, crops the picture to a 256px WebP square and shows it in the preview at once, with the hint "New picture chosen. Save your profile to use it." Saving Initials or Gravatar deletes an uploaded file. The picture shown wherever avatars appear follows the choice: the upload, the Gravatar, or initials. The admin user page uses the same cards without the file button: "Their picture" is disabled when nothing is uploaded.
**Visibility checkboxes:** the details ("Show my job title and affiliation on my author page") and the links ("Show my web pages, ORCID iD and social accounts on my author page") each have one inside their section. Nothing shows until its box is ticked.
**Links:** the personal and institutional web pages are ordinary labelled fields (full `https://` addresses). Under a "Social accounts" `h3`, one column of rows, each a 1.25rem mark on the left (`muted`, `currentColor`) and one full-width input with no visible label: the mark names the service and the input has an `aria-label`. The first row is ORCID (brand green mark): the linked iD as a link with "Linked", or a "Link ORCID" button, or nothing when ORCID sign-in is off and none is linked. Nobody types an ORCID iD. Then GitHub, X, Bluesky, Mastodon, LinkedIn, Google Scholar, ResearchGate. The service marks are Simple Icons paths (CC0), copied inline (`worker/src/pages/link-icons.tsx`); the web pages use a stroked globe and a stroked building in the 20px, 1.6px-stroke style of the header icons. The author page shows the same marks (1.1rem) beside every link, the web pages included (they read better beside the social links with a mark), and a web page's link text is its host name. It shows an ORCID iD only if it comes from a linked ORCID sign-in.

### Sign-in panel
The sign-in page and its states (link sent, the email link, used or expired links, the second step) share one layout: a 26rem centred column, 3.5rem below the header, holding one `surface` panel (1px `line` border, 8px corners, padding 2rem 2rem 1.75rem, no shadow). It follows the convention people know from GitHub, Linear and Vercel: one main way in, the others clearly second.
- **Order:** title and a one-sentence `muted` lede ("New here? Your first sign-in makes your account": sign-up is the same page), then "Continue with ORCID", the only primary button, with a centred 0.8rem hint under it on why ("EELSdb credits contributors by their ORCID iD"). Then "Continue with Google", "Continue with GitHub" and "Sign in with a passkey", each a full-width secondary button with an 18px mark. An "or" rule (`line` hairlines either side of a 0.85rem `muted` word) separates the email field (`autocomplete="username webauthn"`, so browsers offer passkeys there too) and "Email me a sign-in link" (secondary) with a 0.8rem hint that no password is needed. "Sign in with a password" folds out below as a `<details>` (600, 0.95rem), with "Forgot your password?" right-aligned on the password label row; it opens by itself after a failed attempt.
- **Methods switched off** by an admin are not rendered. Without ORCID, "Email me a sign-in link" takes the primary fill (and gives it up while the password form is open). The "or" rule shows only when there are ways in on both sides of it.
- **Buttons in the panel** are full width, centred, padding 0.6rem block. Labels stay on one line, except "Send a new link to {address}", which may wrap because an address can be longer than the panel.
- **Service marks:** inline SVGs within each brand's rules: Google's four-colour "G" on the neutral secondary button (Google does not allow a coloured button), GitHub's mark in `currentColor`, ORCID's iD in its green. These are the only colours from outside the palette in the interface; they identify the service.
- **Welcome page** (`/login/welcome/`, after a first ORCID, Google or GitHub sign-in that matches no account and gave no confirmed address) uses the same panel: h1, a `muted` lede asking for the email address (the service's name for the person, then "{Service} did not share it with us"), an "Email address" field, one primary full-width "Email me a link" and a hint on what the link does (signs in to the account with that address, or makes one; open it in this browser). Under the form, a small hint links to the sign-in page for an account with a different address, naming the other ways in that are on except email links; it is left out when there are none. "Check your email" then says to open the link in this browser, and its "try again" returns to the welcome page. With email links switched off, the lede instead asks whether the person has signed in before (naming the other ways in that are on), then two full-width buttons: "Yes, sign in to my account" (the one primary) and "No, create a new account" (secondary), and a small hint under them. When that service is the only way in that is on, the lede asks the person to create the account and ask us to merge them (linking to the contact page), with one primary "Create my account". The sign-in page shows the follow-up as a plain notice above the buttons.
- **Old-site note** sits under the panel, outside it, in 0.875rem `muted` text with a 600 heading.
- **Errors** are a notice with the `danger` border at the top of the panel (`role="alert"`); the field in error gets the `danger` border and `aria-invalid`.

### "Last used" tag
After a sign-in, the browser remembers the method (never the address) and the sign-in page marks it next time: a small pill (0.72rem 600, `ink` on `surface`, 1px `accent` border, full round) set on the top-right edge of that button, or inline after the password summary. Fills never change: "Continue with ORCID" stays the one primary, and a secondary button it marks gets an `accent` border (Google's button stays neutral, as Google asks). A remembered password also opens the password form. Without JavaScript or storage the page shows its default.

### ORCID banner
A full-width strip above the header for signed-in people with no linked ORCID iD: `accent-soft` with a `line` bottom border, 0.93rem text, the content on the 1320px column. One sentence on why, a compact primary "Link ORCID" button (0.2rem 0.8rem, 0.88rem) and a close button (an 18px ✕ in `muted`, right-aligned, labelled "Hide this message for 30 days") that hides it for 30 days. It is a labelled region, not an alert. It is not shown on the sign-in pages, and not on the submit page while ORCID is required there, because that page says the same thing in place of the form. While ORCID is the only sign-in method on, the sentence says ORCID is how people sign in and the hide button is not there. With ORCID sign-in switched off, there is no banner.

### Email banner
The same strip as the ORCID banner (class `email-banner`, shared rules) for signed-in people with no confirmed address. One banner at a time: it takes the place of the ORCID banner. With no address at all: "Add an email address so we can send you sign-in links and news about your submissions." and a compact primary "Add email address" linking to `/account/settings/emails/`. With an unconfirmed address: "Confirm your email address: we sent a link to {address}." and a compact primary "Send it again" (a form that posts to the address's resend route with the current page as `next`, so the person lands back where they were). The right-aligned close button (as on the ORCID banner) hides it for 7 days: a timestamp in `localStorage` (`email-banner-hidden`). A labelled region, not an alert. Not shown on the sign-in pages, the email step, `/account/settings/emails/`, or to people who must set up two-step sign-in first (they cannot reach the emails page).

### Email step
With email links switched off, after a new account is made with ORCID, Google or GitHub and the service shared no confirmed address, the person goes to `/account/welcome/email/` in the sign-in panel: h1 "One more step: add your email address", a `muted` lede on why (sign-in links, emails about submissions, getting back into the account), an "Email address" field and one primary full-width "Send confirmation link". There is deliberately no skip button or link: the page is shown once per account and is never forced again, so anyone who leaves it by the address bar is not trapped. After sending, the panel says "Check your email" with the address and a primary "Continue" to `next`. The email banner then asks for the confirmation until it is done.

### Sign-in switches (admin)
On `/admin/settings/`, under "Sign-in methods": a `notice` with the current count in 600 ("Right now, N accounts have no switched-on way to sign in.") and two `muted` sentences on what switching off does and that switching back on restores access, then one checkbox per method with a small hint giving how many accounts can sign in with it. "Review and save" never saves a switch-off: it opens a confirmation page whose h1 names the methods, with the lock-out count at 1.6rem 650 in `danger`, the per-method counts as a list, plain consequences, and a typed-number field (or a checkbox when the count is 0) above a `danger` button and a secondary Cancel. "Recent changes" lists the log under the form.

### Staff list (moderators page)
Administrators and moderators in two groups, each with an h2 and one `muted` line on what the role does. Each person is a row (rule hairlines between rows) with a 2.25rem avatar and the name, linking to their author page; hover adds the 2px `accent` ring to the avatar. Every name and avatar the site shows publicly links to a page, so staff always have one.

### Ways in (homepage)
A list of linked rows separated by `line` rules: a title (600, 1.12rem), a muted line, and a 20px right arrow that slides 4px right and turns `accent-ink` on hover, as does the title. The search row holds a label-as-heading, an input and a primary Search button. The type row adds the four type links: dot, name, and the count in `muted`.

### Logo and colours page
The "Logo and colours" page (`/logo/`; `/brand/` redirects there, and old `/about/#cite` and `/about/#logo` links are forwarded to `/citation/` and `/logo/` by a line of script on the about page) offers the logo files (`worker/public/logo/`, made by `python/scripts/logo_files.py` with the lettering outlined): full and compact lockups for light and dark backgrounds, plus black and white, as SVG and transparent PNG, and the square mark. Previews sit on fixed paper or near-black plates whatever the page theme. Colour values copy on click with the DOI-chip treatment. Its fixed hex values are deliberate: they describe the files, not the interface.

### Partner logos
The about page's "Support" logos sit on equal light plates in both themes (white with a hairline border in light, warm off-white in dark), because the organisations' files mix dark ink, white backgrounds and white-only marks. Files live in `worker/public/partners/`.

### Data table
- Collapsed borders, 0.92rem, a `rule` hairline under each row and a `line` under the header, no outer box and no last-row rule. Header cells are 0.75rem `muted`; sortable heads turn `ink` when active. Row hover tints with `sunken` at 70%. Numeric columns right-align. Title links are `ink` at weight 500 and turn `accent-ink` on hover.

### Browse results
- **Rows:** a 150×36 thumbnail of the real spectrum (trace in `plot` with its 9% wash, major edges as dashed `edge` lines; 5rem wide on phones), then title (500) over formula and type dot, edge chips, energy range, resolution over a muted "300 kV · monochromated" line, and source (author over journal and year, or the year added). Header cells that hold two values sort by either ("Title · formula", "Resolution · beam"). Below 560px only thumbnail and title cell remain.
- **Edge chips:** `sunken` pills, 0.8rem 600, edges typeset (Ti L<sub>2,3</sub>); a chip whose element is in the element filter turns `accent-soft`.
- **Energy range bar:** a 6px `rule` track on one 1 eV – 10 keV log scale (marked in the column head) with the spectrum's span in `plot`, the range in muted 0.82rem below.

### Type badge
The marker for spectrum type: a 0.5em filled circle in the type's colour followed by the type name. Below 560px inside tables the label collapses and only a dot remains. A type label is never drawn as an outlined or filled tag; the bordered type-filter badge is a button, not a label.

### Formula
Inline `<span class="formula">` built by `formulaTokens()`: subscripts and superscripts at 0.72em with zero line-height so they do not disturb the row, Greek names (alpha, beta…) converted to letters, italic variable subscripts. Empty formulas show a muted en dash.

### Periodic table
- **Homepage:** an 18-column grid of cells (aspect 1 / 0.92, 3px gaps, 3px corners) with the f-block below a 0.6rem gap. No atomic numbers: the symbol sits top-left (600, sized to the cell) and the spectrum count bottom-right (500). Elements with spectra link to browse and are shaded in six steps of `accent` mixed into `surface` (12%, 22%, 36%, 52%, 70%, 100%) on a log scale up to the largest count; the two darkest steps use `on-accent` text. A key beside the heading shows the ramp from 1 to the largest count. Elements with no spectra sit greyed on a faded `sunken` and are not links. Hover adds a 2px `ink` ring; the tooltip lists the element's spectra per type, with filtered-out types muted. The type-filter badges recount and reshade the cells; elements filtered to zero grey out and leave the tab order.
- **Phones (below 560px):** only the elements with spectra, as a flowing 6-column list, with the filter badges above it.

### Spectrum plot
uPlot on a canvas, coloured from the CSS tokens at draw time: trace in `plot` (1.5px), axes in `muted`, grid and ticks in `line`, major edge markers in `edge` and minor ones in `muted`. The plot is rebuilt when the colour scheme changes.
- **Compared spectra:** `compare-1` to `compare-4`, each with its own right-hand axis, ticks and rotated label in its colour. Hovering an axis tints the half a drag moves (its colour at 10%). Power-law fits are dashed (6/4) in their spectrum's colour.
- **Fit window:** a 1.5px dashed `edge` line at 50% along the bottom of the plot, with solid 8px end caps (no cap where the plot edge cuts the window). While its slider is dragged, the window is also shaded `accent` at 10%.
- **Zoom selection:** a box in `accent` at 12%.
- **Legend:** only with compared spectra; names only, no values. **Tooltip:** a `surface` box (`line` border, 4px corners, small shadow) beside the pointer, flipping left near the right edge: the energy in 600, then a colour mark, name and value for each spectrum.

### Tool box (spectrum page)
`surface`, 1px `line` border, 6px corners, 0.875rem text; panels padded 1rem.
- **Header strip:** 1px `line` bottom border. Tabs are visually hidden radios with 600 labels, `muted` until chosen; the chosen tab is `ink` with a 2px `accent` underline. A box with one title uses the same strip height, so side-by-side boxes line up.
- **Rows:** one setting per row. A row that only applies sometimes (the fit window, "Independent y axes") hides when it does not apply.
- **Fit window slider:** two 16px `accent` thumbs with a 2px `surface` ring on a 4px `line` track; the span between them is `accent`.
- **Inline numbers:** number fields drawn as plain text, sized to their text, `sunken` on hover, the focus ring on focus.
- **Empty state (Compare spectra):** a 44px icon of two traces in `plot` and `compare-1`, a 600 `ink` lead sentence and `muted` text; hidden once a spectrum is compared.

### Submit file card
One card per uploaded file on the files step: `surface`, 1px `line` border, 6px corners.
- **Order:** a header row (name 600, size in `muted`, "Use as" select, remove ✕); the "not included" warning when a second spectrum is left out; the plot; then sections, each under a 1px `rule` and a Label (0.8rem 600 `muted`): **Edges** (spectrum file only) and **File checks** (read status, then findings).
- **Warning state:** a file left out automatically gets a 1px `note` border and a `note` 600 lead-in ("This file will not be included."). No coloured side bar.
- **Check findings** (also on the review step and the moderator's page): one row each, with a 16px stroked icon in the severity colour and `ink` text. Errors: `danger` circle-!, 11% `danger` tint, 600. Warnings: `note` triangle, 13% `note` tint. Notes (info): `muted` circle-i on `sunken`. "No problems found": a `muted` check with no panel.
- **Edges:** removable chips (`sunken` pill, the edge typeset, its onset in `muted` tabular figures, a `muted` ×; the whole chip is the Remove button), then a hint. Detected edges are added without asking.
- **Plots:** height follows width, `width / 2.4` between 200px and 460px, so wide cards do not flatten the fine structure. On the files step the spectrum's plot and edges sit in its card; from step 2 they move to the side panel.
- **Below 560px:** the header puts name, size and ✕ on one line and "Use as" full width under it.

### Logo
The logo is an inline SVG: two 2px spectrum traces stroked with `logo-red` and `logo-ochre`, and the lettering "EELSdb" in Mona Sans ("EELS" 800, "db" 400, tracking -0.01em) in `currentColor`, so it follows `ink` in both themes. The traces' path data and colours are fixed. "Data Base" does not appear in the logo. The favicon follows the OS theme: on a dark system it uses the dark `bg` and the dark trace colours. The downloadable mark (`eelsdb-mark`) stays light.
- **Large lockup** (homepage hero, up to 480px): the lettering sits on the traces' flat tail, right-aligned to the end of the tail. The tagline "Inner & Outer Shell Excitation Spectrum Repository" in Mona Sans 400, `muted`, runs under the tail across the full trace width.
- **Small lockup** (header, 170px; 104px on phones): no tagline. The lettering is bigger relative to the traces (cap height about 45% of the trace height), centred vertically on them and starting just right of the peaks; the flat tails are extended to make room. Only the header lockup extends the tails.

On the homepage, with motion allowed, the traces are recorded left to right like a spectrometer readout: a clip window slides in over 1.3s (`cubic-bezier(0.32, 0.06, 0.24, 1)`, 0.1s delay) led by a 1.5px `accent` scan head that fades out at the end. The lettering then rises in (0.45s, `cubic-bezier(0.16, 1, 0.3, 1)`, 6px up with a 3px blur, from 0.375s), then the tagline (from 0.575s). It plays once. With reduced motion the logo is simply there.

### Share cards
The `og:image` of every page, 1200×630 PNG, drawn by the Worker from SVG ([ADR 0036](docs/adr/0036-share-cards.md), `worker/src/og/cards.ts`). Light palette only, as hex copies of the tokens; Mona Sans at 400–700; 64px margins. The logo is never smaller than on the site card: the compact logo is 92px tall, top right beside the heading, or top left on text cards.
- **Spectrum:** title (700, 64px down to 44px, two lines, -0.025em) and a meta line (formula 500 in `ink`, type dot, type and energy range in `muted`, 30px), then the real spectrum full bleed: a 3.5px `plot` trace over its 9% wash, dashed `edge` markers with 600 24px `edge` labels, a 2px `line` baseline with `muted` ticks and figures. Footer: "Shared by" and the name (600).
- **Author:** the name (700, 72px), the count sentence, the public facts in `muted`, then up to three example tiles (`surface`, `line` border, 8px corners) of their latest spectra.
- **Site:** the large logo lockup over the lede and counts on the left; the homepage's periodic table on the right with its six shade steps and a labelled key.
- **Text** (docs, news, fixed pages): title and description on the left, vertically centred; on the right a waterfall of 14 real core-loss spectra in `line` and a darker warm grey, each filled with paper so it hides the ones behind, the front one in `plot` with its wash, faded in from the left. Footer: the page address.

## Do's and Don'ts

### Do:
- **Do** write every new colour as a `light-dark()` pair in `:root` and reference it by role (`--ink`, `--muted`, `--accent`), never as a literal in a rule.
- **Do** use `accent` only for the actionable or current thing (primary button, current nav item, selection, focus) and for the periodic-table shade scale.
- **Do** pair a primary button with a `sunken`-filled secondary, not a bare outline.
- **Do** keep button labels on one line and controls at 4px corners.
- **Do** separate content with 1px `rule`/`line` borders and the bg/surface/sunken steps.
- **Do** render every formula with the Formula component and every spectrum type with the type dot.
- **Do** show real data: real plots in tiles, real counts, real contributors.
- **Do** keep figures tabular and right-align numeric table columns.
- **Do** use the shared tooltip, with `aria-describedby` and keyboard focus, for any hover detail; never a `title` attribute alongside it.
- **Do** cap the width of the container, not of each paragraph: `.prose` (72ch) for reading pages, `.settings` (52rem) for form pages, a lede for the intro of a full-width page. Keep copy plain, factual and in sentence case.
- **Do** gate every animation behind `prefers-reduced-motion: no-preference`.

### Don't:
- **Don't** use `logo-red` or `logo-ochre` outside the logo and favicon.
- **Don't** underline links outside running text; inside paragraphs, use the faint 30% underline that firms up on hover.
- **Don't** draw a spectrum type label as an outlined or filled tag; use the dot.
- **Don't** add shadows to cards, tiles, buttons or notices; dialogs and tooltips are the only lifted surfaces.
- **Don't** add a second typeface; Mona Sans carries the interface and the logo, with ui-monospace only for code and identifiers.
- **Don't** use pill-shaped buttons.
- **Don't** add animation beyond the logo scan, the header logo fade, the burger menu's drop-in and the tooltip fade.
- **Don't** hide or move header controls on particular pages; the header is the same everywhere, including the sign-in pages.
- **Don't** put more than one primary button in the sign-in panel.
- **Don't** add explanatory filler sentences; if a heading and a count say it, stop.
- **Don't** change the logo traces or their colours, or extend the tails outside the header lockup.
