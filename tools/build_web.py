"""Package the HTML, JS worker, metrics, weights and demo files into one offline inspector."""

import argparse, base64, csv, json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
src = root / "web"


def text(path):
    return path.read_text(encoding="utf8")


def encoded(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")


def build(folder, output):
    report = json.loads(text(folder / "report.json"))
    model = json.loads(text(folder / "model.json"))
    with (folder / "test_scores.csv").open(newline="") as f:
        reader = csv.reader(f)
        next(reader)
        held = [[float(x) for x in row[1:]] for row in reader]
    assert len(held) == report["partitions"]["test"]["photos"]
    if (folder / "benign_controls.json").exists():
        report["controls"] = json.loads(text(folder / "benign_controls.json"))
    payload = dict(
        report=report,
        model=model,
        held=held,
        samples={p.name: encoded(p) for p in sorted((root / "samples").glob("*.jpg"))},
        reading=json.loads(text(src / "sources.json")),
    )
    style = text(src / "style.css").replace(
        "FONTDATA", encoded(src / "vendor/dmsans.ttf")
    )
    style = style.replace("DISPLAYDATA", encoded(src / "vendor/display.ttf"))
    engine = text(src / "vendor/jpeg-dct.js") + "\n" + text(src / "engine.js")
    notices = "\n".join(
        text(src / "vendor" / name)
        for name in [
            "jpeg-js.LICENSE",
            "APACHE-2.0.txt",
            "DMSans-OFL.txt",
            "Anton-OFL.txt",
        ]
    )
    page = (
        text(src / "index.html")
        .replace("/*STYLE*/", style)
        .replace("/*ENGINE*/", engine)
    )
    page = page.replace(
        "/*PAYLOAD*/",
        json.dumps(payload, separators=(",", ":"), allow_nan=False).replace(
            "<", "\\u003c"
        ),
    )
    page = page.replace("/*UI*/", text(src / "ui.js")).replace(
        "/*NOTICES*/", notices.replace("--", "- -")
    )
    assert page.count("<!doctype html>") == 1 and page.count('id="payload"') == 1
    assert "FONTDATA" not in page and "/*STYLE*/" not in page and "/*UI*/" not in page
    output.parent.mkdir(exist_ok=True, parents=True)
    output.write_bytes(page.encode("utf8"))
    print(output, output.stat().st_size, "bytes")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--model-dir", type=Path, default=root / "models")
    p.add_argument("--output", type=Path, default=root / "docs/index.html")
    a = p.parse_args()
    build(a.model_dir, a.output)
