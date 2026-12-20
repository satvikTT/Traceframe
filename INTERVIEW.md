# A 90-second recruitment demo

## Positioning

Connect image forensics from cybersecurity with statistical model evaluation from AI. The question to answer is why a detailed difference map and a weak single-image prediction can both be correct.

## Walkthrough

**0–20 seconds.** Open case TF-0241. Point out the two flagged files in the demonstration batch, then open EV-001 in the JPEG inspector. Switch between Original and J-UNIWARD on the astronaut. The two previews look almost identical. Point out the 996 changed brightness coefficients across 205 blocks. Select one square and explain why the trusted original makes this measurement possible.

**20–45 seconds.** The selected file reaches the 93.6th percentile among validation originals. The demo flags it at a 10% false alarm budget. Change to the standard 5% setting to demonstrate a miss. The bytes stayed fixed while the decision rule changed. A more permissive rule also generates more false alarms.

**45–65 seconds.** Open Model validation. The model ranked the modified version higher in 71.45% of matched pairs. Across unrelated images its AUC was 0.574. Scene variation makes blind screening harder. At the default cutoff the model missed 7,261 of 7,794 modifications.

**65–90 seconds.** Show the benign editing control. Resaving originals at the same JPEG quality moved the alert rate from 4.66% to 6.58%. Explain why analysts must test the actual image-processing pipeline they expect to encounter.

## CV wording

**Traceframe | JPEG steganalysis · Python, NumPy, scikit-learn, JavaScript**

- Built an offline JPEG forensics tool and evaluated 960 DCT and residual features on 80,000 files derived from 20,000 photos across three simulated embedding methods.
- Compared linear and neural detectors using photographer-separated splits, improving test ROC AUC from 0.518 to 0.574 over a histogram baseline and measuring false alarms after benign edits.

Use these lines once you can explain the code and reproduce the checks. Describe your own role and any development assistance accurately. Keep the distinction between a controlled experiment and deployed security software clear.

## Interview questions

**Why DCT coefficients?** JPEG stores quantized frequency information. Direct extraction preserves those integers before conversion to rounded RGB pixels. We can measure small changes without resizing the evidence.

**Why split by photographer?** Variants of one picture share scene content. Pictures by the same owner can also share a camera and editing workflow. Separating owners reduces both sources of leakage.

**Why did you keep the linear model?** The paired neural network and linear detector were close. We set validation AUC as the decision criterion. The linear model won narrowly and can be exported as an efficient vector of weights.

**What is the research contribution?** We compared blind screening, within-photo ranking, transfer to a withheld method and sensitivity to benign edits. The feature families and embedding techniques build on published work. The contribution is the controlled evaluation.

**Would you deploy this in a security operations center?** No. The default setting misses too many modifications and ordinary processing changes alert rates. This prototype is useful for studying forensic evidence and thresholds. A stronger deployment claim would require independent validation on native images from new cameras and workflows.
