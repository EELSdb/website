from pathlib import Path

import numpy as np
import pytest

from eelsdb.axis2000 import edges, parse
from eelsdb.checks import run_all
from eelsdb.io import read_any

DATA = Path(__file__).parent / "data" / "axis2000"


def test_reduced_polyaniline_fills_the_form():
    sp = read_any(DATA / "pani-red-od1.xas")
    assert sp.energy[0] == 278.0 and sp.intensity[0] == pytest.approx(0.000473321)
    h = sp.header
    assert (h["TITLE"], h["formula"], h["edges"]) == ("polyaniline -reduced", "C12H10N2", ["C_K", "N_K"])
    assert h["description"] == "pani REDUCED (from thin area of stack 31217062)"
    assert h["acquisition_mode"] == ("STXM - transmission - 31217062 (CN STACK) image of region measured - 31217061"
                                     " damage check image: 31217063")
    assert h["ref"] == {"journal": "Analytical Chemistry", "year": "2005", "volume": "77", "page": "3479-3487",
                        "doi": "10.1021/ac048077",
                        "authors": "D. Guay, J. Stewart-Ornstein, X. Zhang and A.P. Hitchcock",
                        "title": "in situ spatial and time resolved studies of electrochemical reactions by scanning transmission X-ray microscopy"}
    assert h["intensity_units"] == "optical_density_per_nm" and h["xas"]["formula"] == "C12H10N2"
    assert "Adam Hitchcock" not in str({k: v for k, v in h.items() if k != "ref"})


def test_repeated_energies_are_dropped():
    sp = read_any(DATA / "pani-red-od1.xas")
    assert sp.header["axis_tidied"]["dropped"] > 0
    codes = [f.code for f in run_all(sp.energy, sp.intensity, header=sp.header)]
    assert "axis_tidied" in codes and "energy_not_increasing" not in codes


def test_continuation_lines_and_repeated_keys():
    h = read_any(DATA / "pani-ox-od1.xas").header
    assert h["description"] == "flake of pani that peeled off ; collected on a TEM grid; probably has Au"
    assert h["source_purity"] == "unknown (made by electropolymerization at ALS) sample 31125-01"
    assert h["ref"]["doi"] == "10.1021/ac048077"


def test_separator_ends_a_field_and_spin_orbit_shells():
    h, _, _ = parse("* Comments: one\n*\n*   two\n* Edge: Fe 2p3/2\n*----\n*   three\n")
    assert h == {"comments": "one", "edge": "Fe 2p3/2"}
    assert edges("Fe 2p3/2, Fe 2p1/2") == [("Fe", "L3"), ("Fe", "L2")]


def test_several_y_columns_read_the_first_and_say_so(tmp_path):
    p = tmp_path / "two.xas"
    p.write_text("* Formula: \n* Common name: \n*----\n680.0\t1e-3\t2e-3\n680.15\t1.1e-3\t2.1e-3\n")
    sp = read_any(p)
    assert list(sp.intensity) == [1e-3, 1.1e-3] and sp.header["extra_columns"] == 1
    assert "TITLE" not in sp.header and "formula" not in sp.header
    finding = next(f for f in run_all(sp.energy, sp.intensity, header=sp.header) if f.code == "extra_columns")
    assert finding.message.startswith("This file has 2 intensity columns.")


def test_email_in_header_is_flagged(tmp_path):
    p = tmp_path / "e.xas"
    p.write_text("* Contact person: A Person (a.person@example.org)\n*----\n280\t1\n281\t2\n")
    sp = read_any(p)
    assert "header_email" in [f.code for f in run_all(sp.energy, sp.intensity, header=sp.header)]


def test_os_file_is_gas_phase_eels_and_reads_the_first_column(tmp_path):
    energy = np.arange(400.0, 410.0)
    raw = np.linspace(10, 19, 10)
    rows = "".join(f"{e}\t{r}\t{r - 1}\t{r / 100}\n" for e, r in zip(energy, raw))
    p = tmp_path / "test.os"
    p.write_text("* Name: Test gas\n* Edge: N 1s\n* Reference: unpublished\n*----\n*   E (eV)  Raw data  N2 subtracted  Osc. Str.\n*----\n" + rows)
    sp = read_any(p)
    assert "xas" not in sp.header and sp.header["phase"] == "gas" and "reference" not in sp.header
    assert sp.header["TITLE"] == "Test gas" and sp.header["edges"] == ["N_K"] and sp.header["extra_columns"] == 2
    np.testing.assert_allclose(sp.energy, energy)
    np.testing.assert_allclose(sp.intensity, raw)
    finding = next(f for f in run_all(sp.energy, sp.intensity, header=sp.header) if f.code == "extra_columns")
    assert finding.message.startswith("This file has 3 intensity columns.")
