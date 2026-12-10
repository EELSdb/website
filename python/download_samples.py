# /// script
# requires-python = ">=3.12"
# dependencies = ["pooch>=1.9.0", "rosettasciio==0.16.0"]
# ///
"""Download sample files from RosettaSciIO's test data into data/cache/samples/rsciio/, checked against its hashes.

tests/test_read_against_hyperspy.py reads every file under data/cache/samples/ with read_any() and with HyperSpy. Put other
files there by hand to check them too (data/cache/ is not in git).
"""

from pathlib import Path

import pooch
import rsciio

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / "data" / "cache" / "samples" / "rsciio"
SAMPLES = [
    "digitalmicrograph/1D/test-EELS_spectrum.dm3",
    "digitalmicrograph/1D/test-EDS_spectrum.dm3",
    "digitalmicrograph/1D/test-MonoCL_spectrum-ccd.dm4",
    "digitalmicrograph/1D/test-1.dm3",
    "digitalmicrograph/1D/test-1.dm4",
    "digitalmicrograph/3D/EELS_SI.dm4",
    "emd/example_spectrum.emd",
    "emd/velox_EELS_EDS.zip",
    "msa/example1.msa",
    "msa/example2.msa",
    "msa/ISO_22029_2022_compliance.msa",
    "msa/minimum_metadata.msa",
    "tia/old/16x16-2_point-spectra-2x1024.emi",
    "tia/old/16x16-2_point-spectra-2x1024_1.ser",
    "tia/new/16x16-spectrum_image_5x5x4000-not_square.emi",
    "tia/new/16x16-spectrum_image_5x5x4000-not_square_1.ser",
]


def main():
    registry = pooch.create(
        path=DEST, base_url=f"https://github.com/hyperspy/rosettasciio/raw/v{rsciio.__version__}/rsciio/tests/data/", retry_if_failed=3
    )
    registry.load_registry(Path(rsciio.__file__).parent / "tests" / "registry.txt")
    for name in SAMPLES:
        unzip = pooch.Unzip(extract_dir=Path(name).stem) if name.endswith(".zip") else None
        registry.fetch(name, processor=unzip)
    print(f"{len(SAMPLES)} samples in {DEST}")


if __name__ == "__main__":
    main()
