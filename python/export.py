# /// script
# requires-python = ">=3.12"
# dependencies = []
# ///
"""Mirror every public spectrum into a folder from the public API v2, for the GitHub data repository.

    uv run python/export.py DEST [--api http://api.localhost:8787]

The daily GitHub Actions job (.github/workflows/spectra-mirror.yml) runs this on a checkout of
EELSdb/eelsdb-spectra and commits what changed. GitHub's zip of that repository is the bulk download.
"""

import argparse
import hashlib
import json
import shutil
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://api.eelsdb.eu"
CITATION = Path(__file__).resolve().parent.parent / "CITATION.cff"

# No date or other per-run value: the job commits only when the spectra change.
README = """# EELS Data Base: all public spectra

A copy of the {count} public spectra on [eelsdb.eu](https://eelsdb.eu), updated every day.
Download the whole repository as a zip with the green **Code** button, or clone it and `git pull` to keep up to date.

This repository is a read-only mirror. The website is the source of truth:
to submit or correct a spectrum, use [eelsdb.eu](https://eelsdb.eu). Pull requests here are not merged.
Git history keeps spectra that the website later removes.

- `metadata.json`: every spectrum as returned by API v2 ({api}/v2/spectra), including
  where each acquisition value came from.
- `spectra/{{id}}-{{slug}}/`: the data files of each spectrum, and its own `metadata.json`.

Licence: spectra are open data under the Open Data Commons Open Database Licence (ODbL),
unless a spectrum's `licence` field says otherwise. Credit the contributors and the EELS Data Base:

Philip Ewels, Thierry Sikora, Virginie Serin, Chris P. Ewels and Luc Lajaunie. "A Complete Overhaul
of the Electron Energy-Loss Spectroscopy and X-Ray Absorption Spectroscopy Database: eelsdb.eu."
Microscopy and Microanalysis 22, 717-724 (2016). doi:10.1017/S1431927616000179
"""


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "EELSdb-export (+https://github.com/EELSdb/website)"})
    with urllib.request.urlopen(req, timeout=120) as res:
        return res.read()


def all_spectra(api, fetcher=fetch):
    url = f"{api}/v2/spectra?per_page=500&sort=id"
    out = []
    while url:
        page = json.loads(fetcher(url))
        out += page["results"]
        url = page["next"]
    return out


def dumps(data):
    return json.dumps(data, indent=1, ensure_ascii=False) + "\n"


def build(dest, api=API, fetcher=fetch, site=None):
    """Make `dest` hold exactly the public spectra; returns their number."""
    api = api.rstrip("/")
    spectra = all_spectra(api, fetcher)
    if not spectra:
        raise SystemExit("The API returned no spectra: leaving the mirror as it is.")
    dest = Path(dest)
    root = dest / "spectra"
    root.mkdir(parents=True, exist_ok=True)
    folders = set()
    for s in spectra:
        folder = root / f"{s['id']}-{Path(s['slug']).name}"
        folders.add(folder.name)
        folder.mkdir(exist_ok=True)
        used = {"metadata.json"}
        for f in s["files"]:
            url = f["url"]
            # The stored file name, never the uploader's: it becomes a path in the repository.
            name = Path(urllib.parse.unquote(urllib.parse.urlparse(url).path)).name or "file"
            if name in used:
                name = f"{f['role']}-{name}"
            used.add(name)
            path = folder / name
            if f.get("sha256") and path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == f["sha256"]:
                continue
            if site:
                # A local Worker serves files at its own address, not at eelsdb.eu.
                url = site + urllib.parse.urlparse(url).path
            path.write_bytes(fetcher(url))
        (folder / "metadata.json").write_text(dumps(s), encoding="utf-8")
        for p in folder.iterdir():
            if p.name not in used:
                p.unlink()
    for p in root.iterdir():
        if p.name not in folders:
            shutil.rmtree(p)
    (dest / "metadata.json").write_text(dumps(spectra), encoding="utf-8")
    (dest / "README.md").write_text(README.format(count=len(spectra), api=api), encoding="utf-8")
    shutil.copyfile(CITATION, dest / "CITATION.cff")
    return len(spectra)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("dest", type=Path)
    parser.add_argument("--api", default=API)
    args = parser.parse_args()
    api = args.api.rstrip("/")
    site = api.replace("://api.", "://", 1)
    count = build(args.dest, api, site=site if "localhost" in site else None)
    print(f"{args.dest}: {count} spectra")


if __name__ == "__main__":
    main()
