---
title: "0016. Edge suggestions"
description: "A numpy detector adds the edges it finds to the submission; the contributor removes any that are wrong. EELS uses exSpy's edge table, X-ray absorption XrayDB's."
adr:
  date: 2026-10-21
---

## Context

Contributors list the absorption edges in their spectrum, for example `C K, Fe L2,3`. Mistakes are common, and many contributors do not know the exact labels. HyperSpy and exSpy do not detect edges. They only look them up, with `get_edges_near_energy`, `print_edges_near_energy`, `edges_at_energy()`, and `add_elements` with `plot_edges`. The browser does not load exSpy or scipy ([ADR 0003](/docs/adr/0003-small-browser-python-stack/)).

## Decision

- The edge table depends on the technique:
  - EELS spectra use the pinned copy of exSpy's `eels_binding_energies.json`, with the local changes that `worker/public/eels_binding_energies.README.md` lists.
  - X-ray absorption spectra use the X-ray edge energies of XrayDB (public domain), which are those of Elam, Ravel and Sieber (2002). `python/export_xraydb.py` exports XrayDB's `xray_levels` and `corelevel_widths` tables once to `worker/public/xray_edges.json`, and `xray_edges.README.md` pins the XrayDB version. No Python runs in the browser for it.
  - The XrayDB file has the shape of the exSpy file, so the checks, the submit form, the review page, the spectrum page and the thumbnails read either one. Each level also has its core-hole width and fluorescence yield, which the spectrum page shows ([ADR 0029](/docs/adr/0029-spectrum-page-tools/)).
  - In the XrayDB file, K, L2, L3, M4 and M5 are "Major" and the other levels are "Minor". Levels below 10 eV are left out, because XrayDB lists valence levels there (Fe M4 and M5 at 2 eV).
  - The submit form follows the spectrum type: a change of type changes the table, the edge list offers only the edges of the current table, and the edges are suggested again. If the XrayDB file fails to load, X-ray absorption falls back to the exSpy table, so the form still works.
  - `export_xraydb.py` uses xraydb's public functions (`xray_edges`, `core_width`), not its SQLite schema.
- Stored edge labels are the same for both techniques: L2 and L3 are one label, "L2,3", and M4 and M5 are "M4,5" ([ADR 0007](/docs/adr/0007-data-model/)).
- `checks.detect_edges` suggests onsets on core-loss spectra. It uses numpy only and lives in `python/eelsdb/checks.py`. It works as follows:
  - It puts the data on a uniform grid. If the data looks background-subtracted, it adds an offset. The test for this is a minimum below twice the channel noise.
  - It compares the local log-log slope with a power law. It fits the power law over the 20 eV before each point, with 1 eV Gaussian smoothing. Slope peaks are onsets, and the detector reports each onset at the steepest rise. Running sums make the fit O(n), so it takes at most about 6 ms per file.
  - It computes confidence = (1 − e^(−jump/0.2)) × min(1, slope SNR/3) × min(1, jump/counting noise/5). Here, jump is ln(data / extrapolated background) over the next 10 eV.
  - It returns only onsets with confidence ≥ 0.5, and at most 6. It merges onsets within 10 eV. It drops a rise within 50 eV after a stronger edge (at least twice as strong) as fine structure.
  - It returns nothing for low-loss, zero-loss and X-ray absorption spectra. It also returns nothing for fewer than 50 points or for a non-increasing axis.
- `checks.edges_near` lists candidate labels within ±15 eV. It groups subshells into stored labels (L2 + L3 → L2,3). It ranks the candidates in this order:
  1. "Major" edges first.
  2. Distance, in 5 eV steps.
  3. K, L2,3 and M4,5 before other shells. With this rule, C K beats Ru M4,5 at 282 eV.
- The submit form adds edges to the edges field at once, with no confirmation:
  - For each detected onset, the first candidate whose element is in the Elements field, else the top candidate.
  - The major edges ("Major" in the table) of each listed element whose onset is in the energy range of the spectrum, for every spectrum type. Minor edges are only added by hand.
- Elements and Edges are chip fields over their text fields. Elements works like the browse filter: a typed symbol or name becomes a chip at a space, a comma or Enter. In Edges, the contributor types an element and picks one of its edges, major or minor. The list shows the typed element first, then the edges of listed elements, then the edges in the range of the spectrum.
- The edge chips in the form, the chips under the plot and the plot markers show the same field. A click on a chip removes the edge.
  - A removed edge stays removed, even when the detector runs again after a change of spectrum type or elements.
  - Added edges that are no longer wanted (after a change of type or elements) or that came from a file that is no longer the spectrum leave the field. Removing an element removes the edges that it added.
  - A click on a marker offers Remove or a nearby label instead. A click on the plot lists nearby candidates to add. Both lists show the candidates of listed elements first.
  - Each marker sits at the table onset of the lowest subshell of its label. The contributor cannot drag markers, because the site stores edges as labels only ([ADR 0007](/docs/adr/0007-data-model/)).
- On the files step, the plot and the edge list sit in the card of the spectrum file, so it is clear which file they belong to. From the next step on, they sit beside the form.
- The edges text field stays the source of truth. The reasons are accessibility, exactness and a fallback when Pyodide fails.
- The site does not suggest edges automatically for legacy spectra ("being too clever").

## Research: tuning on the 188 legacy core-loss files

- The detector finds 172 of 214 listed major edges in range. The misses have almost no pre-edge, or are weak M4,5 or high-energy L edges.
- 190 of 243 suggestions match a listed element. Some "unmatched" suggestions are real edges that the contributor did not list, for example O K in CrC.
- The expected failures are chemical shifts and weak M4,5 edges. Because of chemical shifts, the label menu matters more than the position.
- The weak points are unlikely candidates (Pu N6,7, At N4,5) and false positives (Sn M4,5 on SrTiO3). Candidates of the listed elements come first, which fixes the first kind when the contributor lists the elements.
- EELS onsets and X-ray edge energies are close but not the same. Fe L3 is at 708 eV in exSpy and 706.8 eV in XrayDB, and Fe L2 at 721 and 719.9 eV. For L2,3 edges 10 eV apart or less, exSpy gives L2 and L3 the same onset, and XrayDB keeps them apart.
- The exSpy table has gaps. For example, it has no S K edge (2472 eV). EELSdb's copy adds 32 major edges below 4.5 keV, and L1 for each element that gains L2,3, with onsets from Elam et al. (2002), and corrects some wrong onsets. These changes are not in exSpy. `worker/public/eels_binding_energies.README.md` lists them.

## Alternatives considered

- Run `xraydb` in Pyodide for X-ray absorption spectra. It works, but it pulls in scipy and sqlalchemy, about 19 MB on top of numpy. A JSON export of the two tables is about 150 kB and needs no Python.
- Store the X-ray edges as XrayDB names them (L3 and L2 as two edges). Then one edge would have two labels across EELSdb, and a search for `Fe_L2,3` would miss X-ray absorption spectra. The XDI download already maps L2,3 to L3, the name XAS software expects ([ADR 0040](/docs/adr/0040-x-ray-absorption-formats/)).

- Show detections as suggestions that the contributor adds one by one. In testing, it was not clear what to do with them, and most detections are right (190 of 243 match a listed element). Adding them at once costs a Remove click for each wrong one. A wrong edge that nobody removes reaches the moderator, who checks the edges in review.
