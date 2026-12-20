# Traceframe | Detecting hidden-data patterns in JPEGs

**Research question.** If a photograph looks unchanged, can a model still tell which version contains the statistical traces of steganography?

We tested 80,000 JPEG files derived from 20,000 real photographs. When comparing two versions of the same photograph, the model ranked the modified version higher in 71.45% of pairs. When screening individual files, the model achieved a test ROC AUC of 0.574. Under a strict alert budget it missed most modifications. The change in task explains why the two headline numbers differ.

## What an analyst can learn from a JPEG

JPEG compression divides brightness into blocks of 8 × 8 pixels. A discrete cosine transform (DCT) represents each block with a mean value and 63 patterns of varying frequency. Compression divides the coefficients by frequency-specific step sizes and rounds them. Some data-hiding methods make small changes to those stored integers. In the astronaut example, 996 brightness coefficients change by one, spread across 205 of the 256 blocks. The image still looks nearly identical.

Traceframe distinguishes three kinds of evidence.

| Analyst's question | Files available | Measurement |
| --- | --- | --- |
| Does a single JPEG merit review? | A single candidate | Score, rank among validation originals and a threshold chosen in advance |
| Which of these two versions ranks higher? | A matched pair with one modified image | Comparison of the two independently computed model scores |
| Which coefficients changed? | Candidate and trusted original | Direct count of differences per 8 × 8 block |

The heatmap uses the trusted original. The single-file model never sees that heatmap or original. A measured difference cannot tell us what caused the edit. No part of this study recovers secret messages.

## Research foundations

