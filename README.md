# Traceframe

**An offline case workspace for JPEG steganalysis, with a reproducible Python experiment.**

Can a model spot data-hiding patterns when an image looks unchanged? Traceframe reads JPEG brightness coefficients, scores a file independently and optionally compares it with a trusted original. File analysis runs locally.

[Install and reproduce](REPRODUCE.md) · [Research and results](RESEARCH.md) · [Interview walkthrough](INTERVIEW.md) · [Attribution](NOTICES.md)

## Open the dashboard

Open **docs/index.html** directly in Chrome or Edge. This single file contains the inspector, model, 16 demonstration JPEGs, case tools, charts and fonts. The example case and the 80,000-file research experiment are separate.

1. **Overview** opens case TF-0241. The dashboard processes four photographs and their three simulated variants. Select a bar or register row to change the highlighted JPEG. On a phone, tap the row to inspect the file directly. Use the arrow at the end of a row to open the full inspector.
2. **JPEG inspector** opens on EV-001, the J-UNIWARD astronaut example. Compare it with Original. The simulation changed 996 coefficients across 205 blocks. Hover, tap or use the arrow keys to inspect individual blocks.
3. **False alarm budget** controls the entire case. EV-001 is in the 93.6th percentile. At 10% the demo flags it. Change to 5% and the same bytes fall below the cutoff. A new case starts at 5%. Model validation has a separate control for exploring measured test errors.
4. **Review queue** lists flagged and unsupported files awaiting review. Edit an examiner note, then mark the review complete. That records a workflow decision. The score and model decision remain available in the inspector and report.
5. **Reports** supports print or Save as PDF and JSON export. Use Settings to set the analyst name before working. The default profile is a demonstration identity.

## Open a separate case

Select **Active case → Create case** to set a case ID and title, or use **Add evidence** while viewing the demo to open an independent case automatically. Select one or several authorized JPEG files, or drop them into the window. Import limits are 16 MiB and 12.6 megapixels per file and 64 MiB of combined evidence and references per case. The inspector accepts an optional same-size reference JPEG with matching luminance quantization. Confirm separately that it is an authentic copy of the same scene.

Files stay in tab memory. **Save the case archive before closing or reloading.** Open the case switcher or Export report menu to save a local .case.json archive. It includes the original images, references, recorded hashes, notes and log in readable form. Treat it as sensitive evidence. A standard JSON report excludes image bytes. Reopening an archive verifies file hashes against that archive, then reruns analysis with the current model. An archive can itself be edited. Keep a separate trusted acquisition record and originals. The session log does not provide a certified chain of custody.

The dashboard displays up to 16 adjacent bars around the selected evidence ID. Mini charts show the latest available file sizes, model percentiles, changed block counts and cumulative hashes for up to 16 items. A striped bar means the model cannot score that file. With a reference, the block chart groups the number of changes per block. Otherwise it shows nonzero AC density. Neither view establishes what caused an edit.

Use **Ctrl K** or **Command K** to find a file, hash, note or evidence ID. The Activity log records imports, threshold changes, review actions and report preparation in UTC.

## Typography

The display style checks for locally installed Glinken or Birthhold and falls back to the bundled Anton typeface. Use **Settings → Load licensed font** to load a TTF, OTF, WOFF or WOFF2 file for this session. DM Sans is bundled for labels and tables. The app never sends evidence or font data to a server.

## Evidence at a glance

| Measure | Result |
| --- | ---: |
| Controlled dataset | 20,000 photos, 80,000 JPEG files |
| Training / validation / test files | 59,500 / 10,108 / 10,392 |
| Distinct photographers across all splits | 8,683 |
| Features per file | 960 |
| Histogram baseline, test ROC AUC | 0.5181 |
| Selected linear detector, test ROC AUC | 0.5739 |
| Paired neural network, test ROC AUC | 0.5728 |
| Modified version ranked above its own original | 5,569 of 7,794 pairs (71.45%) |
| Recall at the default cutoff | 6.84% |
| False alarm rate on test originals | 4.66% |

**What this means.** The model learns a weak signal. Comparing versions of one photograph is easier than ranking unrelated files. At its default cutoff the detector misses most modifications. Use this prototype to study statistical detection and forensic error rates. A low score cannot clear a file. A high score cannot establish intent.

## Experiment design

The study uses MIRFLICKR-25K photos with simulated J-MiPOD, J-UNIWARD and UERD changes generated with conseal. No recoverable message is embedded. Photos belonging to one recorded owner stay together. Only luminance DCT values and the luminance quantization table enter the model. The released weights cover a 16 × 16 block grid and the standard quality-95 brightness table. Unsupported inputs retain block inspection and optional reference comparison.

The training pipeline can also read [ALASKA2](https://www.kaggle.com/competitions/alaska2-image-steganalysis/data). Metrics in this release are for the separate MIRFLICKR simulation. See the [reproduction guide](REPRODUCE.md) for both workflows.

## Repository map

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
