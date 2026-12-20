/* Local JPEG worker. Feature parity with traceframe/features.py is checked by tools/check_browser.py. */
"use strict";
const cosine = Array.from({ length: 8 }, (_, i) =>
  Float64Array.from({ length: 8 }, (_, j) =>
    j ? Math.cos(((2 * i + 1) * j * Math.PI) / 16) / 2 : 1 / Math.sqrt(8),
  ),
);
function decodeDCT(buffer) {
  if (!buffer.byteLength || buffer.byteLength > 16777216)
    throw Error("Choose a JPEG up to 16 MiB.");
  const a = new Uint8Array(buffer);
  if (a[0] !== 255 || a[1] !== 216)
    throw Error(
      "Expected a JPEG. PNG, HEIC and WebP have different encodings.",
    );
  JpegImage.resetMaxMemoryUsage(210 * 1024 * 1024);
  const decoder = new JpegImage();
  decoder.opts = { maxResolutionInMP: 12.6, tolerantDecoding: false };
  try {
    decoder.parse(a);
  } catch (e) {
    if (/maxMemory|maxResolution/.test(e.message))
      throw Error("Image exceeds the memory or 12.6 megapixel limit.");
    throw Error(
      "Cannot read this JPEG. Use a complete 8-bit grayscale or YCbCr image.",
    );
  }
  const c = decoder.channel,
    w = c.blocksPerLine,
    h = c.blocksPerColumn;
  if (
    w !== Math.ceil(decoder.width / 8) ||
    h !== Math.ceil(decoder.height / 8) ||
    !c.quantizationTable ||
    c.quantizationTable.some((n) => n <= 0)
  )
    throw Error("Unsupported JPEG component layout.");
  const y = new Int32Array(w * h * 64);
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) y.set(c.blocks[i][j], (i * w + j) * 64);
  return {
    y,
    w,
    h,
    qt: Array.from(c.quantizationTable),
    width: decoder.width,
    height: decoder.height,
    progressive: decoder.progressive,
    channels: decoder.componentsCount,
  };
}
function transform(input, output, inverse) {
  const temp = new Float64Array(64);
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      let v = 0;
      for (let k = 0; k < 8; k++)
        v += (inverse ? cosine[i][k] : cosine[k][i]) * input[8 * k + j];
      temp[8 * i + j] = v;
    }
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      let v = 0;
      for (let k = 0; k < 8; k++)
        v += temp[8 * i + k] * (inverse ? cosine[j][k] : cosine[k][j]);
      output[i * 8 + j] = v;
    }
}
function countModes(y) {
  const counts = new Float64Array(256);
  for (let k = 0; k < y.length; k++)
    counts[(k % 64) * 4 + Math.min(3, Math.abs(y[k]))]++;
  return Array.from(counts.subarray(4), (n) => Math.sqrt(n / (y.length / 64)));
}
function features({ w, h, qt, y }) {
  const H = h * 8,
    W = w * 8,
    pix = new Float64Array(W * H);
  const input = new Float64Array(64),
    out = new Float64Array(64);
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++) {
      for (let k = 0; k < 64; k++) input[k] = y[(r * w + c) * 64 + k] * qt[k];
      transform(input, out, true);
      for (let i = 0; i < 8; i++)
        pix.set(out.subarray(i * 8, i * 8 + 8), (r * 8 + i) * W + c * 8);
    }
  const shifted = new Int32Array((w - 1) * (h - 1) * 64);
  for (let r = 0; r < h - 1; r++)
    for (let c = 0; c < w - 1; c++) {
      for (let i = 0; i < 8; i++) {
        const off = (r * 8 + i + 4) * W + c * 8 + 4;
        input.set(pix.subarray(off, off + 8), 8 * i);
      }
      transform(input, out, false);
      for (let k = 0; k < 64; k++)
        shifted[(r * (w - 1) + c) * 64 + k] = Math.floor(
          Math.abs(out[k]) / qt[k] + 0.50000001,
        );
    }
  const f = countModes(y).concat(countModes(shifted));
  const scale = Math.min(3, Math.max(1, Math.sqrt(qt[0] / 2)));
  function phase(p, n) {
    return Math.min(p, (15 - p - n) % 8);
  }
  for (const [dy, dx, step] of [
    [0, 2, 2.5],
    [0, 3, 5],
    [1, 1, 2],
    [2, 2, 6],
    [3, 3, 20],
  ]) {
    const counts = new Uint32Array(64 * 6),
      total = new Uint32Array(64);
    const groups = Array.from({ length: 64 }, (_, k) => {
      const a = phase(k >> 3, dy),
        b = phase(k & 7, dx);
      return dy === dx ? Math.min(8 * a + b, 8 * b + a) : 8 * a + b;
    });
    for (let t = 0; t < (dy === dx ? 1 : 2); t++) {
      const height = t ? W : H,
        width = t ? H : W;
      const v = pix.slice();
      if (t)
        for (let i = 0; i < height; i++)
          for (let j = 0; j < width; j++) v[i * width + j] = pix[j * W + i];
      for (let n = 1; n <= dy; n++)
        for (let k = 0; k < (height - n) * width; k++)
          v[k] = v[k + width] - v[k];
      for (let n = 1; n <= dx; n++)
        for (let i = 0; i < height - dy; i++)
          for (let j = 0; j < width - n; j++) {
            const k = i * width + j;
            v[k] = v[k + 1] - v[k];
          }
      for (let i = 0; i < height - dy; i++)
        for (let j = 0; j < width - dx; j++) {
          const idx = groups[(i % 8) * 8 + (j % 8)];
          const bin = Math.min(
            5,
            Math.floor(
              Math.abs(v[i * width + j]) / (step * scale) + 0.50000001,
            ),
          );
          counts[6 * idx + bin]++;
          total[idx]++;
        }
    }
    total.forEach((n, i) => {
      if (n)
        for (let j = 0; j < 6; j++) f.push(Math.sqrt(counts[6 * i + j] / n));
    });
  }
  return Float32Array.from(f);
}
function infer(x, model) {
  if (model.version !== "tf-y-1" || x.length !== 960)
    throw Error("Incompatible extractor version.");
  let score = model.bias;
  for (let i = 0; i < model.features; i++) score += x[i] * model.linear[i];
  if (model.hidden)
    for (let j = 0; j < model.output.length; j++) {
      let z = model.offsets[j];
      for (let i = 0; i < model.features; i++) z += x[i] * model.hidden[i][j];
      score += Math.tanh(z) * model.output[j];
    }
  const rank = model.reference.reduce((n, v) => n + (v < score), 0);
  return {
    score,
    percentile: (100 * rank) / model.reference.length,
    decision: score > model.cutoff ? "Review suggested" : "Below threshold",
  };
}
function analyze(buffer, reference, model) {
  const a = decodeDCT(buffer),
    b = reference ? decodeDCT(reference) : null;
  const { w, h, width, height, progressive, channels, qt } = a;
  const sameQ = model.training_tables.some((t) =>
    t.every((v, i) => v === qt[i]),
  );
  const sameGrid = model.training_blocks.some((t) => t[0] === h && t[1] === w);
  const results = {
    w,
    h,
    width,
    height,
    progressive,
    channels,
    qt,
    sameQ,
    sameGrid,
    bytes: buffer.byteLength,
    model: model.kind,
    dataset: model.dataset,
    threshold: model.cutoff,
  };
  if (sameQ && sameGrid) Object.assign(results, infer(features(a), model));
  else results.decision = "Outside model scope";
  if (
    b &&
    (b.width !== width ||
      b.height !== height ||
      b.qt.some((v, i) => v !== qt[i]))
  )
    throw Error(
      "Reference needs identical dimensions and brightness quantization.",
    );
  if (b && sameQ && sameGrid) {
    const r = infer(features(b), model);
    results.referencePercentile = r.percentile;
    results.referenceScore = r.score;
  }
  const map = new Uint8Array(w * h),
    active = new Uint8Array(w * h);
  let changed = 0,
    ones = 0,
    dc = 0,
    nonzero = 0;
  for (let i = 0; i < a.y.length; i++) {
    const block = i >> 6;
    if (i % 64 && a.y[i]) {
      active[block]++;
      nonzero++;
    }
    if (b && a.y[i] !== b.y[i]) {
      map[block]++;
      changed++;
      if (!(i % 64)) dc++;
      if (Math.abs(a.y[i] - b.y[i]) === 1) ones++;
    }
  }
  if (b)
    results.comparison = {
      changed,
      unit: ones,
      dc,
      blocks: map.reduce((x, y) => x + (y > 0), 0),
    };
  results.nonzero = nonzero;
  return { results, map, active };
}
self.onmessage = (e) => {
  try {
    const { buffer, ref, model } = e.data;
    self.postMessage(analyze(buffer, ref, model));
  } catch (e) {
    self.postMessage({ error: e.message || "Analysis failed." });
  }
};
