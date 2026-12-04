---
title: "0029. Spectrum page tools"
description: "The compare, export and processing tools on the spectrum page run in the browser."
adr:
  date: 2026-10-21
---

## Context

Viewers want to check a reference against their own data and make figures. They also want to do the first steps of a HyperSpy analysis without leaving the page.

## Decision

### Layout

Below the plot are two boxes side by side. The left box is "Compare spectra". The right box has three tabs: "Adjust the plot" (first), "Analyse" and "Use in HyperSpy". "Adjust the plot" holds what changes the curve (background and deconvolution, smoothing, normalisation, log scale, independent axes). "Analyse" holds what reads values off it (quick quantification, the X-ray edge table and peak labels). The tabs are radio buttons styled as tabs, so switching them needs no JS. Both boxes appear when the plot has loaded, because their tools need it.

New tools go in one of the tabs by that rule, and a short result that viewers should see without opening a tab goes in the bar under the plot, as the quantification estimate does. A fourth tab would not fit the box at phone width with the current labels.

### Plot

- The page draws the spectrum with uPlot. It shows the edges of the spectrum's elements as dashed markers, one for each subshell: the exSpy onsets for EELS spectra, and the XrayDB edge energies for X-ray absorption spectra ([ADR 0016](/docs/adr/0016-edge-suggestions/)). The checkbox names the source ("Edge onsets (exSpy)" or "Edge energies (XrayDB)"). The plot shows major edges, and minor edges as an option.
- The y axis title is the sample name with the unit in brackets, for example "Graphite (counts)". When compared spectra share the main axis, the title is the unit only. A compared spectrum's axis has its name and the unit of the main spectrum's data, because the page does not know the units of a viewer's file.
- The legend shows only when spectra are compared. It names the spectra and leaves out fit lines, which share their spectrum's colour.
- A tooltip shows the values at the pointer. It interpolates each spectrum at the pointer's energy, because compared spectra rarely share energies (`uPlot.join` leaves gaps).
- A drag zooms to the box drawn, on both axes. The submit form's preview plot zooms the same way, with the same code (`boxZoom` in `public/plot-tools.js`); there, a drag never adds an edge, and a click still does. uPlot does not run a scale's range function for a scale that is set directly. The y zoom is therefore held in a variable that the y range function returns, and the zoom sets only x. A change to the processing settings, the colour scheme or "Show" clears the y zoom. A double-click resets both axes.
- A box smaller than 4 pixels in either direction, or one with no data point in its energy range, does nothing. Without this guard a stray drag could zoom into empty space.
- Tick labels have as many decimals as the tick step needs, so 0.005 does not round to 0.01. Values from 10,000 up use compact notation (50K), with more decimals when a deep zoom makes the step small.
- uPlot has no reset button and no menu, so both are plain HTML in `public/plot-tools.js`, which the submit form's preview plot shares. The page passes the actions in.
  - A small "Reset zoom" button sits in the top-right corner of the plot area, inside the axes. It shows only while the plot is zoomed in, so it hides nothing the rest of the time, and viewers do not need to know that a double-click resets the zoom. It covers only its own footprint: a drag or click elsewhere on the plot works as before. While it shows, Tab reaches it.
  - A right-click on the plot opens a menu: "Reset zoom", "Copy image", "Copy or download data…" and "Copy energy (284.53 eV)". "Copy image" does what the Export popover's "Copy image" does, with its format and background. "Copy or download data…" opens the Download dialog with the version on the plot chosen. "Copy energy" names the energy under the pointer when the menu opened, so viewers see what it copies. The submit form's menu has "Reset zoom" and "Copy energy".
  - A long press (500 ms) opens the menu on touch screens, and Shift+F10 or the menu key opens it from the keyboard. The menu stays inside the window, the arrow keys move through it, and Esc, Tab, a click outside or a scroll closes it.
  - A copy's result shows as a short line beside the Reset button.
  - The plot can take focus. Esc on the focused plot resets the zoom when no menu is open.

### Compare

