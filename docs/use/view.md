---
title: View a spectrum
description: Read a spectrum page on EELSdb, use its plot, compare other spectra with it, adjust the view and export an image of the plot.
---

Each spectrum has its own page, at an address such as [`/spectra/graphite/`](/spectra/graphite/).
The page shows the plot of the spectrum, the contributor's comments and all its metadata.

At the top of the page are the title, the reference number (such as EELSDB-0042), the type of spectrum and the formula.
Click the reference number to copy the spectrum's permanent link, `https://eelsdb.eu/EELSDB-0042`, which you can quote on a poster or a slide.
The **Beam energy and angles known** label tells you that the beam energy and both semi-angles are recorded.
You need these values to compare fine structure between spectra or to do quantification.

The contributor's comments are in the box below the title.

## Use the plot

- Drag a box on the plot to zoom in to it. To zoom out again, click **Reset zoom** in the top-right corner of the plot, double-click the plot, or press Esc when the plot has focus. The **Reset zoom** button shows only while you are zoomed in.
- Right-click the plot, or touch and hold it on a phone or tablet, for a menu:
  - **Reset zoom**.
  - **Copy image** copies the plot as an image, in the format and background chosen under **Export**.
  - **Copy or download data…** opens the download choices, with the version on the plot selected.
  - **Copy energy** copies the energy at the point where you opened the menu. The menu item shows the value, for example "Copy energy (284.53 eV)".

  From the keyboard, press Shift+F10 when the plot has focus.
- Hold the pointer over the plot to see the energy, and the intensity of each spectrum at that energy.
- **Edge onsets (exSpy)** marks the onset energy of each listed edge, from the exSpy edge table.
- **Minor edges** adds the weaker edges of the same elements.
- **Show** switches between the main spectrum and its processed versions, for example oscillator strength, if the contributor added them. It also lists the other spectra that the contributor added, such as the same area after beam damage.
- For core-loss spectra, an estimate of the element ratios shows next to these settings when the page can calculate one. See [Quick quantification](/docs/use/quantify/).

The y axis shows the name of the sample and the unit, for example "Graphite (counts)".

## Compare with other spectra

The **Compare spectra** box is below the plot, on the left.

To compare with another EELSdb spectrum, click the **Or an EELSdb spectrum** search field.
It lists spectra whose energy range overlaps this one, with those that share an edge or an element first.
Type a name or a formula to search, then choose a spectrum.

To compare with your own files, click **Compare with your spectra** and choose one or more files, or drag the files onto the plot.
EELSdb reads MSA, CSV, text, DigitalMicrograph, Velox EMD, HyperSpy and XDI files.
Your browser reads the files. EELSdb does not upload them.
A file that does not overlap the energy range of this spectrum would not show on the plot, so EELSdb does not add it and says why.

### Trace a spectrum from a published figure

To compare with a spectrum that you only have as a figure, for example in a paper, take a screenshot of the figure.
Paste it on the spectrum page, drag it onto the plot, or choose it with **Compare with your spectra**.

1. Click a tick on the energy axis that has a number under it, and type that number. A dashed line follows the pointer to show where the tick goes. A blue handle above the figure marks the tick: drag it, or select it and press the arrow keys, to fine-tune it.
2. Click a second tick, well away from the first, and type its number.
3. Draw over the curve you want, from one end to the other, with the mouse or a finger. Cover the tops of the peaks too. EELSdb traces the line under your drawing and shows the trace in pink.
4. If the trace misses part of the curve, draw over that part again. **Clear the drawing** starts the drawing again and keeps the ticks.
5. Change **Name in the legend** if you like. It starts as the file name.
6. Click **Add to the plot**.

The steps on the left show what to do next. If the trace falls outside the energy range of this spectrum, usually because of a typing error in a tick's energy, a warning says so and EELSdb does not add it.

The trace covers only the part of the curve that you drew over. It ignores axes, labels and other curves outside your drawing, and takes the colour of the line under the middle of it.
The trace starts with the height of this spectrum over the same energies, because the figure's own intensity scale is unknown.
Your browser does the tracing. EELSdb does not upload the screenshot.

Each compared spectrum has its own colour.
The list in the box shows the compared spectra, and the legend below the plot names them.
To move a spectrum along the energy axis, type a value in its **shift** field.
Click **Remove** to take a spectrum away.

### Independent y axes

When you compare spectra, **Independent y axes** shows at the bottom of the **Adjust the plot** box.
It is on by default.
With it on, each compared spectrum has its own y axis on the right, in its colour, with its name and unit:

- Drag the top half of that axis up or down to move its maximum.
- Drag the bottom half to move its minimum.
- Double-click the axis to reset it.

When you hold the pointer over an axis, the half that a drag moves is tinted.
When you zoom, the compared spectra keep their position relative to the reference.
Clear **Independent y axes** to plot them on the same axis as the reference.

## The tools box

The box below the plot, on the right, has three tabs:

- **Adjust the plot**: settings that change what the plot shows.
- **Analyse**: quick quantification, for core-loss spectra, and peak labels.
- **Use in HyperSpy**: Python code that does the same in HyperSpy.

## Adjust the plot

These settings change only what the plot shows. Downloads always contain the original data.
Compared spectra get the same settings, each on its own data.

