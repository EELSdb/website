import hashlib
import json

import pytest

from export import build

API = "https://api.example"
FIRST = f"{API}/v2/spectra?per_page=500&sort=id"
BN = b"1, 2\n"
BN_FILE = {"url": "https://eelsdb.eu/wp-content/uploads/bn.msa", "filename": "../../evil.msa", "role": "legacy", "sha256": hashlib.sha256(BN).hexdigest()}


def fetcher_for(pages, calls):
    def fetcher(url):
        calls.append(url)
        if url.startswith(API):
            return json.dumps(pages[url]).encode()
        if url.endswith("/wp-content/uploads/bn.msa"):
            return BN
        raise AssertionError(url)

    return fetcher


def spectrum(id, slug, files=()):
    return {"id": id, "slug": slug, "files": list(files)}


def test_mirror(tmp_path):
    calls = []
    pages = {
        FIRST: {"results": [spectrum(1, "bn", [BN_FILE])], "next": f"{API}/v2/spectra?page=2"},
        f"{API}/v2/spectra?page=2": {"results": [spectrum(2, "c")], "next": None},
    }
    assert build(tmp_path, API, fetcher=fetcher_for(pages, calls)) == 2
    files = sorted(str(p.relative_to(tmp_path)) for p in tmp_path.rglob("*") if p.is_file())
    assert files == ["CITATION.cff", "README.md", "metadata.json", "spectra/1-bn/bn.msa", "spectra/1-bn/metadata.json", "spectra/2-c/metadata.json"]
    assert [s["id"] for s in json.loads((tmp_path / "metadata.json").read_text())] == [1, 2]
    assert "ODbL" in (tmp_path / "README.md").read_text()
    assert (tmp_path / "spectra/1-bn/bn.msa").read_bytes() == BN

    # A second run fetches no unchanged file, and removes spectra and files the site no longer has.
    (tmp_path / "spectra/1-bn/old.msa").write_bytes(b"")
    pages[FIRST] = {"results": [spectrum(1, "bn", [BN_FILE])], "next": None}
    calls.clear()
    build(tmp_path, API, fetcher=fetcher_for(pages, calls))
    assert calls == [FIRST]
    assert sorted(p.name for p in (tmp_path / "spectra").iterdir()) == ["1-bn"]
    assert sorted(p.name for p in (tmp_path / "spectra/1-bn").iterdir()) == ["bn.msa", "metadata.json"]


def test_empty_api_leaves_mirror(tmp_path):
    (tmp_path / "spectra/1-bn").mkdir(parents=True)
    with pytest.raises(SystemExit):
        build(tmp_path, API, fetcher=fetcher_for({FIRST: {"results": [], "next": None}}, []))
    assert (tmp_path / "spectra/1-bn").is_dir()