- Viewers can add their own files. They choose a file or drop it on the plot. The page reads MSA and text files in JS, and other formats with the shared Pyodide reader (`pyreader.js`). Files never leave the browser.
- Viewers can also trace a spectrum from a screenshot of a published figure. They paste, drop or choose an image, click two ticks on the energy axis and type their energies, then draw over the curve with a brush 24 screen pixels wide. `digitise.js` looks only under the drawing, so axes, ticks, labels and other curves elsewhere do not matter, and the trace covers only what the viewer drew over:
  - The curve's colour is the commonest ink colour under the brush, weighted towards the middle of the stroke.
  - A pixel belongs to the curve when it lies near the line in RGB from that colour to the background, on the curve's side of halfway. Anti-aliased and JPEG-blurred edges are blends of the two colours and pass; other colours do not.
  - In each column the stroke crosses, the trace takes the run of curve pixels nearest the stroke, at the middle of the run.
  - The trace becomes a compared spectrum, scaled to this spectrum's height over the same energies, because the figure's intensity scale is unknown.
  - The tracer does not calibrate the y axis or handle log axes. Two curves of the same colour under the brush can mix; the pink preview shows the viewer when that happens.
- The page names another EELSdb spectrum with its reference number, "Diamond (EELSDB-0018)": in the associated spectra, the compare search and legend, and the deconvolution message. `/search/spectra.json` returns this as `name`.
- Viewers can also add other EELSdb spectra. A type-ahead searches `/search/spectra.json?overlaps={slug}`, which returns spectra with an overlapping energy range. It lists spectra that share an edge first, then spectra that share an element. The page draws each one from its `/download/json`.
- The page draws compared spectra only within the energy range of the reference.
- "Independent y axes" gives each compared spectrum its own y scale. Each scale has a right-hand axis in the spectrum's colour (`--compare-1` to `--compare-4`). The checkbox is at the bottom of "Adjust the plot", with help text, and shows only while spectra are compared.
- Each compared scale keeps a linear map to the main scale (value = main × k + b, in log10 on a log axis). Zooming therefore keeps the overlays in place. A change to the processing settings resets the maps.
- A drag on the top half of an axis moves its maximum. A drag on the bottom half moves its minimum. A double-click resets the axis. On hover, the half that a drag moves has a 10% tint in the spectrum's colour.
- The main scale comes first in `scales`, so uPlot knows its range first.
- Each compared spectrum has an energy shift input.

### Export

The Export popover has two parts. At the top is the permanent link (the reference-number link, `https://eelsdb.eu/EELSDB-0017`, or the page address for a spectrum without one) with a copy button, as in the citation dialog. Below it are the image choices, Format (PNG or SVG) and Background (light or dark), then two actions at the bottom: "Copy image" and "Save image".

- Both the Export popover and the Download dialog have Close on the left and their actions on the right. A copy shows its result in a green box (or a warning if the browser refused), not in the button's label.
- The popover is only about the image and the link. Data is in the Download dialog, so the Export button's image icon matches what it does.
- Safari allows a clipboard write only if it starts in the click, so the page passes the image to `ClipboardItem` as a promise. Every browser copies PNG; "Copy image" is disabled for SVG where `ClipboardItem.supports("image/svg+xml")` is false. If the browser refuses the write, the popover says so.

Viewers can export the current view as PNG or SVG, in light or dark. The page draws a second uPlot off-screen at 1200 × 560 in the chosen theme. uPlot draws only to canvas. The page therefore builds the SVG from the scales and ticks of that uPlot (`_splits`, `_values`, `_size`). These are internal fields of uPlot 1.6. Each export states the processing that the viewer applied.

### View processing

The page does view processing in plain JS (`worker/public/process.js`), not with HyperSpy in Pyodide. [ADR 0003](/docs/adr/0003-small-browser-python-stack/) has the timings.

