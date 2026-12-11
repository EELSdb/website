"""Read a spectrum file into a plain energy axis and intensities (no HyperSpy signal needed)."""

import re
import unicodedata
import warnings
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

TXT_SEPARATORS = {" , ": "space-comma-space", ",": "comma", "\t": "tab", " ": "space"}


@dataclass
class Spectrum:
    energy: np.ndarray
    intensity: np.ndarray
    format: str
    header: dict = field(default_factory=dict)
    layout: str | None = None
    header_axis: np.ndarray | None = None  # OFFSET + i * XPERCHAN, for MSA files
    navigation_shape: tuple[int, ...] | None = None  # the grid of a spectrum image, which the checks reject
    original_metadata: dict = field(default_factory=dict)  # every tag in the file, as the reader gives it


UNIT_SCALE = {"keV": 1000.0, "eV": 1.0, "meV": 0.001}


def msa_x_column(path):
    """X values of an XY MSA file, read directly so they stay exact."""
    xs, in_data = [], False
    for line in Path(path).read_text(encoding="latin-1").splitlines():
        if line.startswith("#SPECTRUM"):
            in_data = True
        elif line.startswith("#ENDOFDATA"):
            break
        elif in_data and line.strip() and not line.startswith("#"):
            xs.append(float(line.replace(",", " ").split()[0]))
    return np.array(xs)


def read_msa(path):
    from rsciio.msa import file_reader

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        sig = file_reader(str(path))[0]
    header = dict(sig["original_metadata"])
    # XY files may leave OFFSET/XPERCHAN blank.
    try:
        header_axis = float(header.get("OFFSET")) + float(header.get("XPERCHAN")) * np.arange(len(sig["data"]))
    except (TypeError, ValueError):
        header_axis = None
    datatype = str(header.get("DATATYPE", "")).strip()
    energy = msa_x_column(path) if datatype == "XY" else header_axis
    if energy is None:
        raise ValueError("MSA file has no energy axis: DATATYPE is Y but OFFSET or XPERCHAN is missing")
    # Monochromated (vibrational) spectra are often in meV.
    scale = UNIT_SCALE.get(str(header.get("XUNITS", "eV")).strip(), 1.0)
    if scale != 1.0:
        energy = energy * scale
        header_axis = None if header_axis is None else header_axis * scale
    return Spectrum(energy, np.asarray(sig["data"], dtype=float), "msa", header, header_axis=header_axis,
                    original_metadata=dict(header))


def read_txt(path):
    """Two-column text. The layout names the column separator."""
    lines = Path(path).read_text(encoding="latin-1").splitlines()
    data_lines = [line for line in lines if re.match(r"\s*[-+]?\d", line)]
    if not data_lines:
        raise ValueError("no rows of numbers in this file")
    sep = re.match(r"\s*\S+?(\s*[,;]\s*|\s+)[-+\d.]", data_lines[0]).group(1)
    layout = TXT_SEPARATORS.get(sep, "tab+spaces" if sep.startswith("\t") else repr(sep))
    rows = np.array([[float(v) for v in re.split(r"[\s,;]+", line.strip())[:2]] for line in data_lines])
    return Spectrum(rows[:, 0], rows[:, 1], "txt", layout=layout)


# XDI (the XAS Data Interchange format) header fields → our xas_acquisition names.
XDI_FIELDS = {
    "facility.name": "facility",
    "beamline.name": "beamline",
    "facility.xray_source": "source_type",
    "mono.name": "monochromator",
    "element.symbol": "element",
    "element.edge": "edge",
    "scan.start_time": "date",
    "sample.name": "sample",
    "sample.formula": "formula",
}


# Column labels of X-ray absorption files, in order of preference; XDI defines the mu*/norm* names.
MU_LABELS = ("mutrans", "mufluor", "mu", "xmu", "mutey", "normtrans", "normfluor", "norm", "flat")
HC_EV_ANGSTROM = 12398.419843320026


