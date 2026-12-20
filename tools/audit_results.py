"""Reconstruct metrics from exported predictions and verify the owner split."""

from pathlib import Path
import csv, sys, hashlib, json
import numpy as np

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from traceframe.features import LABELS
from traceframe.model import evaluate, interval, threshold


def audit(folder):
    report = json.loads((folder / "report.json").read_text())
    model = json.loads((folder / "model.json").read_text())
    assert (
        hashlib.sha256((folder / "split.csv").read_bytes()).hexdigest()
        == report["split_sha256"]
    )
    with (folder / "split.csv").open() as f:
        split = list(csv.DictReader(f))
    with (folder / "test_scores.csv").open() as f:
        rows = list(csv.DictReader(f))
    test = [r for r in split if r["partition"] == "test"]
    keys = [r["group_key"] for r in test]
    assert [r["name"] for r in rows] == [r["name"] for r in test]
    assert len(set(r["cover_digest"] for r in split)) == report["groups"]
    assert len(set((r["group_key"], r["partition"]) for r in split)) == len(
        set(r["group_key"] for r in split)
    )
    scores = np.asarray([[float(r[l]) for l in LABELS] for r in rows])
    exp = report["experiments"][report["chosen"]]
    wins = (scores[:, 1:] > scores[:, :1]) + 0.5 * (scores[:, 1:] == scores[:, :1])
    idx = np.unique(keys, return_inverse=True)[1]
    a = np.bincount(idx, weights=wins.sum(axis=1))
    b = np.bincount(idx) * 3
    rng = np.random.default_rng(report["seed"])
    rates = []
    for _ in range(2000):
        draw = rng.integers(0, len(a), len(a))
        rates.append(a[draw].sum() / b[draw].sum())
    print(
        "Matched pairs",
        wins.sum(),
        "/",
        wins.size,
        "95% cluster interval",
        np.percentile(rates, [2.5, 97.5]),
    )
    for budget in (0.01, 0.05, 0.10, 0.20):
        r = evaluate(scores, threshold(model["reference"], budget))
        print(
            f"Budget {budget:.0%}   AUC {r['roc_auc']:.4f}   false alarms {r['fpr']:.2%}   recall {r['recall']:.2%}"
        )
    r = evaluate(scores, model["cutoff"])
    for k in ("roc_auc", "tp", "fp", "tn", "fn"):
        assert abs(r[k] - exp[k]) < 1.0e-9
    assert np.allclose(interval(scores, keys, report["seed"]), report["test_auc_ci95"])
    print(
        "Audit passed for",
        len(split),
        "distinct cover planes and",
        len(keys),
        "test photos.",
    )


if __name__ == "__main__":
    audit(Path(sys.argv[1]) if len(sys.argv) > 1 else root / "models")
