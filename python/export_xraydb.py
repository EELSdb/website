# /// script
# requires-python = ">=3.12"
# dependencies = ["xraydb==4.6.2"]
# ///
"""Export XrayDB's X-ray edge table to worker/public/xray_edges.json, for X-ray absorption spectra.

The file has the same shape as eels_binding_energies.json, so the spectrum page, the submit form and the checks read
either. Each level also has its core-hole width and fluorescence yield. Update the version in
worker/public/xray_edges.README.md when you bump xraydb.

    uv run export_xraydb.py
"""

import json
import re
from pathlib import Path

import xraydb

OUT = Path(__file__).resolve().parent.parent / "worker" / "public" / "xray_edges.json"
# The edges NEXAFS and XANES are measured at; the others are listed but not marked by default.
MAJOR = {"K", "L2", "L3", "M4", "M5"}

elements = {}
for z in range(1, 119):
    el = xraydb.atomic_symbol(z)
    edges = xraydb.xray_edges(el)
    if not edges:
        continue
    widths = xraydb.core_width(el)
    for level, edge in edges.items():
        # Below 10 eV XrayDB lists valence levels (Fe "M4" and "M5" at 2 eV), not edges anyone measures.
        if edge.energy < 10:
            continue
        elements.setdefault(el, {})[level] = {
            "onset_energy (eV)": edge.energy,
            "relevance": "Major" if level in MAJOR else "Minor",
            "core_hole_width (eV)": widths.get(level),
            "fluorescence_yield": edge.fyield,
        }

version = re.search(r"XrayDB Version: ([\d.]+)", xraydb.get_xraydb().get_version())[1]
# One element per line: small to serve, and a diff shows which elements changed.
rows = ",\n".join(f" {json.dumps(el)}: {json.dumps(levels, separators=(',', ':'))}" for el, levels in elements.items())
OUT.write_text(f'{{"source": "XrayDB {version} (xraydb {xraydb.__version__})",\n"elements": {{\n{rows}\n}}}}\n')
print(f"wrote {sum(map(len, elements.values()))} levels of {len(elements)} elements to {OUT}")
