"""Regularized linear detector and an optional paired neural correction."""

import numpy as np
from scipy.special import expit
from scipy.linalg import solve, cholesky, solve_triangular
from sklearn.metrics import roc_auc_score, roc_curve
from .features import LABELS


def labels(scores):
    return np.tile(np.arange(scores.shape[1]) > 0, len(scores))


def auc(scores):
    return float(roc_auc_score(labels(scores), scores.ravel()))


def threshold(negatives, fpr=0.05):
    """A score must strictly exceed this cutoff. Exact ties stay below it."""
    if not 0 < fpr < 1:
        raise ValueError("FPR must lie between zero and one")
    vals = np.sort(np.asarray(negatives))
    return float(vals[len(vals) - 1 - int(len(vals) * fpr)])


def evaluate(scores, cutoff):
    detected = scores > cutoff
    fp = int(detected[:, 0].sum())
    tp = int(detected[:, 1:].sum())
    n = len(scores)
    result = {
        "roc_auc": auc(scores),
        "fpr": fp / n,
        "recall": tp / (3 * n),
        "tp": tp,
        "fp": fp,
        "tn": n - fp,
        "fn": 3 * n - tp,
        "methods": {},
    }
    for i, label in enumerate(LABELS[1:], start=1):
        s = scores[:, [0, i]]
        result["methods"][label] = {
            "roc_auc": auc(s),
            "recall": float(detected[:, i].mean()),
            "paired_win": float(
                ((s[:, 1] > s[:, 0]) + 0.5 * (s[:, 1] == s[:, 0])).mean()
            ),
        }
    fpr, tpr, _ = roc_curve(labels(scores), scores.ravel())
    idx = np.unique(np.round(np.linspace(0, len(fpr) - 1, 151)).astype(int))
    result["roc"] = [[float(fpr[i]), float(tpr[i])] for i in idx]
    return result


def interval(scores, keys, seed, repeats=500):
    """Owner-clustered bootstrap with weighted ranks. Tied observations get half credit."""
    _, k = np.unique(keys, return_inverse=True)
    n = k.max() + 1
    _, rank = np.unique(scores.ravel(), return_inverse=True)
    r = rank.reshape(scores.shape)
    size = rank.max() + 1
    rng = np.random.default_rng(seed)
    results = []
    for _ in range(repeats):
        freq = np.bincount(rng.integers(0, n, n), minlength=n)[k]
        neg = np.bincount(r[:, 0], weights=freq, minlength=size)
        pos = np.bincount(r[:, 1:].ravel(), weights=np.repeat(freq, 3), minlength=size)
        results.append(
            float((pos * (np.cumsum(neg) - 0.5 * neg)).sum() / (neg.sum() * pos.sum()))
        )
    return np.percentile(results, [2.5, 97.5]).tolist()


def neural_loss_grad(logits, weight=0.5):
    """Balanced binary cross-entropy plus softplus on matched ranking errors."""
    pos = logits[:, 1:]
    neg = logits[:, :1]
    margin = pos - neg
    loss = (np.logaddexp(0, neg).mean() + np.logaddexp(0, -pos).mean()) / 2
    loss += weight * np.logaddexp(0, -margin).mean()
    d = -weight * expit(-margin) / 3
    grad = np.empty_like(logits)
    grad[:, :1] = expit(neg) / 2 - d.sum(axis=1, keepdims=True)
    grad[:, 1:] = -expit(-pos) / 6 + d
    return float(loss), grad / len(logits)


def predict(x, model):
    """Portable inference from plain JSON weights."""
    a = np.asarray(x)[..., : model["features"]]
    s = a @ np.asarray(model["linear"]) + model["bias"]
    if "hidden" in model:
        z = a @ np.asarray(model["hidden"]) + np.asarray(model["offsets"])
        s = s + np.tanh(z) @ np.asarray(model["output"])
    return s


