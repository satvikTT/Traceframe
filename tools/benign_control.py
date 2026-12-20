"""Post-selection sensitivity to ordinary edits on held-out originals."""

import os

os.environ["OPENBLAS_NUM_THREADS"] = "1"
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import argparse, csv, sys, json, tempfile
from PIL import Image, ImageOps
import numpy as np

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from traceframe.features import from_file
from traceframe.model import predict


def controls(file):
    with Image.open(file) as img, tempfile.TemporaryDirectory() as tmp:
        pic = img.convert("RGB")
        variants = (
            pic,
            ImageOps.fit(
                pic.crop((4, 4, 124, 124)), (128, 128), method=Image.Resampling.BICUBIC
            ),
        )
        features = []
        for variant in variants:
            p = Path(tmp) / "control.jpg"
            variant.save(p, quality=95, subsampling=0, optimize=False)
            features.append(from_file(p))
        return np.stack(features)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("data", type=Path)
    p.add_argument("--models", type=Path, default=root / "models")
    p.add_argument("--out", type=Path, default=Path("control.json"))
    p.add_argument("--jobs", type=int, default=2)
    a = p.parse_args()
    m = json.loads((a.models / "model.json").read_text())
    with (a.models / "test_scores.csv").open() as stream:
        rows = list(csv.DictReader(stream))
    files = [a.data / "Cover" / r["name"] for r in rows]
    base = np.array([float(r["Cover"]) for r in rows])
    with ProcessPoolExecutor(max_workers=a.jobs) as pool:
        x = np.stack(list(pool.map(controls, files, chunksize=10)))
    scores = np.column_stack((base, predict(x, m)))
    names = ["original", "resaved_q95", "center_crop_120_to_128_q95"]
    results = {}
    for name, s in zip(names, scores.T):
        results[name] = {
            "photos": len(s),
            "flagged": int((s > m["cutoff"]).sum()),
            "alert_rate": float((s > m["cutoff"]).mean()),
            "new_flags": int(((s > m["cutoff"]) & (base <= m["cutoff"])).sum()),
        }
    a.out.write_text(json.dumps(results, indent=2) + "\n")
    print(results)


if __name__ == "__main__":
    main()