- Power-law background: the viewer sets the window with a two-thumb slider or types its ends. Dragging one thumb past the other pushes it along, because once the thumbs meet, only the top one can be grabbed. The plot marks the window with a capped, dashed `--edge` line along its bottom, and shades it only while the slider is dragged. The page can show the fit or subtract it. Each compared spectrum gets its own fit, drawn dashed in its colour, over the part of the window its data covers. With fewer than 10 of its channels in the window, it is neither fitted nor subtracted. This tool is for core-loss spectra only.
- Fourier-ratio deconvolution removes plural scattering from a core-loss spectrum. It is an option of the Background menu, "Subtract, then Fourier-ratio deconvolution", shown only when a low-loss spectrum of the same area exists: the low-loss file uploaded with the spectrum, else the first associated spectrum of type low loss (36 legacy core-loss spectra have one). The page notes that an associated spectrum may not be from the same area. For a spectrum whose main file is already background subtracted, the option is "Fourier-ratio deconvolution" and does not fit a background.
  - It reproduces exSpy's `fourier_ratio_deconvolution(ll)` with its defaults. The elastic threshold is the first minimum of the smoothed slope between 1 and 11 eV (`estimate_elastic_scattering_threshold`). Both spectra get exSpy's power-law extrapolation (20 and 100 channels wide, 100 added) and Hanning taper. The zero-loss intensity is summed below the threshold after the taper, as exSpy does. Both are padded to scipy's `next_fast_len`, the ratio of their transforms is reconvolved with a unit-area Gaussian as wide as the zero-loss peak, and the result is scaled by the zero-loss intensity.
  - The page computes transforms of any length with Bluestein's chirp-z on a power-of-two FFT, and copies numpy's `irfft`, whose default output length is 2 (m − 1) for m bins.
  - HyperSpy measures the zero-loss width with an interpolating spline through every channel. The page interpolates each half-maximum crossing with a cubic through four channels. On the test spectrum the widths differ by 1%.
  - A low-loss spectrum on a different channel width is interpolated linearly onto the core-loss width. exSpy requires the same width, so the snippet says to interpolate first.
  - The order is background, deconvolution, smoothing, normalisation. Compared spectra get only the background step, because the page has no low-loss spectrum for them.
  - The snippet loads the low-loss spectrum and calls `fourier_ratio_deconvolution(ll)` after `remove_background`.
- The two-area estimate matches exSpy's `remove_background(signal_range=…)`. Like exSpy, it treats EELS counts as binned: A comes from plain sums, and the model is multiplied by the channel width.
- Savitzky–Golay smoothing uses order 2 and a window slider. The window length is also an editable number. It matches scipy's `savgol_filter` with mode "interp", which exSpy uses.
- The viewer can normalise to the maximum or to the area, and X-ray absorption spectra also to the edge step (below).
- A log scale labels only 1, 2 and 5 of each decade. With "Independent y axes", each compared spectrum keeps its own axis, and that axis is logarithmic too.
- The steps run in this order: background, smoothing, normalisation. Compared spectra get the same steps, each on its own data.
- Normalisation clears "Independent y axes", because normalised spectra share units. If the page cleared it, turning normalisation off sets it again.
- Processing never changes downloads.
- The "Use in HyperSpy" snippet reproduces the view. It loads every plotted spectrum: EELSdb spectra from their HSPY download (`/spectra/{slug}/download/hspy`), which carries their metadata, and the viewer's files by file name, because a page cannot know a file's folder. HyperSpy cannot read TXT, CSV and XDI files, so the code names them in a comment and leaves them out. Each spectrum gets the processing lines (`remove_background(signal_range=(a, b))` with its own window, `smooth_savitzky_golay(...)`, `s / s.data.max()`), then its energy shift as an axis offset. The code ends with `s.plot()` for one spectrum or `hs.plot.plot_spectra([...])` for several, with a log y axis if the plot has one, then `plt.show()`. HyperSpy has no independent y axes, so the overlay shares one axis. For one EELS spectrum, `s.plot(plot_edges=[...], only_edges=...)` marks the edges that the plot shows; `plot_spectra` cannot draw edge markers.
- The code starts with inline script metadata (PEP 723) that lists `hyperspy` and `exspy`, so `uv run` can run it as a file. exSpy provides `EELSSpectrum`: without it, HyperSpy loads EELS files as plain signals and warns.

### Edge-step normalisation