- **Background**, for core-loss spectra only, fits a power law to the background before the edge, as exSpy does.
  - **Show power-law fit** draws the fit of each spectrum as a dashed line in its colour.
  - **Subtract power law** subtracts the fit from each spectrum.
  - Set the fit window with the two handles of the slider, or click one of the energies and type a value.
  - The reset button next to the energies sets the window back to the default: from the start of the data to just before the first major edge.
  - The plot marks the window with a dashed line along the bottom. While you drag a handle, the plot also shades the window.
  - A compared spectrum is fitted over the part of the window that its data covers. If fewer than 10 of its data points are in the window, it is not fitted or subtracted.
  - If no power law fits the window of the main spectrum, a message under the settings tells you. Pick a wider window before the edge.
  - **Subtract, then Fourier-ratio deconvolution** shows only for core-loss spectra that have a low-loss spectrum of the same area: the low-loss file the contributor uploaded, or else an associated low-loss spectrum. It subtracts the background, then removes plural scattering with the low-loss spectrum, as exSpy's `fourier_ratio_deconvolution` does. The message under the settings names the low-loss spectrum and the width of its zero-loss peak. An associated spectrum may not be from the same area of the specimen: check its page. Deconvolution adds noise, mainly at high energies. Compared spectra get only the background subtraction. If the spectrum is already background subtracted, the option is called **Fourier-ratio deconvolution** and does not fit a background.
- **Smoothing** applies a Savitzky–Golay filter. Drag the slider, or click the value and type the number of points, an odd number from 3 to 51.
- **Normalise intensity** divides each spectrum by its maximum or by its area. This clears **Independent y axes**, because the spectra then have the same units. If the page cleared it, setting normalisation back to **Off** turns it on again.
- **Log intensity scale** shows the y axis on a log scale. The plot does not show values at or below zero.
## Analyse

- **Quick quantification**, for core-loss spectra, estimates the ratio of the elements from their K and L2,3 edges. It runs by itself when the page opens. The **?** next to the title links to [how it is calculated, and why to treat it with care](/docs/use/quantify/).
- **Label peaks** finds the peaks of the main spectrum with HyperSpy and labels each one with its energy in eV.
  - HyperSpy runs in your browser. The first time you tick the box, it takes a few seconds to load, and the plot is blurred until it is ready. HyperSpy then stays loaded while you move from one spectrum to the next, so the box answers at once. After you have used it once, spectrum pages also load HyperSpy in the background when they open. They do not tick the box for you.
  - **Sensitivity** sets how sharp a peak must be, compared with the sharpest peak in the spectrum. Drag it left for fewer peaks and right for more.
  - The peaks are found after the other settings, so smoothing removes peaks that come from noise.
  - A label goes above its peak, or beside the top of the peak if another label is in the way. If there is no space, the peak gets no label. Taller peaks get their labels first.
  - Compared spectra do not get labels.
  - On low-loss spectra, the zero-loss peak is much sharper than the plasmon peaks, so the plasmons get labels only at a high sensitivity. HyperSpy never finds the zero-loss peak, because it ignores peaks at 0 eV or below.

The steps run in this order: background, Fourier-ratio deconvolution, smoothing, normalisation. Peak labels come last.

## Use in HyperSpy

The **Use in HyperSpy** tab is next to **Adjust the plot**.
It shows the Python code that downloads the spectrum as a HyperSpy file (or an MSA file, if there is none) and loads it in HyperSpy (see [Load spectra in Python](/docs/use/python/)).
The code also has the HyperSpy lines that give the same result as your **Adjust the plot** settings, so you can do the same processing in a notebook.
If you compare spectra, the code loads them too and plots them all on one axis, because HyperSpy has no independent y axes.
Your own files load by their file name. Change the path if the file is in another folder.
HyperSpy cannot read CSV, text and XDI files, so the code leaves them out.
For one spectrum, the plot also marks the same edge onsets as the page, from the exSpy edge table.
If **Label peaks** is on, the code prints the peak energies of the main spectrum.
With Fourier-ratio deconvolution, the code downloads the low-loss spectrum and calls `fourier_ratio_deconvolution`.

The code starts with a short header that lists HyperSpy and exSpy.
Save the code as a file, for example `spectrum.py`, and run it with `uv run spectrum.py`: [uv](https://docs.astral.sh/uv/) installs both packages for you.
In a notebook, install `hyperspy` and `exspy` first. Without exSpy, HyperSpy loads the files as plain spectra and gives a warning.

## Copy or export the plot

Click **Export**.

- **Link to this spectrum** shows the permanent link, with the reference number. Click **Copy** to copy it.
- Under **Image of the plot**, choose the **Format** (PNG or SVG) and the **Background** (light or dark). Then click **Copy image** to paste it into slides or a document, or **Save image** to save a file. Some browsers cannot copy SVG images: **Copy image** is then unavailable for SVG.

To get the data, use **Download** (see [Download and cite spectra](/docs/use/download/)).

The image shows the plot as it is on the page: the area you zoomed to, the edge markers, the peak labels, any spectra you compare with it and the settings from **Adjust the plot**.
If you changed the settings, the image says which processing it shows.
It has the title of the spectrum and its address at the top.

## Read the metadata

Below the plot, the metadata is in sections:

- **Specimen**: formula, elements, edges, source and purity, keywords.
- **Acquisition**: microscope, detector, beam energy, angles and the other settings. Each value shows where it came from (see [Beam energy and angles](/docs/share/beam-energy-and-angles/)).
- **Treatment**: corrections and deconvolutions applied to the data.
- **Reference**: the paper the spectrum comes from, if there is one.
- **Associated spectra**: related spectra, for example the low-loss spectrum of the same specimen.
- **Other spectra from the contributor**: related spectra uploaded with this one, such as the same area after beam damage, each with the contributor's comment.
- **Metadata from the file**: every tag in the uploaded file, for spectra reviewed on the new site. A person has not checked these values.

To download the data or cite the spectrum, see [Download and cite spectra](/docs/use/download/).
