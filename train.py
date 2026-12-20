"""Traceframe matched JPEG training and evaluation. Run python train.py --help."""

import os

for key in ("OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "OMP_NUM_THREADS"):
    os.environ[key] = os.environ.get("TRACEFRAME_THREADS", "2")
import argparse, csv, hashlib, json
from pathlib import Path
import numpy as np
from traceframe.features import LABELS, VERSION
from traceframe.data import discover, load_features, split
from traceframe.model import (
    train_candidates,
    predict,
    fit_linear,
    interval,
    auc,
    threshold,
    evaluate,
)


def options():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--data", type=Path, required=True, help="Parent of Cover JMiPOD JUNIWARD UERD"
    )
    p.add_argument("--out", type=Path, default=Path("runs/local"))
    p.add_argument("--cache", type=Path, default=Path(".cache/traceframe"))
    p.add_argument(
        "--groups",
        type=int,
        help="Number of complete matched photographs. Default all.",
    )
    p.add_argument("--jobs", type=int, default=2)
    p.add_argument(
        "--epochs", type=int, default=12, help="0 to skip paired neural training"
    )
    p.add_argument("--seed", type=int, default=2026)
    p.add_argument("--target-fpr", type=float, default=0.05)
    p.add_argument(
        "--owners", type=Path, help="Optional CSV with name,owner_hash columns"
    )
    p.add_argument(
        "--pilot",
        type=int,
        default=0,
        help="Keep first N sorted names and all associated owners in training",
    )
    p.add_argument(
        "--transfer",
        action="store_true",
        help="Refit LDA three times withholding a different method",
    )
    p.add_argument("--name", default="Matched JPEG experiment")
    return p.parse_args()


def save(path, value):
    path.write_text(
        json.dumps(value, indent=2, allow_nan=False) + "\n", encoding="utf8"
    )


def main(cfg):
    names = discover(cfg.data, cfg.groups, cfg.seed)
    owners = None
    if cfg.owners:
        with cfg.owners.open(encoding="utf8", newline="") as f:
            owners = {r["name"]: r["owner_hash"] for r in csv.DictReader(f)}
        if any(not owners.get(n) for n in names):
            raise ValueError("Missing owner metadata")
    keys = np.array([owners[n] if owners else n for n in names])
    part = split(names, cfg.seed, owners, cfg.pilot)
    train, val, test = (part == i for i in range(3))
    assert not (
        set(keys[train]) & set(keys[val])
        or set(keys[train]) & set(keys[test])
        or set(keys[val]) & set(keys[test])
    )
    x, q, shape, hashes = load_features(cfg.data, names, cfg.cache, cfg.jobs)
    cfg.out.mkdir(exist_ok=True, parents=True)
    sections = ["train", "validation", "test"]
    with (cfg.out / "split.csv").open("w", newline="", encoding="utf8") as stream:
        writer = csv.writer(stream)
        writer.writerow(["name", "partition", "group_key", "cover_digest"])
        writer.writerows(
            (n, sections[p], key, d) for n, p, key, d in zip(names, part, keys, hashes)
        )
    report = {
        "dataset": cfg.name,
        "groups": len(names),
        "images": len(names) * 4,
        "partitions": {
            section: {
                "photos": int((part == i).sum()),
                "keys": len(set(keys[part == i])),
            }
            for i, section in enumerate(sections)
        },
        "group_by": "owner" if owners else "filename",
        "seed": cfg.seed,
        "pilot_groups_in_train": cfg.pilot,
        "feature_version": VERSION,
        "split_sha256": hashlib.sha256(
            (cfg.out / "split.csv").read_bytes()
        ).hexdigest(),
        "features": int(x.shape[-1]),
        "target_fpr": cfg.target_fpr,
    }
    print(report["partitions"], flush=True)
    candidates = train_candidates(x[train], x[val], cfg.seed, cfg.epochs)
    chosen = max(candidates, key=lambda k: candidates[k][0])
    print("Validation winner", chosen)
    transfer = {}
    if cfg.transfer:
        for i in range(1, 4):
            include = [k for k in range(4) if k != i]
            _, m = fit_linear(x[train][:, include], x[val][:, include])
            transfer[LABELS[i]] = (i, m)
    # Models are locked. No test files have influenced selection.
    report.update(chosen=chosen, experiments={})
    for name, (value, model) in candidates.items():
        vs = predict(x[val], model)
        cutoff = threshold(vs[:, 0], cfg.target_fpr)
        ts = predict(x[test], model)
        result = evaluate(ts, cutoff)
        result.update(
            validation_auc=value,
            ridge=model["ridge"],
            epoch=model.get("epoch"),
            cutoff=cutoff,
        )
        report["experiments"][name] = result
        print(
            f"{name}   validation {value:.4f}   test {result['roc_auc']:.4f}",
            flush=True,
        )
        if name == chosen:
            held = ts
            model.update(
                version=VERSION,
                cutoff=cutoff,
                reference=np.sort(vs[:, 0]).tolist(),
                training_tables=np.unique(q[train].reshape(-1, 64), axis=0).tolist(),
                training_blocks=np.unique(shape[train], axis=0).tolist(),
                dataset=cfg.name,
            )
            save(cfg.out / "model.json", model)
    report["test_auc_ci95"] = interval(held, keys[test], cfg.seed)
    report["unseen_method_auc"] = {
        k: auc(predict(x[test][:, [0, i]], m)) for k, (i, m) in transfer.items()
    }
    tables, idx = np.unique(q[test].reshape(-1, 64), axis=0, return_inverse=True)
    report["by_quantizer"] = [
        {
            "table": t.tolist(),
            "photos": int((idx == i).sum()),
            "roc_auc": auc(held[idx == i]),
        }
        for i, t in enumerate(tables)
    ]
    with (cfg.out / "test_scores.csv").open("w", newline="", encoding="utf8") as stream:
        writer = csv.writer(stream)
        writer.writerow(["name", *LABELS])
        writer.writerows([n, *r] for n, r in zip(np.array(names)[test], held))
    save(cfg.out / "report.json", report)
    print("95% test AUC interval", report["test_auc_ci95"])


if __name__ == "__main__":
    main(options())
