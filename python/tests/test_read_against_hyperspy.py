"""read_any() must give the same spectrum and acquisition values as HyperSpy for every sample file.

read_any() calls RosettaSciIO without HyperSpy (ADR 0003), so it repeats the steps HyperSpy runs after RosettaSciIO. These tests
find a step it misses. Run `uv run download_samples.py` first; files you put in data/cache/samples/ by hand are checked too.
"""

import importlib
import re
import warnings
from pathlib import Path

import numpy as np
import pytest
import rsciio

from eelsdb.io import READERS, UNIT_SCALE, _read_any

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "data" / "cache" / "samples"
NEEDS_SPARSE = pytest.mark.xfail(raises=(ModuleNotFoundError, ValueError), strict=True,
                                 reason="Velox files with an EDS stream need `sparse`, which needs numba, which Pyodide lacks")
FILES = [pytest.param(p, id=str(p.relative_to(SAMPLES)), marks=NEEDS_SPARSE if "velox" in p.name.lower() else ())
         for p in sorted(SAMPLES.rglob("*")) if p.suffix.lower() in {*READERS, ".msa"}] if SAMPLES.exists() else []
HEADER = {
    "beam_energy_kv": "beam_energy",
    "convergence_mrad": "convergence_angle",
    "collection_mrad": "Detector.EELS.collection_angle",
    "exposure_s": "Detector.EELS.exposure",
    "frames": "Detector.EELS.frame_number",
}
# Each part of a signal that RosettaSciIO returns and _read_any() handles. A new part is a step that HyperSpy runs and we skip.
KNOWN_PARTS = {"data", "axes", "metadata", "original_metadata", "post_process", "mapping"}


def energy_scale(units, path):
    """read_any() reads "Energy Loss (eV)" as eV, and blank MSA units as eV too; HyperSpy keeps them as text."""
    m = re.search(r"\b(keV|eV|meV)\b", units or "")
    return UNIT_SCALE[m.group(1)] if m else 1.0 if path.suffix.lower() == ".msa" and not units else None


def hyperspy_spectrum(path):
    import hyperspy.api as hs

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        loaded = hs.load(path)
    signals = loaded if isinstance(loaded, list) else [loaded]
    spectra = [s for s in signals if s.axes_manager.signal_dimension == 1 and energy_scale(s.axes_manager.signal_axes[0].units, path)]
    return next((s for s in spectra if s.metadata.Signal.signal_type == "EELS"), spectra[0] if spectra else None)


@pytest.mark.parametrize("path", FILES)
def test_read_any_matches_hyperspy(path):
    ours, theirs = _read_any(path), hyperspy_spectrum(path)
    if theirs is None:
        assert ours.energy is None
        return
    axis = theirs.axes_manager.signal_axes[0]
    np.testing.assert_allclose(ours.energy, axis.axis * energy_scale(axis.units, path), rtol=1e-9)
    np.testing.assert_allclose(ours.intensity, theirs.data.reshape(-1, theirs.data.shape[-1]).sum(axis=0), rtol=1e-6)
    for key, path_ in HEADER.items():
        expected = theirs.metadata.get_item(f"Acquisition_instrument.TEM.{path_}")
        got = ours.header.get(key)
        if expected is None:
            assert got is None, key
        else:
            assert got is not None and float(got) == pytest.approx(float(expected)), key


@pytest.mark.parametrize("path", [p for p in FILES if p.values[0].suffix.lower() in READERS])
def test_rsciio_returns_only_parts_we_handle(path):
    reader = importlib.import_module(f"rsciio.{READERS[path.suffix.lower()]}")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        signals = reader.file_reader(str(path))
    for sig in signals:
        assert set(sig) <= KNOWN_PARTS


def test_tests_use_the_browsers_rsciio():
    pin = re.search(r'RSCIIO = "rosettasciio==([^"]+)"', (ROOT / "worker" / "public" / "pyreader.js").read_text()).group(1)
    assert rsciio.__version__ == pin


@pytest.mark.parametrize("path", [p.values[0] for p in FILES if p.marks])
def test_velox_with_eds_asks_for_an_export(path):
    with pytest.raises(ValueError, match="Export the EELS spectrum"):
        _read_any(path)