def xas_columns(labels, data):
    """Energy and absorption from labelled columns, as Larch does: the column named energy (or e, en…), then a mu
    column, else ln(i0/itrans) or ifluor/i0. Returns (energy, mu, name of the mu column)."""
    names = [str(n).strip().rstrip(":").lower() for n in labels]  # BESSY labels: "Energy:  I0:"
    is_energy = lambda n: n in ("energy", "e", "energ") or n.startswith(("energy", "energ", "en ", "e(")) or n == "en"  # noqa: E731
    e_col = next((i for i, n in enumerate(names) if is_energy(n)), 0)
    for want in MU_LABELS:
        if want in names:
            return data[:, e_col], data[:, names.index(want)], want
    find = lambda *opts: next((names.index(o) for o in opts if o in names), None)  # noqa: E731
    i0, it, i_f = find("i0", "io", "mon", "monitor"), find("itrans", "it", "i1"), find("ifluor", "if", "fluo", "pfy", "tfy", "tey")
    with np.errstate(divide="ignore", invalid="ignore"):
        if i0 is not None and it is not None:
            return data[:, e_col], np.log(data[:, i0] / data[:, it]), "ln(i0/itrans)"
        if i0 is not None and i_f is not None:
            return data[:, e_col], data[:, i_f] / data[:, i0], f"{names[i_f]}/i0"
    other = next(i for i in range(data.shape[1]) if i != e_col)
    return data[:, e_col], data[:, other], names[other] or None


def read_xdi(path):
    """XDI file: energy from the column labelled energy (or angle, with Mono.d_spacing), absorption from a mu
    column, else derived from the intensities."""
    header, columns, rows, in_data, comments = {}, {}, [], False, False
    for line in Path(path).read_text(encoding="utf-8", errors="replace").splitlines():
        if line.startswith("#"):
            body = line.lstrip("#").strip()
            if body.startswith("///"):
                comments = True
            elif body.startswith("---"):
                in_data = True
            elif ":" in body and not in_data and not comments:
                key, value = (x.strip() for x in body.split(":", 1))
                header[key.lower()] = value
                if key.lower().startswith("column."):
                    columns[int(key.split(".")[1]) - 1] = value.split()[0].lower()
        elif line.strip():
            rows.append([float(v) for v in line.split()])
    data = np.array(rows)
    names = [columns.get(i, "") for i in range(data.shape[1])]
    if "energy" not in names and names and names[0] == "angle" and "mono.d_spacing" in header:
        # Bragg's law; the angle column is in degrees unless it says radians.
        theta = data[:, 0] if "rad" in header.get("column.1", "") else np.radians(data[:, 0])
        data[:, 0] = HC_EV_ANGSTROM / (2 * float(header["mono.d_spacing"]) * np.sin(theta))
        names[0] = "energy"
    if not any(names[1:]):
        names = ["energy"] + [f"col{i + 2}" for i in range(data.shape[1] - 1)]
    energy, mu, used = xas_columns(names, data)
    e_col = names.index("energy") if "energy" in names else 0
    if header.get(f"column.{e_col + 1}", "").lower().endswith("kev"):
        energy = energy * 1000
    meta = {ours: header[k] for k, ours in XDI_FIELDS.items() if k in header}
    meta["intensity_column"] = used
    return Spectrum(energy, mu, "xdi", {**header, "xas": meta}, original_metadata=dict(header))


def read_spec(path):
    """SPEC file: the first scan with an energy column. The header notes how many scans the file holds."""
    scans, current = [], None
    for line in Path(path).read_text(encoding="latin-1").splitlines():
        if line.startswith("#S "):
            current = {"title": line[3:].strip(), "labels": [], "rows": []}
            scans.append(current)
        elif current is not None and line.startswith("#L "):
            current["labels"] = re.split(r"\s{2,}", line[3:].strip())
        elif current is not None and line.strip() and not line.startswith("#"):
            current["rows"].append([float(v) for v in line.split()])
    usable = [sc for sc in scans if sc["rows"] and any(re.match(r"(?i)^(energy|energ|e$|en$)", lab) for lab in sc["labels"])]
    if not usable:
        raise ValueError("no scan with an energy column in this SPEC file")
    scan = usable[0]
    width = min(len(r) for r in scan["rows"])
    data = np.array([r[:width] for r in scan["rows"]])
    energy, mu, used = xas_columns(scan["labels"][:width], data)
    if energy.max() < 100:
        energy = energy * 1000  # keV
    header = {"scan": scan["title"], "scans": len(scans), "xas": {"intensity_column": used}}
    return Spectrum(energy, mu, "spec", header, original_metadata={"scan": scan["title"], "labels": scan["labels"], "scans": len(scans)})


