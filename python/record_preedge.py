# /// script
# requires-python = ">=3.12"
# dependencies = ["xraylarch==2026.3.1"]
# ///
"""Record Larch's pre_edge (E0, edge step, normalised and flattened mu) on synthetic X-ray absorption spectra into
data/fixtures/preedge.json.

worker/public/process.js reimplements pre_edge for the spectrum page; worker/test/process.test.ts checks it against
this file.

    uv run record_preedge.py
"""

import json
from pathlib import Path

import numpy as np
from larch import Group
from larch.xafs import pre_edge

OUT = Path(__file__).resolve().parent.parent / "data" / "fixtures" / "preedge.json"
rng = np.random.default_rng(2)
r = lambda a: [float(f"{v:.10g}") for v in a]
step = lambda e, e0, w: 0.5 + np.arctan((e - e0) / w) / np.pi
peak = lambda e, e0, w: np.exp(-0.5 * ((e - e0) / w) ** 2)

# Hard X-ray K edge on an uneven grid (coarse before, fine across, coarser after the edge), as beamlines scan.
k_x = np.concatenate([np.arange(6900, 7090, 2.0), np.arange(7090, 7150, 0.25), np.arange(7150, 7800, 1.5)])
k_y = 0.4 - 2e-5 * (k_x - 6900) + 1.2 * step(k_x, 7112, 1.5) * (1 - 1.5e-4 * (k_x - 7112).clip(0)) + 0.6 * peak(k_x, 7128, 3)
k_y += 0.03 * np.sin((k_x - 7112).clip(0) / 9) * np.exp(-(k_x - 7112).clip(0) / 300) + rng.normal(0, 2e-3, k_x.size)

# Soft X-ray L2,3 edges with white lines on an even 0.1 eV grid; short post-edge, so Larch fits a line.
l_x = np.arange(690, 760, 0.1)
l_y = 1.0 + 1e-3 * (l_x - 690) + 0.5 * step(l_x, 707.5, 0.4) + 0.25 * step(l_x, 720.5, 0.4)
l_y += 2.0 * peak(l_x, 708.2, 0.6) + 0.9 * peak(l_x, 721.2, 0.7) + rng.normal(0, 4e-3, l_x.size)

# Under 100 points, a short pre-edge and a post-edge too short for a line: Larch's other branches.
c_x = np.arange(280, 320, 0.5)
c_y = 0.2 + 0.8 * step(c_x, 287, 0.5) + 1.5 * peak(c_x, 285.3, 0.4) + rng.normal(0, 3e-3, c_x.size)

# Repeated energies at the edge, as in traced figures: Larch's remove_dups runs on them three times.
d_x = np.sort(np.concatenate([l_x, l_x[170:178:2]]))
d_y = np.interp(d_x, l_x, l_y) + rng.normal(0, 4e-3, d_x.size)

cases = [
    ("K edge, defaults", k_x, k_y, {}),
    ("K edge, set ranges", k_x, k_y, dict(e0=7115.0, pre1=-150.0, pre2=-40.0, norm1=50.0, norm2=500.0)),
    ("L2,3 edges, defaults", l_x, l_y, {}),
    ("L2,3 edges, set ranges", l_x, l_y, dict(pre1=-15.0, pre2=-5.0, norm1=20.0, norm2=45.0)),
    ("C K edge, few points", c_x, c_y, {}),
    ("L2,3 edges, repeated energies", d_x, d_y, {}),
]
out = []
for name, x, y, opts in cases:
    # Larch sees the rounded values the test reads.
    x, y = np.array(r(x)), np.array(r(y))
    g = Group()
    pre_edge(x, y, group=g, **opts)
    out.append({
        "name": name, "x": x.tolist(), "y": y.tolist(), "options": opts,
        "e0": g.e0, "edge_step": g.edge_step, "nnorm": g.pre_edge_details.nnorm,
        **{k: getattr(g.pre_edge_details, k) for k in ("pre1", "pre2", "norm1", "norm2")},
        "norm": r(g.norm), "flat": r(g.flat),
    })
    print(f"{name}: e0 {g.e0}, step {g.edge_step:.5g}, nnorm {g.pre_edge_details.nnorm}")
OUT.write_text(json.dumps(out) + "\n")
print(f"wrote {OUT}")
