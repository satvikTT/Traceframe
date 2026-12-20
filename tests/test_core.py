import csv, json, unittest
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from scipy.fft import idctn
from traceframe.features import LABELS, read, extract, planes, from_file
from traceframe.model import (
    auc,
    evaluate,
    interval,
    neural_loss_grad,
    threshold,
    train_candidates,
    predict,
)
from traceframe.data import discover, split
from inspect_jpeg import inspect

ROOT = Path(__file__).resolve().parents[1]


class TestExtraction(unittest.TestCase):
    def test_idct_reference(self):
        y, q = read(ROOT / "samples/rocket-Cover.jpg")
        self.assertEqual(len(extract(y, q)), 960)
        expected = idctn(y.astype(float) * q, axes=(-2, -1), norm="ortho")
        actual = planes(y, q).reshape(16, 8, 16, 8).transpose(0, 2, 1, 3)
        np.testing.assert_allclose(expected, actual, atol=1.0e-9)

    def test_fixtures(self):
        for scene in ("astronaut", "rocket", "coffee", "chelsea"):
            y, q = read(ROOT / f"samples/{scene}-Cover.jpg")
            for name in LABELS[1:]:
                y1, q1 = read(ROOT / f"samples/{scene}-{name}.jpg")
                self.assertTrue(np.array_equal(q, q1))
                self.assertGreater(np.count_nonzero(y1 - y), 0)
                self.assertTrue(np.isfinite(extract(y1, q1)).all())

    def test_renaming_has_no_effect(self):
        p = ROOT / "samples/coffee-JUNIWARD.jpg"
        with TemporaryDirectory() as folder:
            dest = Path(folder) / "Cover.jpg"
            dest.write_bytes(p.read_bytes())
            np.testing.assert_array_equal(from_file(p), from_file(dest))

    def test_strict_matched_sets(self):
        with TemporaryDirectory() as folder:
            d = Path(folder)
            for cls in LABELS:
                (d / cls).mkdir()
                for i in range(18):
                    (d / cls / f"{i}.jpg").touch()
            self.assertEqual(discover(d, 12, 73), discover(d, 12, 73))
            (d / "UERD/1.jpg").unlink()
            with self.assertRaises(ValueError):
                discover(d, None, 73)

    def test_no_owner_leakage(self):
        names = list(map(str, range(120)))
        owners = {k: int(k) // 3 for k in names}
        part = split(names, 23, owners, pilot=15)
        self.assertTrue((part[:15] == 0).all())
        self.assertEqual(set(part), {0, 1, 2})
        for g in range(40):
            self.assertEqual(len(set(part[g * 3 : g * 3 + 3])), 1)


class TestLearning(unittest.TestCase):
    def test_threshold_handles_ties(self):
        x = np.repeat(np.arange(7), 10)
        for rate in (0.01, 0.05, 0.1, 0.25, 0.5):
            self.assertLessEqual(float(np.mean(x > threshold(x, rate))), rate)

    def test_curve_and_confusion(self):
        x = np.tile([0.0, 1.0, 2.0, 3.0], (30, 1))
        e = evaluate(x, 1.0)
        self.assertEqual(e["roc_auc"], 1.0)
        self.assertEqual([e[k] for k in ("tp", "tn", "fp", "fn")], [60, 30, 0, 30])
        self.assertEqual(interval(x, np.arange(30), 1, 30), [1.0, 1.0])
        self.assertEqual(auc(x * 0), 0.5)
        self.assertEqual(interval(x * 0, np.arange(30), 1, 30), [0.5, 0.5])

    def test_loss_gradient(self):
        scores = np.random.default_rng(5).normal(size=(5, 4))
        _, grad = neural_loss_grad(scores)
        for i in range(scores.size):
            delta = np.zeros_like(scores)
            delta.flat[i] = 1e-6
            numerical = (
                neural_loss_grad(scores + delta)[0]
                - neural_loss_grad(scores - delta)[0]
            ) / 2e-6
            self.assertAlmostEqual(numerical, grad.flat[i], places=7)

    def test_training_and_export(self):
        x = np.random.default_rng(6).normal(size=(120, 4, 18)).astype("float32")
        x[:, 1:, 0] += 4
        models = train_candidates(x[:80], x[80:], 6, epochs=2)
        for score, model in models.values():
            self.assertGreater(score, 0.92)
            s = predict(x[80:], json.loads(json.dumps(model)))
            self.assertAlmostEqual(auc(s), score, places=4)


@unittest.skipUnless((ROOT / "models/report.json").exists(), "Model not packaged")
class TestRelease(unittest.TestCase):
    def test_release(self):
        result = json.loads((ROOT / "models/report.json").read_text())
        model = json.loads((ROOT / "models/model.json").read_text())
        with (ROOT / "models/test_scores.csv").open() as stream:
            data = list(csv.DictReader(stream))
        scores = np.asarray([[float(row[label]) for label in LABELS] for row in data])
        actual = evaluate(scores, model["cutoff"])
        chosen = result["experiments"][result["chosen"]]
        for k in ("tp", "fn", "fp", "tn", "roc_auc"):
            self.assertAlmostEqual(actual[k], chosen[k])
        self.assertEqual(len(scores), result["partitions"]["test"]["photos"])
        self.assertEqual(result["images"], 80000)
        self.assertTrue(model["reference"] == sorted(model["reference"]))
        demo = inspect(
            ROOT / "samples/astronaut-JUNIWARD.jpg",
            model,
            ROOT / "samples/astronaut-Cover.jpg",
        )
        self.assertEqual(demo["comparison"]["changed_coefficients"], 996)
        self.assertAlmostEqual(
            demo["validation_cover_percentile"], 93.628808864, places=4
        )

    def test_release_groups(self):
        with (ROOT / "models/split.csv").open() as f:
            rows = list(csv.DictReader(f))
        self.assertEqual(len(set(r["cover_digest"] for r in rows)), 20000)
        allocations = {}
        for row in rows:
            key = row["group_key"]
            self.assertEqual(
                allocations.setdefault(key, row["partition"]), row["partition"]
            )
        self.assertTrue(all(r["partition"] == "train" for r in rows[:1200]))


if __name__ == "__main__":
    unittest.main()