def read_athena(path):
    """Athena (Demeter) project: the first group of μ(E) data. The header lists every group's label."""
    import ast
    import gzip

    raw = Path(path).read_bytes()
    text = (gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw).decode("utf-8", errors="replace")
    if not text.lstrip().startswith("# Athena project file"):
        raise ValueError("this is not an Athena project file")
    groups, current = [], {}

    def perl_list(rhs):
        # Perl lists of numbers and quoted strings: "(1, 'a', 2.5);" becomes a Python list.
        return ast.literal_eval("[" + rhs.strip().rstrip(";").strip()[1:-1] + "]")

    for line in text.splitlines():
        line = line.strip()
        if line.startswith("@args"):
            values = perl_list(line.split("=", 1)[1])
            current["args"] = dict(zip(values[::2], values[1::2]))
        elif line.startswith(("@x ", "@x=", "@y ", "@y=", "@i0 ", "@i0=")):
            name, rhs = line[1:].split("=", 1)
            current[name.strip()] = np.array(perl_list(rhs), dtype=float)
        elif line.startswith("[record]"):
            groups.append(current)
            current = {}
    mu_groups = [g for g in groups if "x" in g and "y" in g and str(g.get("args", {}).get("datatype", "xmu")) in ("xmu", "xanes")]
    if not mu_groups:
        raise ValueError("no μ(E) data in this Athena project")
    g = mu_groups[0]
    labels = [str(x.get("args", {}).get("label", "")) for x in mu_groups]
    header = {"groups": labels, "xas": {"intensity_column": "xmu"}}
    if len(mu_groups) > 1:
        header["note"] = f"The project holds {len(mu_groups)} spectra; the first, {labels[0]!r}, was read."
    return Spectrum(g["x"], g["y"], "prj", header, original_metadata={"args": g.get("args", {}), "groups": labels})


def read_nexus(path):
    """NeXus or other HDF5 file: an NXxas entry, else the first NXdata whose axis is an energy."""
    import h5py

    def text(v):
        return v.decode() if isinstance(v, bytes) else str(v)

    with h5py.File(path, "r") as f:
        found = []

        def visit(name, obj):
            if isinstance(obj, h5py.Group) and text(obj.attrs.get("NX_class", "")) == "NXdata":
                found.append(name)

        f.visititems(visit)
        for name in found:
            group = f[name]
            entry = group.parent
            definition = text(entry["definition"][()]) if "definition" in entry else ""
            if definition == "NXxas" and "energy" in group and "absorbed_beam" in group:
                energy, signal = group["energy"], group["absorbed_beam"]
            else:
                axes = group.attrs.get("axes")
                axis = text(axes[0] if isinstance(axes, (list, np.ndarray)) else axes) if axes is not None else None
                sig = text(group.attrs.get("signal", ""))
                if not axis or "energ" not in axis.lower() or sig not in group or axis not in group:
                    continue
                energy, signal = group[axis], group[sig]
            e = np.asarray(energy[()], float)
            y = np.asarray(signal[()], float)
            if e.ndim != 1 or y.shape[-1] != e.size:
                continue
            while y.ndim > 1:
                y = y.sum(axis=0)
            if text(energy.attrs.get("units", "eV")).lower() == "kev":
                e = e * 1000
            return Spectrum(e, y, "nexus", {"nxdata": name, "definition": definition or None, "xas": {"intensity_column": signal.name.rsplit("/", 1)[-1]}},
                            original_metadata={"nxdata": name, "definition": definition})
    raise ValueError("no NXxas entry or NXdata group with an energy axis in this file")


def read_columns(path):
    """Text with several columns and a label line (beamline files such as .dat, .xmu, .nor), as Larch's read_ascii:
    the labels are the last comment line before the data."""
    lines = Path(path).read_text(encoding="latin-1").splitlines()
    rows, labels, header = [], None, []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if re.match(r"[-+]?(\d|\.\d)", stripped):
            rows.append([float(v) for v in re.split(r"[\s,;]+", stripped)])
        elif not rows:
            header.append(stripped.lstrip("#;! ").strip())
    if not rows:
        raise ValueError("no rows of numbers in this file")
    width = min(len(r) for r in rows)
    data = np.array([r[:width] for r in rows])
    kev = data[:, 0].max() < 100
    if width == 2:
        return Spectrum(data[:, 0] * (1000 if kev else 1), data[:, 1], "txt", layout="columns")
    for candidate in reversed(header):
        words = re.split(r"\s+|,", candidate)
        if len([w for w in words if w]) >= width:
            labels = [w for w in words if w][-width:]
            break
    energy, mu, used = xas_columns(labels or ["energy"] + [f"col{i + 2}" for i in range(width - 1)], data)
    if energy.max() < 100:
        energy = energy * 1000  # keV
    return Spectrum(energy, mu, "txt", {"xas": {"intensity_column": used}}, layout="columns", original_metadata={"labels": labels or []})