- For X-ray absorption spectra, "Normalise intensity" has the choice "To edge step". `preEdge` and `findE0` in `process.js` reproduce Larch's `pre_edge` and `find_e0` (xraylarch 2026.3.1) with Larch's defaults (`npre=1`, `nvict=0`, `nnorm` from the post-edge range). This is the standard first step of XAS analysis, and it lines up spectra from different detection modes and sources, and EELS ELNES with NEXAFS.
  - E0 is the steepest point of dμ/dE whose two neighbours are also steep, leaving out the first and last 2% of points. Larch then looks again within 75 points of it, on the derivative smoothed with a Lorentzian on a uniform grid (Larch's `smooth`, mirrored at the ends).
  - A line is fitted over [E0 + pre1, E0 + pre2]. A polynomial is fitted to μ minus the line over [E0 + norm1, E0 + norm2], of order 2 for a range over 300 eV, 1 over 30 eV, else 0. step = post(E0) − pre(E0), and the plot shows (μ − pre) / step. "Flatten" gives Larch's `flat`: above E0, the post-edge curve's shape is taken off.
  - The defaults are Larch's: pre1 at the second point, rounded to 5 eV (2 eV with 20 points or fewer before E0), pre2 = pre1 / 2, norm2 at the last point, rounded to 5 eV, and norm1 = norm2 / 15, rounded to 5 eV, at most 25 eV.
  - E0 matches Larch's only if the page copies Larch's details: the search keeps only the points whose sort order steps by one (which drops the last point), the default ranges use Python's rounding (halves to the even neighbour), and below 100 points Larch's energy step is NaN, which `min(1.0, nan)` turns into 1.0.
  - Larch nudges a repeated energy up by 0.5 meV (`remove_dups`). This is not idempotent, and Larch runs it twice before the fits and a third time in the E0 search, which can leave the axis out of order. The page does the same, so traced figures and legacy files with repeated energies give Larch's result.
  - The fits use energies relative to E0. This gives the same polynomial as Larch's fit on absolute energies and keeps the normal equations well conditioned at 7 keV.
- A row under the menu holds E0, the pre-edge range and the post-edge range (both relative to E0) as plain-text number fields, a "Flatten" checkbox and a reset button. An empty field takes Larch's default, which it shows as its placeholder, so the viewer sees the value in use and can start from it. The message under the row gives the edge step and the order of the post-edge polynomial. The plot marks the two fit ranges with capped dashed lines along the bottom, as it marks the background window, and E0 with a short line.
- Compared spectra get the main spectrum's ranges as resolved (its defaults or the typed values), each from its own E0, because spectra from other beamlines are often calibrated a few eV apart. Without this, a compared spectrum over a shorter range would get its own Larch defaults, and possibly a different polynomial order. A typed E0 applies only to the main spectrum. A spectrum that cannot be normalised (fewer than 20 points) is drawn as it is: the message names a compared one, and for the main spectrum the y axis goes back to its unit.
- Smoothing runs first. Like the other normalisations, it clears "Independent y axes".
- HyperSpy has no edge-step normalisation, so the snippet calls Larch's `pre_edge` with the E0 and ranges that the page used for each spectrum, and sets `s.data` to `g.norm` or `g.flat`. The header then lists `xraylarch` too.
- On a legacy diamond NEXAFS spectrum with a noisy pre-edge, `find_e0` puts E0 at 265 eV, 24 eV below the C K edge, in Larch and on the page alike. The page keeps Larch's result, so it agrees with what users get in Larch and Athena, and the viewer types E0 instead. The Analyse tab lists the XrayDB edge energies.

### X-ray edges

- For X-ray absorption spectra, the "Analyse" tab has a table of the edges of the spectrum's elements in its energy range, major and minor (minor in grey, with a "minor" tag, so the difference does not rest on colour): the XrayDB edge energy, the core-hole width (Krause and Oliver 1979 for K and L from Na up, Keski-Rahkonen and Krause 1974 for the others) and the fluorescence yield. Under it, a line credits XrayDB and the three papers, with links.
- `spectrum.js` builds the table from the same edge list as the markers, so it needs no server code.

### Quick quantification

- For core-loss spectra in counts whose record has the beam energy and the collection angle, the page estimates element ratios when it loads (`worker/public/quantify.js`, loaded on demand; not `quant.js`, which ad blockers block as Quantcast's tracking script). The estimate shows in the bar under the plot ("≈ B 46% · N 54%"), and the "Analyse" tab has the table, the window and angles used, the edges left out and the caveats. A "?" next to both links to the documentation page that explains the method and its limits.
- It uses Egerton's integral method: one window Δ for every edge (50 eV, less if the next edge or the end of the data is closer, at least 20 eV), a power law fitted by least squares to log counts over the 30 eV before each onset (from 3 eV before it, and after the previous edge), the counts above it from the onset to onset + Δ, divided by the partial cross-section σ(β, Δ).
- σ comes from exSpy's hydrogenic GOS (Egerton's SIGMAK3 and SIGMAL3), reimplemented in JS: the same tabulated energies, the same q integral (adaptive Simpson in place of scipy's `quad`), Egerton's effective collection angle for a convergent beam, and linear interpolation between energies, as exSpy's spline of order 1. `worker/test/quantify.test.ts` checks ten K and L3 cases against `data/fixtures/quant.json` (from `python/record_quant.py`) to 1e-7, and a spectrum built from the cross-sections gives back its ratio.
- Only K and L2,3 edges have hydrogenic cross-sections. An element with both in range uses its K edge.
- The page quantifies the spectrum as published, not the view, so the result does not change with the plot settings.
- On the seed data, hexagonal BN gives B 46%, N 54%, and LaCoO3 gives O 74%, Co 26% (Co L2,3 and O K). Cr2O3 gives too much Cr, because of the white lines.
- Fitting a model with exSpy in Pyodide was not chosen: it needs HyperSpy loaded (seconds), and exSpy's better cross-sections (Hartree–Slater, Dirac) are separate downloads under their own licences.

### Peak labels

- "Label peaks" runs HyperSpy's `find_peaks1D_ohaver` on the main spectrum after processing. Compared spectra get no labels.
- With the default settings, HyperSpy finds 176 peaks in a noisy core-loss spectrum (YAG, Al K and Y L2,3). The "Sensitivity" slider sets `slope_thresh`, which is the minimum curvature of a peak. Its units are those of the data, so the slider gives it as a fraction of the sharpest curvature in the spectrum: 10^(−value/10), from 0.8 down to 0.001. The page computes that curvature in the same way as `find_peaks_ohaver` (the gradient of a 5-point median filter). The default, 0.1, gives 7 peaks on YAG and only π* and σ* (285 and 292 eV) on graphite. `amp_thresh` stays at HyperSpy's default (10% of the maximum). At these slope thresholds, it changed no result in the tests.
- Other thresholds were tried. A height threshold cannot separate the noise on a falling background from the edges. A threshold relative to the noise (the median curvature) failed on spectra with low counts, where the median filter makes the noise curvature zero.
- On low-loss spectra, the zero-loss peak sets the scale, so plasmons need a high sensitivity. `find_peaks_ohaver` also drops all peaks at energies of 0 or below, so it never finds the zero-loss peak.
- This is the one tool that loads HyperSpy in the browser. HyperSpy runs, without exSpy, in its own Pyodide in a SharedWorker (`peaks-worker.js`). `pyreader.js` pins its version with the others. On the page's thread, the import froze clicks for seconds. In the worker, the longest gap on the page's thread during the load was 13 ms.
- The worker starts when the viewer first ticks the box. While it loads, the plot is blurred under a "Loading HyperSpy, please wait…" overlay. The worker runs one search on dummy data before it reports ready, so that the slow first search is not the viewer's. Later searches take about 10 ms, so the labels follow every change to the processing.
- A load with the downloads in the browser cache still takes about 4 s in Chrome: 0.8 s for Pyodide, numpy and h5py, 1.25 s for micropip to resolve and unpack the wheels, 0.3 s for `import hyperspy.api`, and 1.9 s for the first search. Of that search, 1.35 s is `import scipy.signal`, which `find_peaks_ohaver` needs for its median filter, and 0.3 s is the first `map()`. On an empty cache, the first tick took 5 to 7.5 s.
- The worker is shared, so HyperSpy loads once per browsing session, not once per page. A SharedWorker lives while any page of the site is connected to it. In Chrome, this includes pages kept in the back/forward cache, so it survives a same-tab move to the next spectrum. The second spectrum page labelled its peaks 54 ms after the tick. Where the browser has no SharedWorker, the same script runs as a Worker for each page.
- After a viewer ticks the box once, the browser remembers it (`localStorage` key `peaks-used`). Later spectrum pages then connect to the worker as soon as the plot draws. This starts HyperSpy again if no other page has it loaded. The page never ticks the box for the viewer. Viewers who have not used the tool download nothing.
- The compare reader (`pyreader.js`) keeps its own Pyodide on the page's thread. A page that uses both therefore has two copies of Pyodide in memory.
- HyperSpy fits a Gaussian at each peak to place it between channels. Near the ends of the data, the fit can put a peak outside the data, so the page drops these peaks.
- Each label is the energy to 0.1 eV, above a short tick at the peak. The labels are placed tallest peak first. If the space above the peak is taken by another label or an edge label, the label goes to the right of the top of the peak, then to the left. If all three spots are taken, the peak gets no label. Without the side spots, the tallest peak on YAG lost its label to the Al K edge label next to it.
- The "Use in HyperSpy" snippet prints the peak energies of the main spectrum, with the `slope_thresh` value that the page used.

## Alternatives considered

- **Larch in Pyodide for edge-step normalisation.** The xraylarch wheel holds native libraries and FEFF binaries, and several of its dependencies have no Pyodide wheels, so `import larch` fails in the browser. The JS port is about 150 lines.
- **Sliders for the edge-step ranges**, like the background window. They would need four handles on an axis whose origin, E0, moves when E0 changes. Number fields that show Larch's defaults are simpler and match the numbers in Larch and Athena.
- Tracing a figure from one click on the curve, following its colour outwards column by column. On real figures (JPEG-blurred lines, noise touching axis ticks) the trace jumped onto the axes and stopped at steep edges, and each fix fitted one figure. A drawn stroke tells the tracer where the curve is, and works for any figure.

- **Processing controls in a `<details>` under the plot.** Viewers did not find them.
- **Values at the pointer in the legend.** uPlot shows "--" while the pointer is off the plot, which looks broken. The tooltip shows values only on hover.
- **Zoom on energy only, with y fitted to the visible data.** The selection was a full-height band, but the y range then changed, so the zoom did not match the selection. A mode in which a flat drag zoomed only the energy was also tried. With independent axes it gave scaling that viewers could not predict.
- **A toolbar row above the plot** with "Reset zoom", "Copy image" and "Download". The last two repeated the Export and Download buttons just above it, and the row took space while it did nothing useful.
- **Fit a compared spectrum only when its data covers the whole window.** The default window starts at the reference's first channel, so compared spectra almost never got a fit. Fitting over the covered part of the window, with at least 10 channels, keeps the fit where it makes sense.

## Consequences

- `worker/test/process.test.ts` checks edge-step normalisation against Larch output that `python/record_preedge.py` records (`data/fixtures/preedge.json`): six synthetic K and L2,3 spectra: on even and uneven grids, with and without set ranges, and one with repeated energies. E0, the ranges and the polynomial order must match exactly, and the edge step, the normalised curve and the flattened curve to 1e-9 relative.
- `worker/test/process.test.ts` checks the JS against exSpy output that `python/record_process.py` records. The tolerance is 1e-9 relative, and 1% for Fourier-ratio deconvolution with exSpy's own zero-loss width. The deconvolution's inputs are stored at full precision, because it amplifies rounding.
- For X-ray absorption spectra, HyperSpy integrates differently because the data is not binned. The snippet line for area normalisation would therefore give a slightly different result.
- uPlot sets scales on its first commit. A read of the scales in the same tick as a rebuild returns `null`. Check for `null` before you reuse them.
- These tools are not built:
  - Derivatives.
  - Other deconvolutions (Fourier-log, Richardson–Lucy).