[Cogranne, Giboulot and Bas, IEEE WIFS 2020](https://doi.org/10.1109/WIFS49906.2020.9360896) describe ALASKA2, a challenge motivated by the diversity of real photographs. The [ALASKA collection](https://alaska.utt.fr/) describes 80,000 raw images. The [Kaggle competition](https://www.kaggle.com/competitions/alaska2-image-steganalysis/data) uses 75,000 labeled covers and three corresponding variants per cover, plus a separate unlabeled test set. A matched 80,000-file subset uses 20,000 source photos. These counting units matter when describing a project.

[Holub and Fridrich's DCTR research](https://doi.org/10.1109/TIFS.2014.2364918) motivates measuring residual distributions after reconstructing the luminance plane. Their [phase-aware projection model](https://ws.binghamton.edu/fridrich/Research/PHARM_05.pdf) motivates conditioning those statistics on a pixel's position in the JPEG grid. [Xu's first-place ALASKA2 solution](https://www.kaggle.com/competitions/alaska2-image-steganalysis/writeups/guanshuo-xu-1st-place-solution) combined spatial and DCT evidence with neural networks. Traceframe tests a smaller, CPU-friendly descriptor inspired by these approaches. The architectures, datasets and reported metrics differ.

[Giboulot et al.](https://doi.org/10.1016/j.image.2020.115888) identified the processing pipeline as a major source of mismatch in steganalysis. This motivated the benign editing control at the end of this report.

## Study population and leakage controls

This is an independent simulation study using [MIRFLICKR-25K](https://press.liacs.nl/mirflickr/) from Huiskes and Lew, 2008. The official archive matched the published checksum. The first 20,000 eligible files in lexical order supplied distinct brightness planes. The deterministic selection may introduce sampling bias. These photographs had already been processed before collection. An original here means the version before the study's simulator. The underlying photographs have no independent forensic certification.

The pipeline made a square center crop, resampled to 128 × 128 using bicubic interpolation and encoded each cover at JPEG quality 95 with 4:4:4 sampling. Three [conseal simulators](https://conseal.readthedocs.io/en/latest/reference/jpeg.html) started independently from the cover at 0.4 bits per nonzero AC coefficient. Only brightness was modified. The changes mimic the statistics of embedding and contain no recoverable payload.

| Method | What influences simulated changes |
| --- | --- |
| J-MiPOD | Estimated statistical detectability of local changes |
| J-UNIWARD | Relative changes in directional wavelet residuals |
| UERD | JPEG block energy and frequency information |

Every photo and all its variants stayed in one partition. All photographs from each recorded owner also stayed together. The first 1,200 development photos and every other photo from their owners were confined to training. The remaining owners were randomly allocated to reach approximately 70%, 15% and 15% of owners. Counts of photographs differ from those percentages because the owners contributed different numbers of pictures.

| Partition | Recorded owners | Photos | JPEGs |
| --- | ---: | ---: | ---: |
| Training | 6,078 | 14,875 | 59,500 |
| Validation | 1,302 | 2,527 | 10,108 |
| Test | 1,303 | 2,598 | 10,392 |
| Total | 8,683 | 20,000 | 80,000 |

No recorded owner or duplicate cover-coefficient digest crossed partitions. Similar photos under different owner IDs may remain. File sizes, EXIF data, hashes, folder names and source identifiers are excluded from inference.

## Features and learning

Let C denote stored brightness coefficients, Q the quantization table and B the orthonormal inverse DCT basis. A centered floating reconstruction of each block is B(C ⊙ Q)Bᵀ. Avoiding rounding and clipping preserves subtle residuals.

| Family | Dimensions | Measurement |
| --- | ---: | --- |
| Stored DCT | 252 | Four magnitude bins (0, 1, 2, ≥3) for each of 63 AC modes |
| Shifted grid | 252 | Reproject the reconstructed plane four pixels off the grid, requantize and repeat the counts |
| Phase-aware residuals | 456 | Five local difference filters, symmetry pooling by JPEG grid position and six bins per pooled histogram |

Each histogram uses the square root of its relative frequencies. The histogram baseline and the full 960-feature model use linear discriminant analysis (LDA), training-only standardization, equal weight for original and pooled modified classes and a ridge parameter chosen on validation AUC.

The neural alternative adds a 32-unit tanh network to the frozen linear score. It uses training-only whitening and Adam with 256 photo groups per batch. Its objective adds a pair-ranking penalty to balanced binary cross entropy. The penalty increases when a modified image scores below its own cover. Epoch 4 of 12 produced the best validation AUC.

## Held-out results

| Detector | Validation AUC | Test AUC | Recall at its own 5% validation budget |
| --- | ---: | ---: | ---: |
| Stored histogram | 0.5169 | 0.5181 | 4.31% |
| Full linear model | 0.5705 | 0.5739 | 6.84% |
| Paired neural model | 0.5701 | 0.5728 | 7.33% |

The extra measurements improved test AUC by 0.0558 over the histogram baseline. The two full models were close. Validation AUC favored the linear model, while the network achieved slightly higher recall at its own cutoff. These differences do not establish a statistically significant advantage for either model.

The chosen model's 95% bootstrap interval for test AUC was 0.5697–0.5788. Each of 500 resamples draws test owners with replacement and retains all their files. This describes variation in the tested owners, excluding uncertainty from retraining or deployment on a different population.

**Matched photos tell a different story.** The modified file ranked higher in 5,569 of 7,794 pairs (71.45%, 95% interval 70.34–72.60% from 2,000 owner resamples). No scores tied. Across unrelated photos, the AUC corresponds to a 57.39% ranking success rate. Holding the scene constant reduces the nuisance variation present in blind screening. Neither metric measures message recovery.

| Method | Blind AUC | Ranked above its own original | Detections out of 2,598 | AUC with method withheld |
| --- | ---: | ---: | ---: | ---: |
| J-MiPOD | 0.5661 | 70.13% | 164 | 0.5644 |
| J-UNIWARD | 0.5687 | 70.32% | 167 | 0.5658 |
| UERD | 0.5869 | 73.90% | 202 | 0.5825 |

The final column retrains the full linear model with one modification method excluded from training and validation, then tests that method against untouched covers. The small drops are consistent with shared signals in this controlled pipeline. They do not establish generalization to other embedding families.

## What the numbers mean for security operations

Flagging every image would achieve 75% accuracy because three out of every four examples were modified. It would also flag every original. The detector therefore sets a threshold using validation originals only.

| Validation false alarm budget | Test false alarm rate | Detection rate |
| --- | ---: | ---: |
| 1% | 0.65% | 1.45% |
| 5% | 4.66% | 6.84% |
| 10% | 8.81% | 13.93% |
| 20% | 19.82% | 27.91% |

The default cutoff yielded 533 true alerts, 121 false alerts, 2,477 correctly unflagged originals and 7,261 misses. If just 1% of 10,000 files had comparable changes, these rates would imply roughly 7 true alerts and 461 false alerts. The prototype is unsuitable for automatic blocking, clearing files or making accusations.

## Benign editing control

After locking the model, we performed ordinary edits on all 2,598 test covers. Both transformations retained the original output dimensions and quality setting. Neither involved the embedding simulators.

| Processing | Alerts | Alert rate | Newly flagged files |
| --- | ---: | ---: | ---: |
| Original | 121 | 4.66% | — |
| Decode to RGB and save again at quality 95 | 171 | 6.58% | 74 |
| Crop to 120 × 120, resample to 128 × 128 and save at quality 95 | 33 | 1.27% | 31 |

Resaving increased the alert count by 50. This net change masks 74 newly flagged files and 24 previously flagged photos that dropped below threshold. The crop experiment moved the total in the other direction. Matching the quantization table and dimensions alone cannot establish a comparable image source.

## Next experiment

Use fresh native images from additional sources and the official ALASKA2 labeled set to evaluate multiple JPEG quality factors and color-channel embedding. Compare the linear baseline with a compact convolutional model that preserves high-resolution residuals. Preselect the alert budget and retain the same photograph groups for each candidate. Report matched uncertainty intervals before making a deployment claim. The supplied loader supports this extension. The results above belong solely to the MIRFLICKR protocol.
