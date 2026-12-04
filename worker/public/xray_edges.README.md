# xray_edges.json

X-ray edge energies, core-hole widths and fluorescence yields from XrayDB, used for the edge markers, the edge table and the edge suggestions of X-ray absorption spectra. EELS spectra use `eels_binding_energies.json`.

- Source: XrayDB 10.0, from the `xraydb` 4.6.2 Python package (https://github.com/xraypy/XrayDB), exported by `python/export_xraydb.py`. Re-run that script when you bump `xraydb`, and update the version here.
- Licence: public domain (XrayDB).
- Edge energies and fluorescence yields: the `xray_levels` table, from W. T. Elam, B. D. Ravel and J. R. Sieber (2002), *Radiation Physics and Chemistry* 63, 121–128, https://doi.org/10.1016/S0969-806X(01)00227-4.
- Core-hole widths: the `corelevel_widths` table, from M. O. Krause and J. H. Oliver (1979), *J. Phys. Chem. Ref. Data* 8, 329, https://doi.org/10.1063/1.555595, for K and L levels of Z > 10, and from O. Keski-Rahkonen and M. O. Krause (1974), *Atomic Data and Nuclear Data Tables* 14, 139, https://doi.org/10.1016/S0092-640X(74)80020-3, for the others.

The file has the shape of `eels_binding_energies.json`, so the same code reads either. Each level's `onset_energy (eV)` is its X-ray edge (binding) energy. `relevance` is `Major` for K, L2, L3, M4 and M5, the edges that NEXAFS and XANES measure, and `Minor` for the others. XrayDB lists L2 and L3 (and M4 and M5) as separate levels. Levels below 10 eV are left out: XrayDB lists valence levels there (Fe M4 and M5 at 2 eV), not edges.