def read_spectrum(path):
    path = Path(path)
    return read_msa(path) if path.suffix.lower() == ".msa" else read_txt(path)


def _get(md, path):
    for key in path.split("."):
        if not isinstance(md, dict) or key not in md:
            return None
        md = md[key]
    return md


def _slug(key):
    """HyperSpy's tag-name slug ("Exposure (s)" -> "Exposure_s"), which RosettaSciIO's mappings and converters expect."""
    key = unicodedata.normalize("NFKD", str(key)).encode("ascii", "ignore").decode()
    return re.sub(r"[-\s]+", "_", re.sub(r"[^\w\s-]", "", key).strip())


def _slugged(md):
    return {_slug(k): _slugged(v) for k, v in md.items()} if isinstance(md, dict) else md


def _acquisition(sig, path):
    """A metadata value, from the reader's metadata or else through the tag mapping RosettaSciIO leaves for HyperSpy to apply."""
    value = _get(sig.get("metadata", {}), path)
    if value is not None:
        return value
    original = None
    for source, (dest, convert) in (sig.get("mapping") or {}).items():
        if dest != path:
            continue
        original = original or _slugged(sig.get("original_metadata", {}))
        if (value := _get(original, ".".join(_slug(k) for k in source.split(".")))) is not None:
            try:
                return convert(value) if convert else value
            except Exception:
                return None
    return None


REF_FIELDS = {"doi": "doi", "title": "title", "authors": "authors", "journal": "journal", "year": "year", "volume": "volume",
              "issue": "issue number", "page": "pages"}
# aXis2000's "linear absorption (nm-1)" is optical density per nm at standard density ("OD1").
Y_UNITS = {"linear absorption": "optical_density_per_nm", "optical density per nm": "optical_density_per_nm", "optical density": "optical_density"}


def read_axis2000(path):
    """aXis2000 `.xas` (X-ray absorption) and Corex `.os` (gas-phase ISEELS) files: energy, then one or more y columns.

    Contact details and the eV range in the header are left out of `header`; any email address in it is listed in `emails`.
    """
    from eelsdb.axis2000 import edges, parse
    from eelsdb.checks import EMAIL

    path = Path(path)
    h, _, rows = parse(path.read_text(encoding="latin-1"))
    rows = [r for r in rows if len(r) == len(rows[0])] if rows else []
    if not rows or len(rows[0]) < 2:
        raise ValueError("no columns of energy and intensity in this file")
    data = np.array(rows)
    title = h.get("common name") or h.get("name")
    formula = h.get("alpha formula") or h.get("formula")
    ref = {k: h[f] for k, f in REF_FIELDS.items() if h.get(f)}
    if "unpub" in ref.get("journal", "").lower():
        del ref["journal"]
    units = next((u for label, u in Y_UNITS.items() if label in h.get("y axis", "").lower()), None)
    header = {"TITLE": title, "formula": formula, "edges": [f"{e}_{x}" for e, x in edges(h.get("edge", ""))] or None,
              "source_purity": h.get("source and purity"), "description": h.get("comments"),
              "acquisition_mode": h.get("acquisition mode"), "ref": ref or None, "intensity_units": units,
              "extra_columns": data.shape[1] - 2, "emails": EMAIL.findall(" ".join(h.values())) or None}
    if path.suffix.lower() == ".os":
        reference = h.get("reference", "")
        header |= {"phase": "gas", "reference": None if "unpub" in reference.lower() else reference or None}
    else:
        header["xas"] = {k: v for k, v in {"intensity_column": h.get("y axis") or "absorption", "sample": title, "formula": formula}.items() if v}
    return Spectrum(data[:, 0], data[:, 1], path.suffix.lower().lstrip("."), {k: v for k, v in header.items() if v is not None})


READERS = {".dm3": "digitalmicrograph", ".dm4": "digitalmicrograph", ".emd": "emd", ".hspy": "hspy", ".ser": "tia", ".emi": "tia"}


def tidy_axis(sp):
    """Sort by energy and drop repeated energies, keeping the first; header["axis_tidied"] says what changed."""
    if sp.energy is None or sp.energy.shape != np.shape(sp.intensity) or sp.energy.size < 2:
        return sp
    order = np.argsort(sp.energy, kind="stable")
    energy = sp.energy[order]
    keep = np.concatenate(([True], np.diff(energy) != 0))
    is_sorted, dropped = bool(np.any(order != np.arange(order.size))), int(np.sum(~keep))
    if is_sorted or dropped:
        sp.energy, sp.intensity = energy[keep], np.asarray(sp.intensity)[order][keep]
        sp.header = {**sp.header, "axis_tidied": {"sorted": is_sorted, "dropped": dropped}}
    return sp


