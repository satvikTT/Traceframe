"""Prepare MIRFLICKR-25K. Supports the original archive and the complete Kaggle mirror."""

import re, hashlib, csv, argparse
from pathlib import Path
from zipfile import ZipFile


def prepare(archive, dest, metadata_only=False):
    dest.mkdir(parents=True, exist_ok=True)
    pictures = dest / "mirflickr"
    pictures.mkdir(exist_ok=True)
    with ZipFile(archive) as z:
        prefix = next(
            n.split("meta/license/license1.txt")[0]
            for n in z.namelist()
            if n.endswith("mirflickr/meta/license/license1.txt")
        )
        with (dest / "owners.csv").open("w", newline="", encoding="utf8") as stream:
            w = csv.writer(stream)
            w.writerow(["name", "owner_hash"])
            for i in range(1, 25001):
                m = re.search(
                    rb"Owner id\s*:\s*(\S+)",
                    z.read(prefix + f"meta/license/license{i}.txt"),
                )
                if not m:
                    raise ValueError(f"Missing owner of im{i}")
                w.writerow([f"im{i}.jpg", hashlib.sha256(m[1]).hexdigest()])
                if not metadata_only:
                    (pictures / f"im{i}.jpg").write_bytes(z.read(prefix + f"im{i}.jpg"))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("--dest", type=Path, default=Path("data"))
    p.add_argument("--metadata-only", action="store_true")
    a = p.parse_args()
    prepare(a.archive, a.dest, a.metadata_only)
