# Running Traceframe

The shortest path to a demo is to open **docs/index.html** in a modern browser. The page reads JPEG bytes and runs a worker on the device. No account, server or Python setup is required.

## Python on Windows

Extract the ZIP. Open the folder containing `train.py` in VS Code and run these commands in PowerShell. They use Python 3.12 without changing script execution policy.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe inspect_jpeg.py samples\astronaut-JUNIWARD.jpg --reference samples\astronaut-Cover.jpg
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe tools\audit_results.py
```

On macOS or Linux use `python3.12 -m venv .venv` and substitute `.venv/bin/python` for the Windows interpreter path. The released training run used Linux on CPU. Prefer the browser worker for unfamiliar submissions. Use trusted datasets for native Python experiments.

## Verify the shipped results

The audit reads the group manifest, validation reference distribution and held-out scores. It recomputes the AUC, confusion counts and owner bootstrap intervals without downloading the dataset. Reproducing the scores from raw pixels requires the archive.

With Node.js installed, compare JavaScript feature extraction and scoring against Python on 16 demo files and three progressive JPEG controls.

```powershell
.\.venv\Scripts\python.exe tools\check_browser.py
.\.venv\Scripts\python.exe tools\build_web.py
```

The build produces a self-contained **docs/index.html**. The `docs` directory can serve as a GitHub Pages source. A CI workflow runs the checks on Linux. The build itself does not publish anything.

## Check the case workspace

The optional browser suite opens the built dashboard from disk. It tests the evidence queue, case isolation, SHA-256 checks, archive rejection, reference comparison, report exports, responsive layouts and offline operation. Run these commands from the extracted project directory.

```powershell
.\.venv\Scripts\python.exe -m pip install playwright
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe tools\check_workspace.py
```

The CHROMIUM environment variable can point to an installed Chromium executable. Use the release model for these regression tests. The demo opens with a 10% validation false alarm budget to illustrate the tradeoff. Imported cases and the reported benchmark use 5% by default.

## Regenerate the 80,000-file benchmark

1. Get **mirflickr25k.zip** from the [Leiden University project](https://press.liacs.nl/mirflickr/mirdownload.html). The project lists an MD5 transfer checksum of `A23D0A8564EE84CDA5622A6C2F947785`. An alternative is the [complete MIRFLICKR mirror](https://www.kaggle.com/datasets/matteocastrignano/mirflickr). The preparation tool recognizes both directory structures. Keep the metadata. Review the collection requirements and individual licenses.
2. Put the ZIP in the project directory and use its filename in the second command. The original archive is about 3 GB. Allow approximately 12 GB free for the download, extracted images, derived samples, cache and environment.
3. Run the commands below. The preparation script reads the metadata and creates pseudonymous owner groups. The builder uses a fixed, reproducible simulation with no input message. Keep all derived research images local. Use a clean destination for a different run. Repeat the same benchmark command to resume an interrupted job with unchanged input.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-research.txt
.\.venv\Scripts\python.exe tools\prepare_mir.py mirflickr25k.zip
.\.venv\Scripts\python.exe tools\benchmark.py data\mirflickr data\controlled --count 20000 --jobs 4
$env:TRACEFRAME_THREADS = '4'
.\.venv\Scripts\python.exe train.py --data data\controlled --owners data\owners.csv --groups 20000 --pilot 1200 --seed 2026 --epochs 12 --jobs 2 --transfer --name "MIRFLICKR-25K controlled simulation" --out runs\replication
.\.venv\Scripts\python.exe tools\audit_results.py runs\replication
.\.venv\Scripts\python.exe tools\benign_control.py data\controlled --models runs\replication --out runs\replication\benign_controls.json
.\.venv\Scripts\python.exe tools\build_web.py --model-dir runs\replication --output runs\replication\index.html
```

The pilot flag keeps the 1,200 development photos and their owners in training. Remaining owners are shuffled to reach approximately 70/15/15 percent by owner. The immutable release model stays in `models`. Numeric libraries, encoder builds, processor type and thread counts can lead to small changes across machines.

For a rehearsal, choose fresh output folders, set the count and group number to 200 and omit `--pilot 1200`. A run that small checks the workflow but gives a noisy estimate of performance.

## Evaluate ALASKA2 independently

Get the [official competition archive](https://www.kaggle.com/competitions/alaska2-image-steganalysis/data) using permitted access. Follow the competition terms. Preserve the compressed files. The parent directory must contain `Cover`, `JMiPOD`, `JUNIWARD` and `UERD` with identical filename sets. The unlabeled `Test` directory is ignored.

```powershell
.\.venv\Scripts\python.exe train.py --data D:\ALASKA2 --groups 20000 --seed 2026 --transfer --name "ALASKA2 grouped subset" --out runs\alaska
.\.venv\Scripts\python.exe tools\audit_results.py runs\alaska
.\.venv\Scripts\python.exe tools\build_web.py --model-dir runs\alaska --output runs\alaska\index.html
```

This samples 20,000 complete filename groups uniformly without replacement. Omit `--groups` to use all labeled files. Start small to estimate memory and time. Every quantization table receives its own summary in the JSON report. When owner metadata is absent, the split groups by filename. Different names can still share a photographer or depict similar scenes. Duplicate cover coefficient planes across filenames stop the run.

A rebuilt 512 × 512 model will decline to score the 128 × 128 demo photos. Open matching benchmark JPEGs instead. Image resolution, compression, color-channel changes and payload sizes differ from the bundled experiment. Traceframe uses ordinary ROC AUC. The original competition used a weighted metric.

## Troubleshooting

- **Outside model scope** means the luminance table or block grid differs from training. The release expects 16 × 16 blocks and the standard Q95 brightness table. Preserve the original. Resizing or recompressing it to force a score changes evidence.
- **Reference mismatch** means resolution or quantization differs. A trusted original from the same encoding process is needed for a meaningful comparison.
- Lower `--jobs` or try fewer groups to reduce memory use. The extraction cache keys on path, file size, modification time and extractor version. Choose a fresh `--cache` directory after any data restore that preserves sizes and timestamps.
- The offline page needs JavaScript and local workers. If an embedded preview restricts scripts, download the HTML and open it directly.