def read_any(path, xas=False):
    """`xas`: the submitter chose X-ray absorption, so plain text is read as beamline columns, with energies below 100 in keV."""
    return tidy_axis(_read_any(path, xas))


def _energy_axis(sig):
    """Index of the energy axis. DM spectrum images can store it first; HyperSpy moves it last with to_signal1D()."""
    return next((i for i in reversed(range(len(sig["axes"]))) if sig["axes"][i].get("units") in UNIT_SCALE), None)


def _read_any(path, xas=False):
    """Any supported file as a Spectrum; `header` holds acquisition values found in it (kV, mrad, s).

    Spectrum images are summed to one spectrum, so they can be plotted, and keep their grid in navigation_shape. Files without an energy-loss axis (for example a
    companion image) return energy=None with their acquisition values.
    """
    import importlib

    path = Path(path)
    ext = path.suffix.lower()
    if ext in (".msa", ".emsa"):
        sp = read_msa(path)
        # Keywords may carry units, padded: "BEAMKV   -kV".
        base = {k.split("-")[0].strip(): v for k, v in sp.header.items()}
        sp.header = {**sp.header, "beam_energy_kv": base.get("BEAMKV"), "convergence_mrad": base.get("CONVANGLE"),
                     "collection_mrad": base.get("COLLANGLE"), "phase": str(base.get("PHASE") or "").strip().lower() or None,
                     "reference": str(base.get("REFERENCE") or "").strip() or None}
        return sp
    if ext == ".xdi" or (ext in (".txt", ".dat", ".xmu", ".nor") and path.read_bytes()[:6] == b"# XDI/"):
        return read_xdi(path)
    if ext in (".txt", ".csv"):
        # Low-loss EELS can end below 100 eV, so only the chosen technique can say that small energies are keV.
        return read_columns(path) if xas else read_txt(path)
    if ext in (".spec", ".spc"):
        return read_spec(path)
    if ext == ".prj":
        return read_athena(path)
    if ext in (".nxs", ".h5", ".hdf5", ".nx5"):
        return read_nexus(path)
    if ext in (".dat", ".xmu", ".nor"):
        return read_columns(path)
    if ext in (".xas", ".os"):
        return read_axis2000(path)
    if ext not in READERS:
        raise ValueError(f"cannot read {ext} files")
    reader = importlib.import_module(f"rsciio.{READERS[ext]}")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        try:
            signals = reader.file_reader(str(path))
        except ModuleNotFoundError as e:
            # RosettaSciIO needs `sparse` (and so numba, which Pyodide lacks) for a Velox EDS stream, and reads nothing without it.
            if "sparse" not in str(e):
                raise
            raise ValueError("this Velox file also holds EDS data, which EELSdb cannot read. "
                             "Export the EELS spectrum from Velox, for example as MSA, and upload that file") from None
    spectra = [s for s in signals if _energy_axis(s) is not None]
    sig = next((s for s in spectra if _get(s.get("metadata", {}), "Signal.signal_type") == "EELS"), spectra[0] if spectra else signals[0])
    tem = lambda p: _acquisition(sig, f"Acquisition_instrument.TEM.{p}")  # noqa: E731
    header = {
        "beam_energy_kv": tem("beam_energy"),
        "convergence_mrad": tem("convergence_angle"),
        "collection_mrad": tem("Detector.EELS.collection_angle"),
        "exposure_s": tem("Detector.EELS.exposure"),
        "frames": tem("Detector.EELS.frame_number"),
    }
    original = sig.get("original_metadata") or {}
    if (i := _energy_axis(sig)) is None:
        return Spectrum(None, None, ext.lstrip("."), header, original_metadata=original)
    data = np.moveaxis(np.asarray(sig["data"], dtype=float), i, -1)
    navigation_shape = tuple(int(n) for n in data.shape[:-1]) or None
    while data.ndim > 1:
        data = data.sum(axis=0)
    ax = sig["axes"][i]
    factor = UNIT_SCALE[ax["units"]]
    energy = np.asarray(ax["axis"], float) if "axis" in ax else ax.get("offset", 0) + ax.get("scale", 1) * np.arange(data.size)
    energy = energy * factor
    return Spectrum(energy, data, ext.lstrip("."), header, header_axis=energy, navigation_shape=navigation_shape,
                    original_metadata=original)
