# Traceframe

**JPEG steganalysis and digital forensics in your browser**

In the astronaut demo, 996 JPEG coefficients change while the photo looks almost identical. Traceframe lets you inspect those changes block by block and test what a machine learning model can detect from the image alone.

[![Open live demo](assets/demo.svg)](https://satviktt.github.io/Traceframe/) &nbsp; [Research findings](RESEARCH.md) · [Reproduce the study](REPRODUCE.md) · [Credits](NOTICES.md)

[![Case TF-0241 with 16 sample files, two flags and a JPEG block map](assets/home.png)](https://satviktt.github.io/Traceframe/)

## Investigate a sample in one minute

1. Open the [dashboard](https://satviktt.github.io/Traceframe/) and select **JPEG inspector**. The first file, **EV-001**, is a J-UNIWARD simulation.
2. Switch between **Original** and **J-UNIWARD**. Select a square on the heatmap to locate the corresponding 8 × 8 block in the photograph.
3. Change the **false alarm budget** from 10% to 5%. The file stays at the 93.6th percentile, while the cutoff rises from the 90th to the 95th percentile. The flag disappears.

![JPEG inspector showing the selected image, the map of 996 changes and its 93.6th percentile score](assets/inspect.png)

The model scores each JPEG independently. The percentile tells you how many validation originals scored lower. The heatmap uses a reference image to count exact differences. Ordinary edits can also produce differences.

## What the experiment found

![Python 3.12, NumPy, scikit-learn and JavaScript](assets/stack.svg)

The benchmark uses **20,000 MIRFLICKR photographs**. Each supplied a reference and three simulated variants, one each for J-MiPOD, J-UNIWARD and UERD. These 80,000 JPEGs contain simulated embedding traces without recoverable messages. The 16 dashboard examples are separate.

All images from a given photographer stayed in one partition. The split contained 59,500 training files, 10,108 validation files and 10,392 test files.

| Detector | Validation ROC AUC | Test ROC AUC |
| --- | ---: | ---: |
| DCT histogram baseline | 0.5169 | 0.5181 |
| **Linear discriminant model with 960 features** | **0.5705** | **0.5739** |
| Paired neural network | 0.5701 | 0.5728 |

The selected model combines frequency counts, a shifted JPEG grid and local residual statistics. Its test AUC rose by 0.0558 over the baseline. When the scene stayed fixed, the modified image scored higher in **5,569 of 7,794 matched pairs (71.45%)**. That figure measures paired ranking, not single-image accuracy.

> **Operational limits**  
> At the default 5% validation false alarm budget the model detected 533 of 7,794 modifications (6.84%) and flagged 121 of 2,598 originals (4.66%). Resaving the originals at the same JPEG quality raised the false alarm rate to 6.58%. These results support research and manual inspection. A score alone cannot establish intent or clear a file.

[Read the full study](RESEARCH.md) · [Inspect the test scores](models/test_scores.csv) · [Review the feature extractor](traceframe/features.py)

## Run locally

Open [`docs/index.html`](docs/index.html) from a downloaded copy in Chrome or Edge. The bundled page contains the model, examples, charts and fonts. No server or Python setup is required for the dashboard.

To run the Python inspector and audit the published results on Windows, use PowerShell in the repository root.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe inspect_jpeg.py samples\astronaut-JUNIWARD.jpg --reference samples\astronaut-Cover.jpg
.\.venv\Scripts\python.exe tools\audit_results.py
```

The audit uses the included predictions and split manifest. See [REPRODUCE.md](REPRODUCE.md) for training from source photographs, tests and browser verification.

<details>
<summary><strong>Inspect your own files and preserve a case</strong></summary>

Use **Add evidence** to start a separate case from the demo. Review the analyst name in **Settings**. Files are processed locally in tab memory. The app accepts up to 16 MiB and 12.6 megapixels per JPEG, with a combined case limit of 64 MiB including references.

The released model expects a 16 × 16 luminance block grid and the standard quality-95 luminance table. Unsupported JPEGs remain available for block inspection and comparison. Preserve the original bytes. Recompression can change the evidence.

Use **Review queue** to record notes and review flagged or unscored files. Use **Reports** to print or save a PDF, or export JSON without image bytes.

**Save a case archive before closing or reloading.** Archives include the original bytes, references, notes and recorded hashes. Keep them outside the repository. Traceframe checks SHA-256 hashes on reopening. The archive and log are editable, so maintain a separate trusted acquisition record.

</details>

<details>
<summary><strong>Repository map</strong></summary>

| Path | Purpose |
| --- | --- |
| `docs/index.html` | Offline case workspace, inspector, charts and research links. Also a GitHub Pages entry point. |
| `traceframe/features.py` | JPEG coefficient extraction, shifted DCT grid and phase-aware residuals |
| `traceframe/data.py` | Strict group matching, duplicate checks, owner splits and feature cache |
| `traceframe/model.py` | Ridge LDA, paired neural network, thresholds and grouped uncertainty estimates |
| `train.py` | Selection by validation AUC, held-out evaluation and JSON export |
| `inspect_jpeg.py` | Command-line file inspection and optional reference comparison |
| `models/` | Parameters, scores, split manifest, metrics and benign edit control results |
| `web/` | JS worker, adapted JPEG decoder, markup, styles and license notices |
| `tools/` | Dataset preparation, result audit, standalone site build, browser tests and cross-language checks |
| `tests/` | Numerical, data integrity, inference and release checks |

This defensive research prototype does not recover hidden messages, identify a particular algorithm from an upload, inspect chroma-only changes or verify authenticity. Public-domain demonstration pictures are included. The source research collection stays with the original provider.

</details>
