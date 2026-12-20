"""Strict matching, order-independent splits and cached extraction."""

from pathlib import Path
import hashlib, os
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from .features import LABELS, VERSION, read, extract


def discover(root, count, seed):
    folders = [root / label for label in LABELS]
    sets = [
        {
            p.name
            for p in d.iterdir()
            if p.suffix.lower() in {".jpg", ".jpeg"} and p.is_file()
        }
        for d in folders
    ]
    common = set.intersection(*sets)
    if not common or any(s != common for s in sets):
        raise ValueError(
            f"Expected all four versions per photo. Found {len(common)} complete groups and class sizes {list(map(len,sets))}"
        )
    if count is None:
        count = len(common)
    if not 10 <= count <= len(common):
        raise ValueError(f"Select between 10 and {len(common)} groups")
    return sorted(
        np.random.default_rng(seed).permutation(sorted(common))[:count].tolist()
    )


def split(names, seed, owners=None, pilot=0):
    keys = [owners[n] for n in names] if owners else names
    order = np.random.default_rng(seed + 1).permutation(sorted(set(keys)))
    if pilot:
        force = set(keys[:pilot])
        if len(force) >= 0.7 * len(order):
            raise ValueError("Too many pilot groups")
        order = sorted(order, key=lambda k: k not in force)
    if len(order) < 10:
        raise ValueError("Insufficient distinct groups")
    mapping = {
        key: (
            0 if i < int(len(order) * 0.70) else 1 if i < int(len(order) * 0.85) else 2
        )
        for i, key in enumerate(order)
    }
    return np.array([mapping[key] for key in keys], dtype=np.int8)


def one_group(job):
    root, name = job
    matrix = []
    for label in LABELS:
        y, q = read(root / label / name)
        if not matrix:
            qt = q.copy()
            shape = y.shape[:2]
            fingerprint = hashlib.sha256(y.tobytes() + q.tobytes()).hexdigest()
        if not np.array_equal(q, qt) or y.shape[:2] != shape:
            raise ValueError(f"Inconsistent rendering of {name}")
        matrix.append(extract(y, q))
    return np.stack(matrix), qt, shape, fingerprint


def load_features(root, names, cache, jobs):
    cache.mkdir(exist_ok=True, parents=True)
    chunks = []
    with ProcessPoolExecutor(max_workers=jobs) as pool:
        for off in range(0, len(names), 200):
            group = names[off : off + 200]
            h = hashlib.sha256(VERSION.encode())
            for n in group:
                for label in LABELS:
                    p = root / label / n
                    s = p.stat()
                    h.update(f"{p.resolve()}|{s.st_size}|{s.st_mtime_ns}".encode())
            part = cache / (h.hexdigest() + ".npz")
            fields = ("x", "q", "shape", "digest")
            if not part.exists():
                values = list(
                    pool.map(one_group, [(root, n) for n in group], chunksize=4)
                )
                with part.with_suffix(".tmp").open("wb") as stream:
                    np.savez(stream, **dict(zip(fields, map(np.stack, zip(*values)))))
                os.replace(part.with_suffix(".tmp"), part)
            with np.load(part, allow_pickle=False) as saved:
                chunks.append(tuple(saved[k] for k in fields))
            if off % 1000 == 0:
                print(f"Loaded {off+len(group)}/{len(names)} groups", flush=True)
    x, q, shape, digests = (np.concatenate(c) for c in zip(*chunks))
    if len(set(digests)) != len(names):
        raise ValueError(
            "Duplicate cover planes. Deduplicate matched groups and rerun."
        )
    if not np.all(np.isfinite(x)):
        raise ValueError("Non-finite inputs")
    return x, q, shape, digests
