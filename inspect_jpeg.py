"""Score a supported JPEG without resizing it, with an optional trusted reference."""

from pathlib import Path
import argparse, json, hashlib
import numpy as np
from PIL import Image
from traceframe.features import read, extract, VERSION
from traceframe.model import predict


def inspect(path, model, ref=None):
    if model.get("version") != VERSION:
        raise ValueError("Model version differs from extractor")
    y, q = read(path)
    good_shape = list(y.shape[:2]) in model["training_blocks"]
    good_q = q.ravel().tolist() in model["training_tables"]
    result = {
        "name": path.name,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "dataset": model["dataset"],
        "luma_blocks": list(y.shape[:2]),
        "matching_grid": good_shape,
        "matching_table": good_q,
    }
    if good_shape and good_q:
        s = float(predict(extract(y, q), model))
        percentile = np.searchsorted(model["reference"], s, side="left") / len(
            model["reference"]
        )
        result.update(
            score=s,
            validation_cover_percentile=100 * percentile,
            threshold=model["cutoff"],
            decision="review" if s > model["cutoff"] else "below threshold",
        )
    else:
        result.update(decision="outside model scope")
    if ref:
        ry, rq = read(ref)
        with Image.open(path) as a, Image.open(ref) as b:
            if a.size != b.size or ry.shape != y.shape or not np.array_equal(q, rq):
                raise ValueError(
                    "Reference and candidate require identical dimensions and brightness quantizer."
                )
        d = ry.astype(np.int32) - y
        result["comparison"] = {
            "reference_sha256": hashlib.sha256(ref.read_bytes()).hexdigest(),
            "changed_coefficients": int(np.count_nonzero(d)),
            "changed_blocks": int(np.any(d != 0, axis=(2, 3)).sum()),
            "unit_changes": int((np.abs(d) == 1).sum()),
        }
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("jpeg", type=Path)
    p.add_argument(
        "--model", type=Path, default=Path(__file__).parent / "models/model.json"
    )
    p.add_argument("--reference", type=Path)
    args = p.parse_args()
    print(
        json.dumps(
            inspect(
                args.jpeg,
                json.loads(args.model.read_text(encoding="utf8")),
                args.reference,
            ),
            indent=2,
        )
    )
