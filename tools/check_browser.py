"""Verify the independent browser implementation against the Python model."""

from pathlib import Path
import json, subprocess, sys, tempfile
from PIL import Image

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from traceframe.features import read, extract
from traceframe.model import predict

if __name__ == "__main__":
    model = json.loads(
        Path(
            sys.argv[1] if len(sys.argv) > 1 else root / "models/model.json"
        ).read_text()
    )
    cases = []
    with tempfile.TemporaryDirectory() as folder:
        paths = sorted((root / "samples").glob("*.jpg"))
        for i, (shape, mode, quality) in enumerate(
            [((512, 512), "RGB", 90), ((135, 131), "L", 75), ((119, 165), "RGB", 95)]
        ):
            p = Path(folder) / f"control{i}.jpg"
            Image.open(paths[0]).convert(mode).resize(shape).save(
                p, quality=quality, progressive=True
            )
            paths.append(p)
        for p in paths:
            y, q = read(p)
            x = extract(y, q)
            case = dict(
                path=str(p), features=x.tolist(), score=float(predict(x, model))
            )
            if "-" in p.stem:
                ref = p.with_name(p.stem.split("-")[0] + "-Cover.jpg")
                case.update(reference=str(ref), changed=int((y != read(ref)[0]).sum()))
            cases.append(case)
        subprocess.run(
            ["node", "tests/engine_check.js"],
            input=json.dumps(dict(model=model, files=cases)),
            text=True,
            cwd=root,
            check=True,
        )
