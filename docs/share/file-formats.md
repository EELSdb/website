---
title: File formats
description: The spectrum files that EELSdb accepts, what it reads from each one, and how to prepare a two-column text file.
---

EELSdb accepts files of up to 50 MB in these formats, and reads these values from them:

- DigitalMicrograph (`.dm3`, `.dm4`): The spectrum, the energy axis, and the beam energy, angles, exposure and number of frames when the file records them.
- EMSA/MSA (`.msa`, `.emsa`): The spectrum, the energy axis, and the `#BEAMKV`, `#CONVANGLE`, `#COLLANGLE`, `#PHASE` and `#REFERENCE` header fields.
- Velox EMD (`.emd`): The spectrum and the acquisition values in the file.
- HyperSpy (`.hspy`): The spectrum and the acquisition values in the signal's metadata.
- Two-column text (`.txt`, `.csv`): Energy in the first column, intensity in the second.
- Corex gas-phase EELS (`.os`): The raw spectrum in the second column, and the name, formula, edges and reference in the header.

For X-ray absorption spectra, EELSdb also reads:

- XAS Data Interchange (`.xdi`): The energy column, the absorption column, and the facility, beamline, monochromator and sample fields.
- SPEC scan files (`.spec`, `.spc`): The first scan that has an energy column.
- Athena project files (`.prj`): The first spectrum in the project. If the project holds more than one, upload each as its own submission (export it from Athena as XDI).
- NeXus and other HDF5 files (`.nxs`, `.h5`, `.hdf5`): An NXxas entry, or else a data group whose axis is an energy.
- Beamline column files (`.dat`, `.xmu`, `.nor`): Text with a line of column labels before the numbers.
- aXis2000 (`.xas`): The absorption in the second column, and the name, formula, edges, comments and reference in the header. If the file holds more spectra in further columns, EELSdb reads only the first.

In all of these, EELSdb takes the absorption from a column named `mutrans`, `mufluor`, `mu`, `xmu` or `norm…`. If there is none, it calculates ln(I0/It) from the `i0` and `itrans` (or `it`) columns, or If/I0 from the `i0` and `ifluor` columns, as Larch does. Check the plot on the submit form: if it shows the wrong column, export the spectrum from your software as two columns or as XDI with a `mutrans` or `mufluor` column.

When it reads a file, EELSdb puts the energy axis in increasing order and drops a repeated energy, keeping its first point. The file checks say when this happens. If the energy steps are not all equal, the spectrum page shows the step as "variable".

EELSdb stores the file that you upload without a change.
At review, the moderator adds an MSA file and a HyperSpy file made from it.
The moderator also adds a JSON file with all the metadata in your file. The spectrum page shows this metadata, and marks it as not checked by a person.

## Spectrum images

EELSdb does not store spectrum images (data cubes) or stacks of spectra.
They are too large, and a spectrum from a scanned area is often not a good reference.
Extract one spectrum, for example the sum over a uniform area, and upload that.
The file checks give an error for a spectrum image.

## Processed versions

You can add other versions of the same spectrum, each in a separate file:

- the raw data of a background-subtracted spectrum;
- oscillator strength;
- oscillator strength, smoothed;
- optical density per nm (X-ray absorption scaled to 1 nm of the material at its standard density, sometimes called "OD1");
- smoothed;
- with an impurity removed, for example air.

Drop the files with the spectrum, then choose the version under the plot of each file, in **This file is**.
The spectrum page shows each version in the plot and offers it for download.
If you send the spectrum as raw data and background subtracted, the background-subtracted file is the main file.
Otherwise, upload the spectrum with the least processing as the main file.
If you have only a version in oscillator strength or optical density per nm, that file can be the spectrum: choose its version in **This file is**, and the form sets the intensity units to match.

## Other spectra

You can also add up to three related spectra that are not versions of this one, for example the same area after a longer exposure, to show beam damage.
Choose **Other (with a comment)** in **This file is**, and type what the spectrum shows in **Comment**, for example "same area after 60 s of beam exposure".
The comment is required.
The spectrum page lists these files with their comments, can plot them, and offers them for download.
They share the metadata of the main spectrum. A spectrum of a different specimen, or with different settings that matter, needs its own submission.

## DigitalMicrograph files often lack the beam energy

On many microscopes, DigitalMicrograph is not connected to the microscope.
The `.dm3` or `.dm4` file then has no beam energy and no angles, or it has old values that someone typed by hand.
The form fills in the values it finds in the file. Check them before you submit.

To get the missing values, add a companion file from the same session (see the next section), or choose an [instrument profile](/docs/share/instrument-profiles/).

## Companion files

A companion file is a second file from the same session, for example a survey image.
EELSdb reads the beam energy and often the convergence angle from it.
It accepts `.emd`, `.ser`, `.emi`, `.dm3` and `.dm4` companion files.

## Two-column text files

A text file needs one row for each data point: the energy in eV, then the intensity.
Separate the two columns with spaces, a tab, a comma or a semicolon.
EELSdb ignores lines that do not start with a number, so a header line is fine:

```txt title="spectrum.txt"
Energy (eV)  Counts
280.0  1523
280.1  1519
280.2  1531
```

The energy values must increase from row to row.
To check that a file reads correctly, load it the way EELSdb does. Click **Run code** to run this example in the page:

```py runnable
from io import StringIO

import numpy as np

text = """Energy (eV)  Counts
280.0  1523
280.1  1519
280.2  1531
"""

rows = [line for line in text.splitlines() if line[:1].isdigit() or line[:1] in "+-."]
energy, counts = np.loadtxt(StringIO("\n".join(rows)), delimiter=None, unpack=True)
print(f"{energy.size} points from {energy[0]} to {energy[-1]} eV")
print("Energy increases:", bool(np.all(np.diff(energy) > 0)))
```

Replace the text with the first lines of your own file. For a comma or semicolon separator, add `delimiter=","` or `delimiter=";"`.

For a full check of a file, add it on the [submit form](/submit-data/). The form reads the file in your browser and shows the [checks](/docs/share/checks/) before you send anything.
