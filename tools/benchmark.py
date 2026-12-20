"""Prepare the fixed payload-free MIRFLICKR benchmark with three conseal simulators."""

import os

for key in (
    "OPENBLAS_NUM_THREADS",
    "OMP_NUM_THREADS",
    "MKL_NUM_THREADS",
    "RAYON_NUM_THREADS",
):
    os.environ[key] = "1"
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import argparse, hashlib, time
from PIL import Image, ImageOps
import numpy as np
import jpeglib
import conseal as cl

CLASSES = ("Cover", "JMiPOD", "JUNIWARD", "UERD")


def build(job):
    src, dest = job
    name = src.name
    i = int(src.stem[2:])
    done = dest / "digests" / src.stem
    files = [str(dest / d / name) for d in CLASSES]
    if done.is_file() and all(Path(f).is_file() for f in files):
        return done.read_text().strip()
    with Image.open(src) as pic:
        crop = ImageOps.fit(
            pic.convert("RGB"), (128, 128), method=Image.Resampling.BICUBIC
        )
        crop.save(files[0], quality=95, subsampling=0, optimize=False)
    jpg = jpeglib.read_dct(files[0])
    coeff = jpg.Y.copy()
    if np.count_nonzero(coeff.reshape(-1, 64)[:, 1:]) < 100:
        return ""
    pixels = (
        jpeglib.read_spatial(files[0], out_color_space=jpeglib.JCS_GRAYSCALE)
        .spatial[:, :, 0]
        .copy()
    )
    for k, method in enumerate((cl.jmipod, cl.juniward, cl.uerd), 1):
        extra = {"x0": pixels} if k == 2 else {}
        changed = method.simulate_single_channel(
            y0=coeff, qt=jpg.qt[0], alpha=0.4, seed=400000 + i * 4 + k, **extra
        )
        if np.array_equal(changed, coeff):
            return ""
        jpg.Y = changed.astype(np.int16)
        jpg.write_dct(files[k])
    digest = hashlib.sha256(coeff.tobytes()).hexdigest()
    done.write_text(digest)
    return digest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--count", type=int, default=20000)
    parser.add_argument("--jobs", type=int, default=4)
    args = parser.parse_args()
    for sub in CLASSES + ("digests",):
        (args.out / sub).mkdir(exist_ok=True, parents=True)
    names = sorted(f"im{i}.jpg" for i in range(1, 25001))
    taken = {}
    start = time.monotonic()
    with ProcessPoolExecutor(max_workers=args.jobs) as pool:
        offset = 0
        while len(taken) < args.count:
            batch = names[offset : offset + min(200, args.count - len(taken))]
            if not batch:
                raise RuntimeError("Not enough eligible photographs.")
            work = [(args.source / name, args.out) for name in batch]
            for name, digest in zip(batch, pool.map(build, work, chunksize=4)):
                if digest and digest not in taken:
                    taken[digest] = name
                else:
                    for cls in CLASSES:
                        (args.out / cls / name).unlink(missing_ok=True)
                    (args.out / "digests" / Path(name).stem).unlink(missing_ok=True)
            offset += len(batch)
            print(f"{len(taken)} groups in {time.monotonic()-start:.1f} s", flush=True)
    (args.out / "sources.txt").write_text("\n".join(taken.values()) + "\n")


if __name__ == "__main__":
    main()
