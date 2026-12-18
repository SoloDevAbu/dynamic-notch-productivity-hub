"""Read this run's synthetic archives using independent standard library readers."""
import gzip
import zipfile
from pathlib import Path

root = Path("reports/perf")
with zipfile.ZipFile(root / "sample.zip") as archive:
    assert len(archive.namelist()) == 2001
    assert archive.testzip() is None
    assert archive.read("tree/1000.txt") == b"hello"
with gzip.open(root / "sample.gz") as gz:
    assert gz.read()[:8] == b"\x89PNG\r\n\x1a\n"
print("Verified ZIP entries, CRCs and GZIP")
