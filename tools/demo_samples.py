"""Generate 16 fixed demonstration fixtures from public-domain photographs."""

from pathlib import Path
from tempfile import TemporaryDirectory
import shutil
from benchmark import build, CLASSES
from skimage import data

ROOT = Path(__file__).resolve().parents[1]
with TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    for label in CLASSES + ("digests",):
        (tmp / label).mkdir()
    for idx, (name, suffix) in enumerate(
        [("astronaut", "png"), ("rocket", "jpg"), ("chelsea", "png"), ("coffee", "png")]
    ):
        source = tmp / f"im{30001+idx}.jpg"
        shutil.copyfile(Path(data.__file__).parent / f"{name}.{suffix}", source)
        build((source, tmp))
        for label in CLASSES:
            shutil.copyfile(
                tmp / label / source.name, ROOT / "samples" / f"{name}-{label}.jpg"
            )
