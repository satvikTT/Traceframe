"""Measurements of stored luminance coefficients and floating-point JPEG residuals."""

import numpy as np
import jpeglib
from functools import lru_cache

VERSION = "tf-y-1"
LABELS = ("Cover", "JMiPOD", "JUNIWARD", "UERD")
F = np.arange(8)
BASIS = np.cos((2 * F[:, None] + 1) * F * (np.pi / 16)) / 2
BASIS[:, 0] = 1 / np.sqrt(8)
FILTERS = ((0, 2, 2.5), (0, 3, 5.0), (1, 1, 2.0), (2, 2, 6.0), (3, 3, 20.0))
BINS = 6


def read(path):
    img = jpeglib.read_dct(str(path))
    if img.num_components not in (1, 3) or min(img.height, img.width) < 32:
        raise ValueError(
            f"Expected a grayscale or YCbCr JPEG of at least 32 pixels per side: {path}"
        )
    return img.Y, img.qt[img.quant_tbl_no[0]]


def planes(y, q):
    blocks = BASIS @ (y.astype(float) * q) @ BASIS.T
    h, w = y.shape[:2]
    return blocks.transpose(0, 2, 1, 3).reshape(h * 8, w * 8)


def modes(y):
    """Histogram of each AC frequency in the bins 0, 1, 2, 3 or more."""
    z = np.minimum(np.abs(y.reshape(-1, 64).astype(np.int32)), 3)
    counts = np.bincount((z + np.arange(64, dtype=np.int32) * 4).ravel(), minlength=256)
    return np.sqrt(counts[4:] / len(z))


def phase(order):
    return np.minimum(F, (-F - order - 1) % 8)


@lru_cache(maxsize=25)
def phase_index(h, w, dy, dx):
    fy, fx = phase(dy), phase(dx)
    pairs = fy[:, None] * 8 + fx
    if dy == dx:
        pairs = np.minimum(pairs, pairs.T)
    _, groups = np.unique(pairs.ravel(), return_inverse=True)
    group = groups.reshape(8, 8)[np.arange(h)[:, None] % 8, np.arange(w) % 8]
    return (group * BINS).astype(np.int32), np.bincount(group.ravel())


def residuals(p, q):
    features = []
    scale = np.clip(np.sqrt(float(q[0, 0]) / 2), 1, 3)
    for dy, dx, step in FILTERS:
        total = count = 0
        for image in ((p, p.T) if dy != dx else (p,)):
            response = np.diff(np.diff(image, n=dy, axis=0), n=dx, axis=1)
            idx, n = phase_index(*response.shape, dy, dx)
            b = np.minimum(
                np.abs(response) / (step * scale) + 0.50000001, BINS - 1
            ).astype(np.int32)
            total = total + np.bincount((idx + b).ravel(), minlength=BINS * len(n))
            count = count + n
        hist = total.reshape(-1, BINS) / count[:, None]
        features.append(np.sqrt(hist.ravel()))
    return np.concatenate(features)


def shifted(p, q):
    """Project the reconstructed plane on a grid offset by four pixels."""
    patches = p[4:-4, 4:-4].reshape(p.shape[0] // 8 - 1, 8, p.shape[1] // 8 - 1, 8)
    dct = BASIS.T @ patches.transpose(0, 2, 1, 3) @ BASIS
    return modes(np.floor(np.abs(dct) / q + 0.50000001))


def extract(y, q):
    p = planes(y, q)
    return np.concatenate((modes(y), shifted(p, q), residuals(p, q))).astype(np.float32)


def from_file(path):
    return extract(*read(path))
