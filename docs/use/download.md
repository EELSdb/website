---
title: Download and cite spectra
description: Download one spectrum or the whole database, the licences, and how to cite the contributor and EELSdb.
---

You can download any published spectrum without an account.
Most spectra are open data, under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/).

## Download one spectrum

1. Open the spectrum page.
2. Click **Download**. The dialog shows a citation for the spectrum.
3. Copy the citation, or open **BibTeX** and copy the BibTeX entry.
4. Choose a format, then click **Download** followed by the file name. To paste the data into another program instead, click **Copy to clipboard**: it copies the file's text exactly as it would be downloaded. HyperSpy files, and original files that are not text, cannot be copied.

The formats are:

- **MSA**: EMSA/MAS text with the beam energy and the angles in the header. It opens in HyperSpy, DigitalMicrograph and most EELS software.
- **CSV**: two columns, the energy in eV and the intensity.
- **JSON**: the data and all the metadata on the spectrum page, in the [API v2](/docs/use/api/) format.
- **HyperSpy**: an `.hspy` file that loads in HyperSpy with the beam energy, the angles and the DOI in its metadata.
- **Original file**: the file as the contributor uploaded it.

X-ray absorption spectra have XDI in place of MSA and HyperSpy:

- **XDI**: XAS Data Interchange text, which Larch, Athena and most XAS software read. The header has the edge, the facility, beamline and monochromator, and EELSdb's own fields (reference number, address, licence, DOI) in an `EELSdb` namespace. XDI names one subshell per edge, so an L2,3 edge is written as L3; all the edges are in `EELSdb.edges`.

In Larch, `read_xdi` loads the file: `g = read_xdi("graphite.xdi")`, with the absorption in `g.mu` or in the array named in `Column.2`.

EELSdb makes the MSA, CSV, JSON and XDI files from the stored data when you download them, so every spectrum has them, whatever format it was uploaded in.
Their addresses do not change, so you can use them in scripts: for example `https://eelsdb.eu/spectra/graphite/download/csv`.
The HyperSpy file has an address of the same form: `https://eelsdb.eu/spectra/graphite/download/hspy`.
If a spectrum has processed versions, such as oscillator strength, the download window lists them. The version on the plot is checked. Check more versions to download one file for each. The MSA, CSV, JSON and XDI addresses of a version end in `?version=` and the version's code, for example `?version=os`. The HyperSpy file holds only the main spectrum, so to download it, check only the main spectrum. The original file is the upload as it is.

## Download everything

The [bulk download](/downloads/) page links to one zip file with:

- a folder for each public spectrum, with its files and its metadata;
- the metadata of all spectra, in the [API v2](/docs/use/api/) format, as `metadata.json`;
- a README with the licence and the citation.

The zip comes from GitHub: it is the [eelsdb-spectra](https://github.com/EELSdb/eelsdb-spectra) repository, which a daily job updates from EELSdb.
To keep a copy up to date, clone the repository and run `git pull`: it fetches only the spectra that changed.
To get only some spectra, use the [API](/docs/use/api/) instead.

## What the licence lets you do

The ODbL lets you copy, share and adapt the spectra, also for commercial use, if you:

- credit the EELS Data Base and the contributors;
- share an adapted database under the same licence.

Some spectra have a different licence. The download dialog and the `licence` field in the [API](/docs/use/api/) show it.

## Cite a spectrum

Each spectrum has a reference number, such as EELSDB-0042, after its title. Click it to copy the spectrum's permanent link. Use it to point people to the spectrum on a poster or a slide: `eelsdb.eu/EELSDB-0042` opens its page. The citation includes it.

Cite two things:

1. The contributor's paper, if the spectrum has one. The download dialog and the **Reference** section of the spectrum page show it.
2. The EELS Data Base paper:

   > Philip Ewels, Thierry Sikora, Virginie Serin, Chris P. Ewels and Luc Lajaunie. A complete overhaul of the electron energy-loss spectroscopy and X-ray absorption spectroscopy database: eelsdb.eu. *Microscopy and Microanalysis* 22, 717–724 (2016). [doi:10.1017/S1431927616000179](https://doi.org/10.1017/S1431927616000179)

The [How to cite](/docs/about/citation/) page has the same citation and a BibTeX entry.