def fit_linear(train, val):
    """LDA with a pooled class-balanced covariance. Choose lambda on validation only."""
    mean = train.mean((0, 1), dtype=float)
    sd = train.std((0, 1), dtype=float).clip(1.0e-5)
    x = ((train - mean) / sd).astype(np.float32)
    a = x[:, 0].astype(float)
    b = x[:, 1:].reshape(-1, len(mean)).astype(float)
    diff = b.mean(0) - a.mean(0)
    a -= a.mean(0)
    b -= b.mean(0)
    cov = (a.T @ a / len(a) + b.T @ b / len(b)) * 0.5
    best = None
    for lam in (1.0e-5, 1.0e-4, 0.001, 0.01, 0.1, 1.0):
        raw = solve(cov + lam * np.eye(len(sd)), diff, assume_a="pos") / sd
        model = {
            "kind": "ridge LDA",
            "ridge": lam,
            "features": len(sd),
            "linear": raw.tolist(),
            "bias": -float(mean @ raw),
        }
        score = auc(predict(val, model))
        if best is None or score > best[0]:
            best = (score, model)
    return best


def fit_network(train, val, seed, epochs, linear):
    """Learn a 32-unit tanh correction to a locked linear score.
    The training-only whitening transform is folded into the exported first layer.
    """
    rng = np.random.default_rng(seed)
    dim = train.shape[-1]
    center = train.mean((0, 1), dtype=float)
    sd = train.std((0, 1), dtype=float).clip(1.0e-5)
    x = ((train - center) / sd).reshape(-1, dim).astype(np.float32)
    cov = (x.T @ x).astype(float) / len(x)
    lower = cholesky(cov + 0.004 * np.eye(dim), lower=True)
    transform = solve_triangular(lower, np.eye(dim), lower=True).T
    x = (x @ transform.astype(np.float32)).reshape(train.shape)
    transform = transform / sd[:, None]
    vx = ((val - center) @ transform).astype(np.float32)
    base = predict(train, linear).astype(np.float32)
    vbase = predict(val, linear)
    width = 32
    w = (rng.normal(size=(dim, width)) / np.sqrt(dim)).astype(np.float32)
    b = np.zeros(width, dtype=np.float32)
    out = (rng.normal(size=width) * 0.02).astype(np.float32)
    params = [w, b, out]
    m = [np.zeros_like(p) for p in params]
    v = [np.zeros_like(p) for p in params]
    it = 0
    best = None
    for epoch in range(epochs):
        order = rng.permutation(len(x))
        for i in range(0, len(order), 256):
            g = order[i : i + 256]
            batch = x[g].reshape(-1, dim)
            h = np.tanh(batch @ w + b)
            logits = (h @ out).reshape(-1, 4) + base[g]
            _, dl = neural_loss_grad(logits)
            da = (dl.reshape(-1, 1) * out) * (1 - h * h)
            gradients = [
                batch.T @ da + 0.00025 * w,
                da.sum(0),
                h.T @ dl.ravel() + 0.00025 * out,
            ]
            it += 1
            for k, (param, d) in enumerate(zip(params, gradients)):
                m[k] = 0.9 * m[k] + 0.1 * d
                v[k] = 0.999 * v[k] + 0.001 * d * d
                param -= (
                    0.0015
                    * (m[k] / (1 - 0.9**it))
                    / (np.sqrt(v[k] / (1 - 0.999**it)) + 1.0e-7)
                )
        scores = (
            vbase
            + np.tanh(vx.reshape(-1, dim) @ w + b).reshape(*vbase.shape, width) @ out
        )
        quality = auc(scores)
        if best is None or quality > best[0]:
            exported = transform @ w
            best = (
                quality,
                dict(
                    linear,
                    kind="paired MLP + ridge LDA",
                    epoch=epoch + 1,
                    hidden=exported.tolist(),
                    offsets=(b - center @ exported).tolist(),
                    output=out.tolist(),
                ),
            )
        print(f"Epoch {epoch+1:02d}   validation AUC {quality:.4f}", flush=True)
    return best


def train_candidates(train, val, seed=42, epochs=12):
    candidates = {}
    for name, sl in (
        ("DCT counts", slice(0, 252)),
        ("DCT + shifted grid + residuals", slice(None)),
    ):
        candidates[name] = fit_linear(train[:, :, sl], val[:, :, sl])
    if epochs:
        candidates["Paired neural network"] = fit_network(
            train, val, seed, epochs, candidates["DCT + shifted grid + residuals"][1]
        )
    return candidates
