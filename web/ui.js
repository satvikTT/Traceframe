"use strict";
const $ = (id) => document.getElementById(id),
  { model, report, samples, held, reading } = JSON.parse(
    $("payload").textContent,
  );
const best = report.experiments[report.chosen],
  num = (n) => n.toLocaleString("en-US"),
  pct = (n) => (100 * n).toFixed(1) + "%",
  fixed = (n) => n.toFixed(3);
const fmt = (k) =>
  ({
    Cover: "Original",
    JMiPOD: "J-MiPOD",
    JUNIWARD: "J-UNIWARD",
    UERD: "UERD",
  })[k] || k;
const variants = ["Cover", "JMiPOD", "JUNIWARD", "UERD"];
function metric(n, s) {
  return '<div class="metric"><b>' + n + "</b><span>" + s + "</span></div>";
}
function row(s, n) {
  return '<div class="statrow"><span>' + s + "</span><b>" + n + "</b></div>";
}
function table(head, rows) {
  const t = document.createElement("table");
  [head, ...rows].forEach((values, i) => {
    const tr = t.insertRow();
    values.forEach((v) => {
      const c = document.createElement(i ? "td" : "th");
      c.textContent = v;
      tr.append(c);
    });
  });
  return t;
}
function fixture(name) {
  return Uint8Array.from(atob(samples[name]), (c) => c.charCodeAt(0)).buffer;
}
function save(blob, name) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function saveJSON(r, n) {
  save(new Blob([JSON.stringify(r, null, 2)], { type: "application/json" }), n);
}
function notice(message = "", error = false) {
  $("message").textContent = message;
  $("message").hidden = !message;
  $("message").classList.toggle("error", error);
}
async function fingerprint(buf) {
  if (!self.crypto?.subtle) return null;
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
const workerUrl = URL.createObjectURL(
  new Blob([$("workerCode").textContent], { type: "text/javascript" }),
);
let worker;
function test(obj) {
  worker ??= new Worker(workerUrl);
  return new Promise((resolve, reject) => {
    const w = worker;
    const timeout = setTimeout(() => {
      w.terminate();
      worker = null;
      reject(Error("Analysis timed out. Try a smaller JPEG."));
    }, 20000);
    w.onmessage = (e) => {
      clearTimeout(timeout);
      if (e.data.error) reject(Error(e.data.error));
      else resolve(e.data);
    };
    w.onerror = () => {
      clearTimeout(timeout);
      w.terminate();
      worker = null;
      reject(Error("This browser could not run the local analyzer."));
    };
    w.postMessage({ buffer: obj.buf, ref: obj.ref, model });
  });
}
function cutoff(percent) {
  const x = model.reference;
  return x[x.length - 1 - Math.floor((x.length * percent) / 100)];
}
const colors = [
  [29, 39, 43],
  [22, 88, 81],
  [38, 200, 145],
  [245, 198, 99],
  [255, 107, 103],
];
function color(v) {
  const j = Math.min(3, Math.floor(v * 4)),
    k = v * 4 - j;
  return (
    "rgb(" +
    colors[j]
      .map((a, i) => Math.round(a + (colors[j + 1][i] - a) * k))
      .join(",") +
    ")"
  );
}
function paint() {
  if (!answer) return;
  const r = answer.results,
    values = showChanges ? answer.map : answer.active;
  const g = $("grid").getContext("2d"),
    scale = 640 / Math.max(r.w, r.h);
  const x0 = (640 - scale * r.w) / 2,
    y0 = (640 - scale * r.h) / 2;
  let max = 0;
  for (const v of values) max = Math.max(max, v);
  g.clearRect(0, 0, 640, 640);
  const palette = Array.from({ length: max + 1 }, (_, n) =>
    color(n / (max || 1)),
  );
  const gap = scale > 7 ? Math.min(4, scale * 0.1) : 0;
  for (let n = 0; n < values.length; n++) {
    const x = x0 + (n % r.w) * scale,
      y = y0 + Math.floor(n / r.w) * scale;
    g.fillStyle = palette[values[n]];
    g.fillRect(
      x + gap / 2,
      y + gap / 2,
      scale - gap + (gap ? 0 : 0.5),
      scale - gap + (gap ? 0 : 0.5),
    );
  }
  $("mapTitle").textContent = showChanges
    ? "Coefficient changes"
    : "AC density";
  $("high").textContent = max + " / block";
  $("pin").hidden = true;
  if (selected >= 0) {
    const x = selected % r.w,
      y = Math.floor(selected / r.w);
    g.strokeStyle = "white";
    g.lineWidth = 3;
    g.strokeRect(x0 + x * scale, y0 + y * scale, scale, scale);
    const dim = Math.max(r.width, r.height);
    Object.assign($("pin").style, {
      left: (100 * ((dim - r.width) / 2 + x * 8)) / dim + "%",
      top: (100 * ((dim - r.height) / 2 + y * 8)) / dim + "%",
      width: (100 * Math.min(8, r.width - x * 8)) / dim + "%",
      height: (100 * Math.min(8, r.height - y * 8)) / dim + "%",
    });
    $("pin").hidden = false;
    $("mapLead").textContent =
      "Row " +
      (y + 1) +
      " · Column " +
      (x + 1) +
      " / " +
      values[selected] +
      (showChanges ? " changed" : " nonzero AC");
    $("hint").textContent = "One square represents an 8 × 8 pixel block";
  } else {
    $("mapLead").textContent = showChanges
      ? num(r.comparison.changed) + " coefficient changes"
      : num(r.nonzero) + " nonzero AC values";
    $("hint").textContent = "Select a square to inspect an 8 × 8 block";
  }
}
function point(e) {
  if (!answer) return;
  const r = answer.results,
    rect = $("grid").getBoundingClientRect(),
    s = rect.width / Math.max(r.w, r.h);
  const x = Math.floor(
    (e.clientX - rect.left - (rect.width - r.w * s) / 2) / s,
  );
  const y = Math.floor(
    (e.clientY - rect.top - (rect.height - r.h * s) / 2) / s,
  );
  const n = x >= 0 && y >= 0 && x < r.w && y < r.h ? y * r.w + x : -1;
  if (n !== selected) {
    selected = n;
    paint();
  }
}
function bindMap() {
  $("grid").onpointerdown = point;
  $("grid").onpointermove = (e) => {
    if (e.pointerType === "mouse" && answer?.map.length < 25000) point(e);
  };
  $("grid").onpointerleave = (e) => {
    if (e.pointerType === "mouse") {
      selected = -1;
      paint();
    }
  };
  $("grid").onkeydown = (e) => {
    if (!answer) return;
    const w = answer.results.w,
      step = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -w, ArrowDown: w }[e.key];
    if (step) {
      e.preventDefault();
      selected = Math.max(
        0,
        Math.min(answer.map.length - 1, selected < 0 ? 0 : selected + step),
      );
      paint();
    }
  };

  paint();
}
function renderResults() {
  const totals = report.partitions;
  $("setDescription").textContent =
    report.dataset +
    " · " +
    num(report.groups) +
    " source photos · " +
    num(report.images) +
    " JPEGs";
  $("totals").innerHTML =
    metric(fixed(best.roc_auc), "Test ROC AUC") +
    metric(
      report.test_auc_ci95.map(fixed).join("–"),
      "95% bootstrap interval",
    ) +
    metric(num(totals.test.photos * 4), "Held-out files") +
    metric(
      num(totals.test.keys),
      "Held-out " +
        (report.group_by === "owner" ? "photographers" : "photo groups"),
    );
  $("models").append(
    table(
      ["Candidate", "Validation", "Test"],
      Object.entries(report.experiments).map(([k, m], i) => [
        ["DCT counts", "Full linear model", "Paired network"][i] +
          (k === report.chosen ? " ✓" : ""),
        fixed(m.validation_auc),
        fixed(m.roc_auc),
      ]),
    ),
  );
  $("transfer").innerHTML = Object.entries(report.unseen_method_auc)
    .map(([k, v]) => metric(fixed(v), "AUC without " + fmt(k) + " in training"))
    .join("");
  if (!$("transfer").children.length) $("transfer").parentElement.hidden = true;
  const wins = held.reduce(
    (sum, r) =>
      sum + r.slice(1).reduce((s, v) => s + (v > r[0]) + 0.5 * (v === r[0]), 0),
    0,
  );
  $("pairedResult").textContent =
    "Each JPEG was scored independently. In " +
    num(wins) +
    " of " +
    num(held.length * 3) +
    " matched comparisons (" +
    pct(wins / (held.length * 3)) +
    "), the modified version ranked above its own original. Keeping the same scene in both files removes variation between photographs. Single-file screening is a different task.";
  $("wins").innerHTML = variants
    .slice(1)
    .map((k) =>
      metric(pct(best.methods[k].paired_win), fmt(k) + " ranked higher"),
    )
    .join("");
  const path = (curve) =>
    curve
      .map(
        ([x, y], i) =>
          (i ? "L" : "M") +
          (49 + 420 * x).toFixed(2) +
          " " +
          (253 - 237 * y).toFixed(2),
      )
      .join(" ");
  let marks = "";
  for (let i = 0; i <= 4; i++) {
    const x = 49 + i * 105,
      y = 253 - i * 59.25,
      t = i * 25 + "%";
    marks +=
      '<path d="M49 ' +
      y +
      "H469 M" +
      x +
      ' 16V253" fill="none" stroke="#2b3035"/><text x="40" y="' +
      (y + 4) +
      '" text-anchor="end">' +
      t +
      '</text><text x="' +
      x +
      '" y="273" text-anchor="middle">' +
      t +
      "</text>";
  }
  $("roc").innerHTML =
    '<svg viewBox="0 0 500 305" role="img" aria-label="Test ROC curve" fill="#a5aab5" font-size="12">' +
    marks +
    '<path d="M49 253L469 16" stroke="#647d76" stroke-dasharray="4 5"/><path d="' +
    path(report.experiments["DCT counts"].roc) +
    '" stroke="#dc8b30" stroke-width="2.5" fill="none"/><path d="' +
    path(best.roc) +
    '" stroke="#5de8a0" stroke-width="3" fill="none"/><circle id="op" r="5" fill="#62e399" stroke="white" stroke-width="1.5"/><text x="260" y="298" text-anchor="middle">False alarm rate</text><text x="55" y="11">Detection rate</text></svg>';
  $("meaning").textContent =
    "The selected model ranked a randomly drawn modified file above a randomly drawn original " +
    pct(best.roc_auc) +
    " of the time, with ties counting half. An AUC of 0.50 is chance.";
  for (const v of [1, 5, 10, 20]) {
    const b = document.createElement("button");
    b.textContent = v + "%";
    b.onclick = () => budget(v);
    $("budgets").append(b);
  }
  budget(5);
  $("parts").append(
    table(
      [
        "Split",
        "Photos",
        "JPEGs",
        report.group_by === "owner" ? "Owners" : "Groups",
      ],
      Object.entries(totals).map(([k, n]) => [
        k,
        num(n.photos),
        num(n.photos * 4),
        num(n.keys),
      ]),
    ),
  );
  $("protocol").textContent =
    "The bundled study uses " +
    num(report.groups) +
    " MIRFLICKR photos. Each was center-cropped and resampled to 128 × 128, then compressed at JPEG quality 95. Each source supplied an original and three simulations at 0.4 bits per nonzero AC coefficient in the brightness channel. The same photographer never appears in more than one split. This is a separate experiment from ALASKA2.";
  if (!report.dataset.startsWith("MIRFLICKR"))
    $("protocol").textContent =
      report.dataset +
      " uses " +
      num(report.groups) +
      " matched photo groups. The grouping key is " +
      report.group_by +
      ". See the dataset documentation for image sources and modification rates.";
  for (const [text, href] of reading) {
    const a = document.createElement("a");
    a.textContent = text + " ↗";
    a.href = href;
    a.target = "_blank";
    a.rel = "noreferrer noopener";
    $("reading").append(a);
  }
  if (report.controls) {
    $("stress").hidden = false;
    $("benign").append(
      table(
        ["Processing", "Flagged", "Alert rate", "New alerts"],
        Object.values(report.controls).map((x, i) => [
          ["Original", "Resaved at Q95", "Cropped, resized, Q95"][i],
          num(x.flagged),
          pct(x.alert_rate),
          num(x.new_flags),
        ]),
      ),
    );
  }
  $("metrics").onclick = () => saveJSON(report, "traceframe-metrics.json");
}
function budget(v) {
  [...$("budgets").children].forEach((b) => {
    b.classList.toggle("on", b.textContent === v + "%");
    b.setAttribute("aria-pressed", b.textContent === v + "%");
  });
  const cut = cutoff(v);
  const found = variants.map((_, i) =>
    held.reduce((n, a) => n + (a[i] > cut), 0),
  );
  const fp = found[0],
    tp = found[1] + found[2] + found[3],
    n = held.length;
  const fpr = fp / n,
    tpr = tp / (3 * n);
  $("op").setAttribute("cx", 49 + 420 * fpr);
  $("op").setAttribute("cy", 253 - 237 * tpr);
  $("effects").innerHTML =
    row("Modified files detected", num(tp) + " / " + num(3 * n)) +
    row("Modified files missed", num(3 * n - tp)) +
    row("Originals flagged", num(fp) + " / " + num(n)) +
    row("Test false alarm rate", pct(fpr)) +
    row("Test detection rate", pct(tpr));
  $("baseRate").textContent =
    "If 1% of 10,000 files contained hidden data and these rates held, about " +
    num(Math.round(100 * tpr)) +
    " alerts would be true and " +
    num(Math.round(9900 * fpr)) +
    " would be false. This is an illustration. Case thresholds are managed separately.";
  $("methods").replaceChildren(
    table(
      ["Method", "AUC", "Recall", "Missed"],
      variants
        .slice(1)
        .map((k, j) => [
          fmt(k),
          fixed(best.methods[k].roc_auc),
          pct(found[j + 1] / n),
          num(n - found[j + 1]),
        ]),
    ),
  );
}

/* Case workspace. No files or user data are sent to a server. */
const paths = {
  home: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  folder: "M3 5a1 1 0 0 1 1-1h5l3 3h8a1 1 0 0 1 1 1v11H3Z M3 10h18",
  photo: "M3 4h18v16H3z M3 17l5-5 4 4 4-5 5 5 M8 8h.6v.6H8z",
  flag: "M4 21V4c5-4 10 4 16 0v10c-6 4-11-4-16 0",
  inspect:
    "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M16 11.5a4.5 4.5 0 1 0-9 0 4.5 4.5 0 0 0 9 0ZM15 15l2.5 2.5",
  activity: "M2 12h5l3-9 4 18 3-9h5",
  report: "M5 3h10l4 4v14H5zM14 3v5h5 M9 12h6m-6 4h5",
  results: "M3 3v18h18M8 16v-4m5 4V6m5 10V9",
  paper: "M12 6Q8 3 2 5.2v14Q8 17 12 20q4-3 10-.8v-14Q16 3 12 6v14",
  settings:
    "M9 5l1-3h4l1 3 2 1 3-.5 2 3.5-2.5 2v2L22 15l-2 3.5-3-.5-2 1-1 3h-4l-1-3-2-1-3 .5L2 15l2.5-2v-2L2 9l2-3.5L7 6zM15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 3l-1 1v.8M12 17h.01",
  panel: "M3 4h18v16H3zM9 4v16",
  right: "M9 6l6 6-6 6",
  left: "M15 6l-6 6 6 6",
  down: "M6 9l6 6 6-6",
  up: "M6 15l6-6 6 6",
  switch: "M8 9l4-4 4 4M8 15l4 4 4-4",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  expand: "M6 18 18 6M6 6h12v12",
  search: "M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0M16 16l5 5",
  bell: "M4 17c4-3 0-12 8-13 8 1 4 10 8 13H4ZM10 20q2 2 4 0M12 2v2",
  shield:
    "M12 2 3.8 5.5v6q0 7 8.2 10.5 8.2-3.5 8.2-10.5v-6zM8.5 12l2.5 2.5 4.5-5",
  hash: "M10 3 6 21m12-18-4 18M4 9h17M3 15h17",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  plus: "M5 12h14M12 5v14",
  upload: "M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5",
  layers: "M2 7 12 2l10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  alert: "M12 3 1.8 21h20.4zM12 10v4m0 3v.2",
  x: "M6 6l12 12m0-12L6 18",
  check: "M4 12l5 5L20 6",
  copy: "M8 8h13v13H8zM4 16H3V3h13v1",
  swap: "M3 7h17l-4-4M21 17H4l4 4",
  lock: "M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
  filter: "M3 6h6m4 0h8M3 18h12m4 0h2M3 12h2m4 0h12M9 4v4m6 8v4m-10-10v4",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2",
  print: "M6 8V3h12v5M6 18H3V8h18v10h-3M6 14h12v7H6zM17 11h1",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5M12 8v.1",
};
const ic = (key, size = 18) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
const logo = `<svg width="33" height="35" viewBox="0 0 36 36" fill="none" aria-hidden="true"><path fill="#60eda9" d="M18 1 34 10.2 28 13.7 18 8 8 13.8 2 10.3Z"/><path fill="#43d998" d="M2 14 16 22v13L2 27zm18 8 14-8v13l-14 8z"/><path fill="#a7ffcd" d="m11 15.6 7-4.1 7 4.1-7 4z"/></svg>`;
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (k) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        k
      ],
  );
const btn = (action, t, i, cls = "btn") =>
  `<button class="${cls}" data-do="${action}">${i ? ic(i, 16) : ""}${t}</button>`;
const icon = (action, key, label, cl = "") =>
  `<button title="${label}" aria-label="${label}" data-do="${action}" class="icon ${cl}">${ic(key)}</button>`;
const now = () => new Date().toISOString(),
  shortdate = (s) => s.slice(0, 19).replace("T", " ") + " UTC",
  kb = (n) =>
    n >= 1048576
      ? (n / 1048576).toFixed(2) + " MiB"
      : (n / 1024).toFixed(1) + " KiB",
  eid = (f) => "EV-" + String(f.id).padStart(3, "0"),
  safeFile = (s) => s.replace(/[^A-Za-z0-9._-]/g, "_"),
  sum = (a, f) => a.reduce((n, k) => n + f(k), 0);
function makeCase(id, title, demo = false) {
  return {
    id,
    title,
    demo,
    items: [],
    limit: demo ? 10 : 5,
    events: [],
    started: now(),
    active: 0,
  };
}
let analyst = "Satvik Bhagat",
  cas = makeCase("TF-0241", "JPEG steganalysis", true),
  cases = [cas],
  page = "home",
  pageNo = 0,
  query = "",
  filter = "all",
  sort = "id",
  chart = "signal",
  answer,
  selected = -1,
  showChanges = true,
  busy = false,
  timer;
const files = () => cas.items,
  active = () => files()[cas.active],
  todo = () => files().filter((f) => !f.done && (flag(f) || !scored(f))),
  scored = (f) => f.results.score !== undefined,
  flag = (f) => scored(f) && f.results.score > cutoff(cas.limit);
function status(f) {
  return f.done
    ? ["blue", "Reviewed"]
    : !scored(f)
      ? ["gold", "Unscored"]
      : flag(f)
        ? ["red", "Flagged"]
        : ["green", "Below cutoff"];
}
const pill = (c, t) => `<span class="pill ${c}"><i></i>${t}</span>`,
  tag = (f) => pill(...status(f)),
  dot = (c) => `<i class="dot" style="background:${c}"></i>`;
function record(action, detail = "") {
  cas.events.unshift({ time: now(), analyst, action, detail });
}
function toast(msg) {
  clearTimeout(timer);
  $("toast").textContent = msg;
  $("toast").hidden = false;
  timer = setTimeout(() => ($("toast").hidden = true), 3400);
}
function spin(msg) {
  if (!msg && worker) {
    worker.terminate();
    worker = null;
  }
  busy = !!msg;
  $("progress").hidden = !busy;
  $("progress").textContent = msg || "";
  $("body").inert = $("side").inert = busy;
}
async function read(obj) {
  const [a, h, ref] = await Promise.all([
    test(obj),
    fingerprint(obj.buf),
    obj.ref ? fingerprint(obj.ref) : null,
  ]);
  Object.assign(a.results, {
    sha256: h,
    reference_sha256: ref,
    filename: obj.name,
    reference: obj.refName || null,
  });
  return {
    ...obj,
    ...a,
    url: URL.createObjectURL(new Blob([obj.buf], { type: "image/jpeg" })),
    added: obj.added || now(),
    note: obj.note || "",
    done: !!obj.done,
  };
}
function push(f) {
  f.id = files().length + 1;
  files().push(f);
}
async function init() {
  renderResults();
  spin("Opening demonstration case…");
  try {
    record("Demo case opened", "16 public-domain sample files");
    const scenes = ["astronaut", "rocket", "coffee", "chelsea"],
      idx = [2, 2, 1, 3, 3, 0, 0, 2, 1, 3, 3, 0, 0, 1, 2, 1];
    for (const [i, v] of idx.entries()) {
      const scene = scenes[i % 4],
        variant = variants[v],
        name = scene + "-" + variant + ".jpg",
        refName = scene + "-Cover.jpg";
      push(
        await read({
          scene,
          variant,
          name,
          buf: fixture(name),
          refName,
          ref: fixture(refName),
        }),
      );
    }
    record(
      "JPEG analysis completed",
      files().length +
        " files · " +
        todo().length +
        " queued at a 10% false alarm budget",
    );
  } catch (e) {
    notice(e.message, true);
  } finally {
    spin();
    render();
  }
}
const nav = {
  home: ["Overview", "home"],
  evidence: ["Evidence", "folder"],
  queue: ["Review queue", "flag"],
  inspect: ["JPEG inspector", "inspect"],
  activity: ["Activity log", "activity"],
  reports: ["Reports", "report"],
  results: ["Model validation", "results"],
  research: ["Research notes", "paper"],
};
function link(k) {
  const [t, mark] = nav[k];
  return `<button class="nav ${page === k ? "on" : ""}" data-nav="${k}" ${page === k ? 'aria-current="page"' : ""}>${ic(mark, 17)}<span>${t}</span>${k === "queue" && todo().length ? "<em>" + todo().length + "</em>" : k === "evidence" ? "<small>" + files().length + "</small>" : ""}</button>`;
}
function shell() {
  $("side").innerHTML = `<div class="brand">${logo}Traceframe</div>
 <button class="casepick" data-do="cases"><span class="tile">${ic("folder")}</span><span><small>Active case</small><b>${esc(cas.id)}</b></span>${ic("switch", 16)}</button>
 <nav aria-label="Workspace"><h4>Workspace</h4>${Object.keys(nav).slice(0, 6).map(link).join("")}<h4>Research</h4>${link("results")}${link("research")}</nav>
 <div class="foot"><button class="nav" data-do="settings">${ic("settings", 17)}Settings</button><button class="nav" data-do="help">${ic("help", 17)}Help & shortcuts</button>
 <div class="secure">${ic("shield", 21)}<div>Local processing<small>Session only</small></div></div></div>`;
  $("header").innerHTML =
    `${icon("side", "panel", "Toggle navigation")}<i class="sep"></i><button data-do="cases" class="crumb">Cases</button>${ic("right", 14)}<strong class="truncate">${esc(cas.title)}</strong>${cas.demo ? '<span class="demo">Demo</span>' : ""}
 <div class="push"></div><button class="search" data-do="find">${ic("search", 16)}<span>Search evidence</span><kbd>Ctrl K</kbd></button>${icon("alerts", "bell", "Review notifications", todo().length ? "unread" : "")}<i class="sep"></i>
 <button class="profile" data-do="settings"><span class="avatar">${esc(
   analyst
     .split(/\s+/)
     .slice(0, 2)
     .map((s) => s[0])
     .join("")
     .toUpperCase(),
 )}</span><span><b class="truncate">${esc(analyst)}</b><small>Forensic analyst</small></span>${ic("down", 14)}</button>`;
}
const add = () => btn("add", "Add evidence", "plus", "btn primary"),
  exp = () => btn("export", "Export report", "download");
function heading(t, actions, sub = "") {
  return `<div class="intro"><div><h1>${t}</h1>${sub ? "<p>" + sub + "</p>" : ""}</div><div class="actions">${actions}</div></div>`;
}
function go(k, reset = true) {
  if (!nav[k]) return;
  if (reset) {
    pageNo = 0;
    filter = "all";
    query = "";
    sort = "id";
  }
  page = k;
  document.body.classList.remove("drawer");
  notice();
  render();
  window.scrollTo(0, 0);
}
function render() {
  shell();
  for (const k of ["research", "results"]) $(k).hidden = page !== k;
  $("app").hidden = !$("research").hidden || !$("results").hidden;
  if ($("app").hidden) return;
  $("app").innerHTML = {
    home: home,
    evidence: register,
    queue: register,
    inspect: inspect,
    reports: reports,
    activity: activity,
  }[page]();
  if (page === "inspect" && active()) bindMap();
  if (page === "home" && active()) paintMini();
}
function empty() {
  return `<article class="panel empty">${ic("folder", 38)}<h2>No evidence in this case</h2><p>Drop your JPEG files here to read their original bytes and compute SHA-256 hashes. Up to 16 MiB and 12.6 megapixels per file.</p>${add()}</article>`;
}

function spark(values, c, index, desc) {
  if (!values.length) return "";
  const max = Math.max(...values, 1),
    min = index === 0 || index === 3 ? 0 : Math.min(...values) * 0.75,
    ink = "var(--" + c + ")",
    id = "sp" + index,
    pts = values.map((v, i) => [
      1 + (88 * i) / (values.length - 1 || 1),
      29 - (26 * (v - min)) / (max - min),
    ]);
  return `<svg class="spark" viewBox="0 0 90 32"><title>${desc}</title><defs><linearGradient id="${id}" x2="0%" y2="100%"><stop stop-color="${ink}" stop-opacity=".52"/><stop offset="1" stop-color="${ink}" stop-opacity=".01"/></linearGradient></defs>
 ${
   index === 0 || index === 3
     ? pts
         .map(
           ([x, y]) =>
             `<rect x="${x * 0.96}" y="${y}" width="${Math.min(6, 58 / values.length)}" height="${31 - y}" rx="1.3" opacity=".75" fill="${ink}"/>`,
         )
         .join("")
     : `<polygon fill="url(#${id})" points="1,31 ${pts.join(" ")} 89,31"/><polyline stroke-linejoin="round" stroke-linecap="round" points="${pts.join(" ")}" fill="none" stroke="${ink}" stroke-width="1.6"/>`
 }</svg>`;
}
function cards() {
  const fs = files(),
    alerts = fs.filter(flag),
    matches = fs.filter((f) => f.results.comparison),
    diffs = matches.filter((f) => f.results.comparison.changed),
    hashes = fs.filter((f) => f.results.sha256),
    ss = fs.slice(-16);
  const a = [
    [
      "Total evidence",
      fs.length,
      kb(sum(fs, (f) => f.results.bytes)) + " in JPEGs",
      "layers",
      "blue",
      (f) => f.results.bytes,
      "File size",
    ],
    [
      "Flagged files",
      alerts.length,
      fs.some((f) => !scored(f))
        ? fs.filter((f) => !scored(f)).length + " unscored · review"
        : pct(alerts.length / fs.length) + " of all files",
      "flag",
      "red",
      (f) => f.results.percentile || 0,
      "Signal percentile",
    ],
    [
      "Changed blocks",
      matches.length ? sum(diffs, (f) => f.results.comparison.blocks) : "—",
      matches.length
        ? diffs.length + " of " + matches.length + " pairs differ"
        : "Add an original",
      "inspect",
      "gold",
      (f) => f.results.comparison?.blocks || 0,
      "Changed blocks",
    ],
    [
      "Files hashed",
      hashes.length,
      "SHA-256 coverage · " +
        Math.round((100 * hashes.length) / fs.length) +
        "%",
      "shield",
      "green",
      (_, i) => i + 1,
      "Cumulative files hashed",
    ],
  ];
  return (
    '<div class="stats">' +
    a
      .map(
        ([t, n, note, i, c, metric, desc], k) =>
          `<article class="panel kpi ${c}"><div class="line"><span class="tile">${ic(i, 16)}</span>${t}</div><div class="number">${num(n)}${k === 3 && hashes.length !== fs.length ? "" : spark((k === 3 ? hashes.slice(-16) : k === 2 ? matches.slice(-16) : k === 1 ? fs.filter(scored).slice(-16) : ss).map(metric), c, k, desc + " · last 16 files")}</div><small>${note}</small></article>`,
      )
      .join("") +
    "</div>"
  );
}
const xy = (deg, r) =>
  [
    130 - r * Math.cos((Math.PI * deg) / 180),
    130 - r * Math.sin((Math.PI * deg) / 180),
  ]
    .map((n) => n.toFixed(2))
    .join(" ");
function meter(f) {
  const p = f.results.percentile,
    a = (p || 0) * 1.8;
  const path = (rad, deg) =>
    `M${xy(0, rad)} A${rad} ${rad} 0 0 1 ${xy(deg, rad)}`;
  return `<div class="dial"><svg viewBox="0 0 260 167" role="img" aria-label="Signal percentile ${p?.toFixed(1) ?? "unavailable"}">
 <defs><linearGradient id="g1" x1="0" x2="100%" y1="0%" y2="0%"><stop stop-color="#164539"/><stop offset=".35" stop-color="#24bc7b"/><stop offset=".8" stop-color="#71f9a8"/><stop offset="1" stop-color="#c3ffcc"/></linearGradient><linearGradient id="g2" x2="0" y2="100%"><stop stop-color="#3cf398" stop-opacity=".29"/><stop offset="1" stop-color="#3cf398" stop-opacity=".01"/></linearGradient>
 <filter id="blur" x="-60%" y="-90%" width="240%" height="290%"><feGaussianBlur stdDeviation="7"/></filter></defs>
 <path d="${path(101, 180)}" fill="none" stroke="#2b2e33" stroke-width="20"/>
 ${
   p === undefined
     ? ""
     : `<path d="${path(101, a)}" fill="none" stroke="#45f58c" opacity=".48" filter="url(#blur)" stroke-width="19"/>
 <path d="${path(90, a)} L130 130Z" fill="url(#g2)" />
 <path d="${path(101, a)}" stroke="url(#g1)" fill="none" stroke-width="19"/>
 <path d="${path(110, a)}" stroke="url(#g1)" fill="none" stroke-width="2"/>`
 }
 ${Array.from({ length: 41 }, (_, i) => `<path d="M${xy(i * 4.5, 117)}L${xy(i * 4.5, i % 5 ? 120 : 124)}" stroke="${i % 5 ? "#50545b" : "#959da1"}"/>`).join("")}
 ${
   scored(f)
     ? `<path d="M${xy(a, 113)} L${xy(a - 90, 4.5)} L${xy(a + 90, 4.5)}Z" fill="#e3fff1"/><circle cx="130" cy="130" r="11" fill="#6ceaa6"/><circle cx="130" cy="130" r="4.2" fill="#162e23"/>
 <circle cx="${xy(a, 105).split(" ")[0]}" cy="${xy(a, 105).split(" ")[1]}" r="3.5" fill="#effff5"/>`
     : ""
 }
 <g fill="#969b9f" font-size="11" text-anchor="middle"><text x="26" y="148">0</text><text x="234" y="148">100</text></g></svg>
 <div class="readout">${scored(f) ? p.toFixed(1) + "<sup>th</sup>" : "—"}</div></div>`;
}
function band(f) {
  return `<div class="line caption"><span class="eid">${eid(f)}</span>${tag(f)}</div>`;
}
function chartBody() {
  const full = files(),
    start = Math.max(0, Math.min(full.length - 16, cas.active - 7)),
    fs = full.slice(start, start + 16),
    modelRank = chart === "signal",
    vals = fs.map((f) =>
      modelRank
        ? f.results.percentile
        : chart === "size"
          ? f.results.bytes / 1024
          : (100 * f.results.nonzero) / (f.results.w * f.results.h * 63),
    ),
    max = chart === "size" ? Math.ceil(Math.max(...vals) / 4) * 4 : 100;
  const show = (v) =>
    v === undefined
      ? "No score"
      : v.toFixed(1) + (chart === "size" ? " KiB" : "%");
  return `<div class="plot" style="--n:${Math.max(fs.length, 5)}">${[0, 1, 2, 3, 4].map((i) => `<div class="gridline" style="bottom:${i * 25}%"><span>${(i * max) / 4}</span></div>`).join("")}
 ${modelRank ? `<div class="thresh" title="Review cutoff · ${100 - cas.limit}th percentile" style="bottom:${100 - cas.limit}%"></div>` : ""}
 ${fs.map((f, i) => `<button class="stick ${f === active() ? "focus" : ""} ${modelRank && !scored(f) ? "unscored" : modelRank && flag(f) ? "hot" : ""}" aria-label="${eid(f)} ${show(vals[i])}" data-focus="${f.id}"><span style="height:${(100 * (vals[i] || 0)) / max}%"></span><small>${String(f.id).padStart(2, "0")}</small><b>${eid(f)} · ${show(vals[i])}</b></button>`).join("")}</div>
 <div class="chartkey">${modelRank ? `<span>${dot("var(--green)")}Below cutoff</span><span>${dot("var(--red)")}Flagged</span>${fs.some((f) => !scored(f)) ? '<span><i class="dot" style="background:#888e97"></i>Unscored</span>' : ""}<button data-do="settings"><i></i>${100 - cas.limit}th cutoff</button>` : `${chart === "size" ? "Size in KiB" : "Nonzero AC values (%)"} by file ID`}</div>`;
}
function donut(f) {
  const comp = f.results.comparison,
    items = comp ? f.map : f.active,
    counts = [0, 0, 0, 0];
  for (const n of items)
    counts[
      n === 0 ? 0 : n <= (comp ? 2 : 8) ? 1 : n <= (comp ? 5 : 32) ? 2 : 3
    ]++;
  const labels = comp
      ? ["Unchanged", "1–2 changes", "3–5 changes", "6+ changes"]
      : ["Zero AC", "1–8 AC", "9–32 AC", "33+ AC"],
    inks = ["#638eff", "#56e0a1", "#f7c561", "#ff7479"];
  let pos = 0;
  return `<div class="donut"><svg viewBox="0 0 140 140" role="img" aria-label="Distribution of brightness coefficients per block">
 <g fill="none" stroke-width="13" transform="rotate(-90 70 70)">${counts
   .map((n, i) => {
     let start = pos,
       sz = (100 * n) / items.length;
     pos += sz;
     return n
       ? `<circle cx="70" cy="70" r="60" pathLength="100" stroke="${inks[i]}" stroke-dasharray="${sz === 100 ? 100 : Math.max(sz - 0.86, sz * 0.7)} 101" stroke-dashoffset="-${start}"><title>${labels[i]} · ${pct(n / items.length)}</title></circle>`
       : "";
   })
   .join("")}</g>
 ${Array.from({ length: 60 }, (_, i) => `<path d="M70 19v3" stroke="#494c51" transform="rotate(${6 * i} 70 70)"/>`).join("")}</svg><div><b>${num(items.length)}</b>Blocks</div></div>
 <div class="legend">${counts.map((n, i) => `<div>${dot(inks[i])}${labels[i]}<b>${num(n)}</b></div>`).join("")}</div>`;
}
function plotCards() {
  const f = active();
  return `<div class="charts"><article class="panel gauge"><div class="stripe"><h2>Signal percentile</h2>${icon("rank", "info", "About signal percentiles")}</div>${meter(f)}${band(f)}</article>
 <article class="panel middle"><div class="stripe"><h2>Evidence signals</h2><select id="chart" aria-label="Chart metric">${options(
   [
     ["signal", "Percentile"],
     ["size", "File size"],
     ["ac", "AC density"],
   ],
   chart,
 )}</select></div>${chartBody()}</article>
 <article class="panel rings"><div class="stripe"><h2>${f.results.comparison ? "Coefficient changes" : "AC density"}</h2><span class="eid">${eid(f)}</span></div>${donut(f)}</article></div>`;
}
function mini() {
  const f = active(),
    c = f.results.comparison;
  return `<article class="panel mini"><div class="stripe"><h2>Block analysis</h2>${icon("inspect", "expand", "Open JPEG inspector")}</div><div class="mininame"><span class="eid">${eid(f)}</span><b class="truncate">${esc(f.name)}</b></div>
 <button class="preview" data-nav="inspect" title="Inspect image and block map"><span><img src="${f.url}" alt="Selected JPEG">JPEG</span><span><canvas id="mini" width="320" height="320"></canvas>${c ? "Changes" : "AC density"}</span></button>
 ${row(c ? "Changed coefficients" : "Nonzero AC values", num(c ? c.changed : f.results.nonzero))}${row(c ? "Affected blocks" : "JPEG blocks", c ? num(c.blocks) + " / " + num(f.map.length) : num(f.map.length))}
 </article>`;
}
function paintMini() {
  const f = active(),
    w = f.results.w,
    h = f.results.h,
    ctx = $("mini").getContext("2d"),
    s = 320 / Math.max(w, h),
    arr = f.results.comparison ? f.map : f.active;
  let max = 1;
  for (const n of arr) max = Math.max(n, max);
  const gap = s >= 6 ? 1.25 : 0,
    palette = Array.from({ length: max + 1 }, (_, n) => color(n / max));
  arr.forEach((v, i) => {
    ctx.fillStyle = palette[v];
    ctx.fillRect(
      (320 - w * s) / 2 + (i % w) * s,
      (320 - h * s) / 2 + Math.floor(i / w) * s,
      Math.max(1, s - gap),
      Math.max(1, s - gap),
    );
  });
}
function options(arr, v) {
  return arr
    .map(
      ([k, t]) =>
        `<option value="${k}" ${String(k) === String(v) ? "selected" : ""}>${esc(t)}</option>`,
    )
    .join("");
}
function filtered() {
  let fs = page === "queue" ? todo() : files();
  return fs
    .filter(
      (f) =>
        [f.name, eid(f), f.results.sha256 || "", f.note]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (filter === "all" ||
          (filter === "flag"
            ? flag(f)
            : filter === "done"
              ? f.done
              : filter === "na"
                ? !scored(f)
                : !flag(f) && scored(f))),
    )
    .sort((a, b) =>
      sort === "size"
        ? b.results.bytes - a.results.bytes
        : sort === "rank"
          ? (b.results.percentile ?? -1) - (a.results.percentile ?? -1)
          : sort === "name"
            ? a.name.localeCompare(b.name)
            : a.id - b.id,
    );
}
function regTable(compact) {
  const all = compact ? files() : filtered(),
    limit = compact ? 5 : 10;
  pageNo = Math.max(0, Math.min(pageNo, Math.ceil(all.length / limit) - 1));
  const start = pageNo * limit;
  if (!all.length)
    return `<div class="empty">${ic("search", 28)}<h2>${page === "queue" && !todo().length ? "Review queue is empty" : "No matching files"}</h2><p>${page === "queue" && !todo().length ? "No pending flags or unscored files in this case." : "Try another file name, filter or SHA-256 hash."}</p></div>`;
  return `<div class="scroll"><table class="reg"><thead><tr><th>ID</th><th>File name</th><th class="size">Size</th>${compact ? "" : "<th>SHA-256</th>"}<th>Percentile</th><th>Status</th><th></th></tr></thead><tbody>${all
    .slice(start, start + limit)
    .map((f) => {
      const r = f.results,
        p = r.percentile,
        cl = flag(f) ? "red" : "green";
      return `<tr class="${active() === f ? "sel" : ""}" ${compact ? "data-focus" : "data-view"}="${f.id}"><td class="mono">${eid(f)}</td><td><button class="name" title="${esc(f.name)}"><img src="${f.url}" alt=""><span class="truncate">${esc(f.name)}</span></button></td><td class="size">${kb(r.bytes)}</td>${compact ? "" : `<td><button class="mono" data-copy="${f.id}" title="Copy SHA-256">${r.sha256 ? r.sha256.slice(0, 10) + "…" : "Unavailable"}</button></td>`}<td><div class="level ${cl}">${scored(f) ? `<i><b style="width:${p}%"></b></i>${p.toFixed(1)}` : "—"}</div></td><td>${tag(f)}</td><td><button class="icon" aria-label="Inspect ${eid(f)}" data-view="${f.id}">${ic("right", 15)}</button></td></tr>`;
    })
    .join("")}</tbody></table></div>
 <div class="pages"><small>Showing ${start + 1}–${Math.min(start + limit, all.length)} of ${all.length} files</small><button class="icon" data-do="prev" aria-label="Previous page" ${!start ? "disabled" : ""}>${ic("left", 15)}</button><button class="icon" data-do="next" aria-label="Next page" ${start + limit >= all.length ? "disabled" : ""}>${ic("right", 15)}</button></div>`;
}
function home() {
  return (
    heading("Case overview", exp() + add()) +
    (files().length
      ? cards() +
        plotCards() +
        `<div class="lower"><article class="panel register"><div class="stripe"><h2>Evidence register</h2><button class="link" data-nav="evidence">View all ${ic("arrow", 15)}</button></div>${regTable(true)}</article>${mini()}</div>`
      : empty())
  );
}
function register() {
  const queue = page === "queue";
  return (
    heading(
      queue ? "Review queue" : "Evidence register",
      exp() + add(),
      queue
        ? "Flagged and unscored files awaiting analyst review."
        : "Select a file to open its JPEG inspector.",
    ) +
    `<article class="panel register"><div class="controls"><label class="search">${ic("search", 16)}<input id="q" placeholder="Search file, ID, note or hash" value="${esc(query)}"></label><select aria-label="Filter status" id="filter">${options([["all", "All statuses"], ["flag", "Flagged"], ["below", "Below cutoff"], ["na", "Unscored"], ...(queue ? [] : [["done", "Reviewed"]])], filter)}</select><select aria-label="Sort files" id="sort">${options(
      [
        ["id", "Evidence ID"],
        ["rank", "Highest percentile"],
        ["size", "Largest first"],
        ["name", "File name"],
      ],
      sort,
    )}</select></div><div id="rows">${regTable(false)}</div></article>`
  );
}

function thresholdSelect() {
  return `<select id="limit" aria-label="False alarm budget">${options(
    [1, 5, 10, 20].map((v) => [v, v + "% · " + (100 - v) + "th cutoff"]),
    cas.limit,
  )}</select>`;
}
function inspect() {
  if (!active()) return heading("JPEG inspector", "") + empty();
  const f = active(),
    r = f.results,
    c = r.comparison;
  selected = -1;
  answer = f;
  showChanges = !!c;
  return (
    heading(
      "JPEG inspector",
      btn("single", "Export JSON", "download") +
        btn(
          "done",
          f.done ? "Reopen review" : "Mark reviewed",
          "check",
          "btn primary",
        ),
    ) +
    `<div class="tools"><select aria-label="Select evidence" id="pick">${options(
      files().map((k) => [k.id, eid(k) + " · " + k.name]),
      f.id,
    )}</select>
 ${cas.demo ? `<div class="seg">${variants.map((v) => `<button data-view="${files().find((k) => k.scene === f.scene && k.variant === v)?.id || f.id}" data-variant="${v}" class="${v === f.variant ? "on" : ""}">${fmt(v)}</button>`).join("")}</div>` : btn("reference", c ? "Replace original" : "Compare original", "swap")}</div>
 <div class="inspectgrid">
 <article class="panel viewer"><div class="stripe"><h2 class="truncate" id="filename">${esc(f.name)}</h2>${tag(f)}</div>
 <div class="pair"><div><div class="smallhead">JPEG preview<span>${r.width} × ${r.height}</span></div><div class="square"><img src="${f.url}" alt="Selected JPEG"><i id="pin" hidden></i></div></div>
 <div><div class="smallhead"><span id="mapTitle"></span>${c ? icon("flip", "swap", "Switch block map") : ""}</div>
 <div class="square"><canvas width="640" height="640" id="grid" tabindex="0" aria-label="Inspect blocks using pointer or arrow keys"></canvas></div></div></div>
 <div class="readblock"><b id="mapLead"></b><small id="hint"></small><div class="scale">0<i></i><span id="high"></span></div></div></article>
 <article class="panel decision"><div class="stripe"><h2>Signal percentile</h2>${icon("rank", "info", "About signal percentiles")}</div>
 ${meter(f)}
 <div class="center" id="verdict">${pill(scored(f) ? (flag(f) ? "red" : "green") : "gold", scored(f) ? (flag(f) ? "Review suggested" : "Below threshold") : "Outside model scope")}</div>
 <div class="stripe limit">False alarm budget ${thresholdSelect()}</div>
 <p>${scored(f) ? `Scored above ${r.percentile.toFixed(1)}% of validation originals. The percentile ranks this JPEG against that set. Ordinary edits can raise it, and a low rank can miss hidden data.` : `No score for this ${[!r.sameQ ? "quantization table" : "", !r.sameGrid ? "block grid" : ""].filter(Boolean).join(" and ")}. Block inspection still works. Preserve the original bytes.`}</p>
 ${cas.demo ? `<p class="note">Known sample · ${fmt(f.variant)}${f.variant === "Cover" ? "" : " simulation"}</p>` : ""}</article></div>
 <div class="two">
 <article class="panel box"><h2>Reference comparison</h2>${c ? `<p>Reference file · ${esc(f.refName)}</p>${row("Changed coefficients", num(c.changed)) + row("Blocks with changes", num(c.blocks) + " / " + num(f.map.length)) + row("Changes of exactly ±1", num(c.unit)) + (r.referenceScore === undefined ? "" : row("Original percentile", r.referencePercentile.toFixed(1)))}<p>These brightness differences show where the two files differ. An ordinary edit can also change these coefficients.</p><small>Reference SHA-256</small><div class="digest">${r.reference_sha256 || "Unavailable"}</div>` : `<p>Add a trusted original of the same scene with matching dimensions and quantization. The density map alone measures ordinary image detail.</p>${btn("reference", "Add original", "plus")}`}</article>
 <article class="panel box"><div class="stripe"><h2>File properties</h2>${btn("savejpg", "Save JPEG", "download", "link")}</div>${row("Encoding", (r.progressive ? "Progressive" : "Baseline") + " JPEG") + row("Size", kb(r.bytes)) + row("Nonzero AC values", num(r.nonzero)) + row("Brightness grid", r.w + " × " + r.h)}<div class="stripe"><small>SHA-256</small><button class="icon" aria-label="Copy SHA-256" data-copy="${f.id}">${ic("copy", 15)}</button></div><div class="digest">${r.sha256 || "Unavailable"}</div></article></div>
 <article class="panel box"><div class="stripe"><h2>Examiner notes</h2>${btn("note", "Edit note", "report", "link")}</div><p class="textnote">${esc(f.note) || "No note recorded."}</p></article>`
  );
}
function activity() {
  return (
    heading(
      "Activity log",
      exp(),
      "Events recorded in this session. Times are in UTC.",
    ) +
    `<article class="panel timeline">${cas.events.map((e) => `<div>${ic("clock", 17)}<section><b>${esc(e.action)}</b><p>${esc(e.detail)}</p></section><small>${esc(e.analyst)}<br>${esc(shortdate(e.time))}</small></div>`).join("")}</article>`
  );
}
function result(f) {
  const r = f.results;
  return {
    ...r,
    id: eid(f),
    imported_utc: f.added,
    validation_fpr_target: cas.limit / 100,
    threshold: cutoff(cas.limit),
    decision: !scored(f)
      ? "Outside model scope"
      : flag(f)
        ? "Review suggested"
        : "Below threshold",
    reviewed: f.done,
    note: f.note,
    simulation: f.variant && f.variant !== "Cover" ? fmt(f.variant) : null,
  };
}
function dossier() {
  return {
    case_id: cas.id,
    title: cas.title,
    analyst,
    demo: cas.demo,
    opened: cas.started,
    exported: now(),
    model: model.kind,
    training_data: model.dataset,
    test_auc: best.roc_auc,
    validation_fpr_target: cas.limit / 100,
    cutoff: cutoff(cas.limit),
    scope:
      "Research screening of JPEG luminance. A flag does not establish a hidden message. Below-cutoff files may still contain hidden information. Comparison requires an authentic reference. Session history is editable and has no independent certification.",
    evidence: files().map(result),
    events: cas.events,
  };
}
function reportHTML() {
  const d = dossier();
  return `<article class="panel box report"><div class="stripe"><h2 class="report-brand">${logo} Traceframe · ${esc(cas.id)}</h2>${cas.demo ? '<span class="demo">Demo case</span>' : ""}</div>
 <h2>${esc(cas.title)}</h2><p>${esc(analyst)} · Prepared ${shortdate(d.exported)}</p>
 <div class="summary">${metric(files().length, "Files") + metric(files().filter(flag).length, "Flagged") + metric(files().filter((f) => !scored(f)).length, "Unscored") + metric(files().filter((f) => f.done).length, "Reviewed")}</div>
 <p>${esc(d.training_data)} · ${esc(d.model)} · Test AUC ${fixed(best.roc_auc)} · Validation false alarm budget ${cas.limit}%</p>
 <p>${d.scope}</p><p>${cas.demo ? "Demonstration files include controlled changes with no recoverable message. " : ""}Review the original JPEG and any source evidence before drawing conclusions.</p>
 ${files()
   .map((f) => {
     const r = result(f);
     return `<section class="reportrow"><h3>${eid(f)} · ${esc(f.name)}</h3><p>${esc(r.decision)} · ${f.done ? "Reviewed" : "Not reviewed"} · ${scored(f) ? "Percentile " + r.percentile.toFixed(1) : "No percentile"} · ${r.width} × ${r.height} · ${num(r.bytes)} bytes</p><small>SHA-256 · ${r.sha256 || "Unavailable"}</small>${r.comparison ? `<p>${num(r.comparison.changed)} coefficients differ from ${esc(f.refName)} in ${num(r.comparison.blocks)} blocks.</p><small>Reference SHA-256 · ${r.reference_sha256 || "Unavailable"}</small>` : ""}${f.note ? '<p class="textnote">Examiner note · ' + esc(f.note) + "</p>" : ""}</section>`;
   })
   .join("")}</article>`;
}
function reports() {
  return (
    heading(
      "Case report",
      btn("json", "Export JSON", "download") +
        btn("print", "Print / Save PDF", "print", "btn primary"),
    ) + reportHTML()
  );
}
function modal(title, html, action = "", label = "Save") {
  const m = $("modal");
  m.innerHTML = `<div class="stripe"><h2 id="modalTitle">${title}</h2>${icon("close", "x", "Close")}</div><form id="form" data-action="${action}">${html}${action ? `<div class="actions">${btn("close", "Cancel")}<button type="submit" class="btn primary">${label}</button></div>` : ""}</form>`;
  for (const b of m.querySelectorAll("[data-do]")) b.type = "button";
  if (!m.open) m.showModal();
}
function option(action, i, t, s) {
  return `<button type="button" class="option" data-do="${action}">${ic(i)}<span><b>${t}</b><small>${s}</small></span>${ic("right", 15)}</button>`;
}
function dialog(k) {
  if (k === "cases")
    modal(
      "Case switcher",
      `<p>Cases stay in memory while this tab is open. Download a case archive before closing to resume later.</p>${cases.map((c, i) => option("switch" + i, "folder", esc(c.id) + " · " + esc(c.title), c.items.length + " files" + (c.demo ? " · Demo" : "") + (c === cas ? " · Active" : ""))).join("")}${option("new", "plus", "Create case", "Start with an empty register") + option("restore", "upload", "Open case archive", "Verify file hashes and rerun analysis") + (!cas.demo ? option("archive", "download", "Save active case", "Includes original image bytes and notes") : "")}`,
    );
  if (k === "new")
    modal(
      "Create case",
      `<label>Case ID<input name="id" required maxlength="32" pattern="[a-zA-Z0-9_\\-]+" value="${unique()}"></label><label>Case title<input name="title" required maxlength="70" placeholder="e.g. Mail attachment review"></label><p>Files will stay on this device. Save a case archive before closing the tab to preserve the investigation.</p>`,
      "new",
      "Create case",
    );
  if (k === "settings")
    modal(
      "Workspace settings",
      `<label>Analyst name<input name="analyst" required maxlength="50" value="${esc(analyst)}"></label><label>Case false alarm budget${thresholdSelect().replace('id="limit"', 'name="budget"')}</label><p>All scores in this case use the same cutoff. Adjusting it changes flags and the review queue. Previously recorded reviews remain in the log.</p><label>Heading font</label>${option("font", "upload", "Load licensed font", "Glinken or Birthhold · TTF, OTF, WOFF or WOFF2")}<p>Uses locally installed fonts first, with Anton as the fallback. Loaded fonts stay in this tab.</p>`,
      "settings",
    );
  if (k === "export")
    modal(
      "Export report",
      `<p>${esc(cas.id)} · ${files().length} files · ${files().filter(flag).length} flagged</p>${option("reports", "report", "Preview findings", "Review file details, hashes and notes") + option("print", "print", "Print / Save PDF", "Prepared for client review") + option("json", "download", "JSON report", "Measurements and session history. Excludes images.") + (!cas.demo ? option("archive", "folder", "Save case archive", "Includes evidence bytes. Store securely.") : "")}`,
    );
  if (k === "note")
    modal(
      "Examiner note",
      `<label>${esc(active().name)}<textarea name="note" rows="6" maxlength="4000" autofocus>${esc(active().note)}</textarea></label>`,
      "note",
      "Save note",
    );
  if (k === "rank")
    modal(
      "Reading the signal",
      `<p>The gauge shows how the selected JPEG ranks among ${num(model.reference.length)} validation originals. A percentile of 93.6 means 93.6% scored lower.</p><p>A high percentile is a reason to inspect the file. It does not estimate the probability of hidden content. The case uses a ${cas.limit}% false alarm budget.</p>${option("settings", "settings", "Change cutoff", "Apply to this case") + option("results", "results", "Inspect validation results", "See measured false alarms and missed files")}`,
    );
  if (k === "help")
    modal(
      "Workspace guide",
      `<p><b>1 · Intake</b><br>Add JPEGs or drop them into the window. The demo stays separate. Use the case switcher to create, save or reopen cases.</p><p><b>2 · Examine</b><br>Select a row to update the charts. Use its arrow to inspect the JPEG and compare an original. The released model expects the quality-95 brightness table and 16 × 16 blocks.</p><p><b>3 · Review</b><br>Record a note and mark the review complete. Unscored files require manual review. Negative scores cannot establish a file is clean.</p><p><b>4 · Preserve</b><br>Case archives include evidence bytes, notes and a local history. Keep them private. The log is not a certified chain of custody.</p><p>Ctrl K · Search evidence<br>Arrow keys · Inspect blocks<br>Esc · Close a dialog</p>`,
    );
}

const maxBytes = 64 * 1024 * 1024,
  contentSize = (c) =>
    sum(c.items, (f) => f.buf.byteLength + (f.ref?.byteLength || 0));
const unique = () => {
  let n = 242;
  const id = () => "TF-" + String(n).padStart(4, "0");
  while (cases.some((c) => c.id.toUpperCase() === id())) n++;
  return id();
};
async function intake(list, ref = false) {
  if (!list.length || busy) return;
  notice();
  spin("Reading JPEGs…");
  const rejected = [];
  let count = 0;
  try {
    for (const [i, file] of list.entries()) {
      spin("Examining file " + (i + 1) + " of " + list.length + "…");
      try {
        if (file.size > 16777216) throw Error("Maximum size is 16 MiB.");
        if (
          (cas.demo ? 0 : contentSize(cas)) -
            (ref ? active().ref?.byteLength || 0 : 0) +
            file.size >
          maxBytes
        )
          throw Error("Case size limit is 64 MiB.");
        const buf = await file.arrayBuffer();
        if (ref) {
          const old = active(),
            next = await read({
              ...old,
              ref: buf,
              refName: file.name,
              done: false,
            });
          files()[cas.active] = next;
          URL.revokeObjectURL(old.url);
          record(
            "Reference compared",
            eid(old) +
              " · " +
              file.name +
              " · " +
              num(next.results.comparison.changed) +
              " differences",
          );
          count++;
          break;
        }
        const f = await read({ name: file.name, buf });
        if (cas.demo) {
          chart = "signal";
          cas = makeCase(unique(), "JPEG examination");
          cases.push(cas);
          record("Case created", "Local file intake");
        }
        if (count === 0) cas.active = files().length;
        push(f);
        count++;
        record(
          "Evidence imported",
          eid(f) +
            " · " +
            f.name +
            " · " +
            (f.results.sha256 || "Hash unavailable"),
        );
      } catch (e) {
        rejected.push(file.name + " — " + e.message);
      }
    }
    if (count) {
      go(ref || count === 1 ? "inspect" : "home");
      toast(
        ref
          ? "Comparison updated"
          : count + " JPEG" + (count === 1 ? "" : "s") + " added to " + cas.id,
      );
    }
    if (rejected.length)
      notice(
        rejected.slice(0, 4).join(" · ") +
          (rejected.length > 4
            ? " and " + (rejected.length - 4) + " more."
            : ""),
        true,
      );
  } finally {
    spin();
  }
}
function encode(buf) {
  let s = "";
  const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i += 32768)
    s += String.fromCharCode(...a.subarray(i, i + 32768));
  return btoa(s);
}
function archive() {
  if (
    files().some(
      (f) => !f.results.sha256 || (f.ref && !f.results.reference_sha256),
    )
  )
    return toast(
      "Secure hashing is required for archives. Use Chrome or Edge locally.",
    );
  record("Case archive prepared", files().length + " files");
  const j = dossier();
  j.format = "tf-case-1";
  j.evidence.forEach((r, i) => {
    const f = files()[i];
    r.data = encode(f.buf);
    if (f.ref) r.original = encode(f.ref);
  });
  saveJSON(j, safeFile(cas.id) + ".case.json");
}
async function restore(file) {
  if (!file) return;
  notice();
  spin("Verifying archive…");
  const recovered = [];
  try {
    if (file.size > 100 * 1024 * 1024) throw Error("Archive exceeds 100 MiB.");
    const d = JSON.parse(await file.text());
    if (
      d.format !== "tf-case-1" ||
      !Array.isArray(d.evidence) ||
      !Array.isArray(d.events) ||
      typeof d.case_id !== "string" ||
      typeof d.title !== "string" ||
      ![1, 5, 10, 20].includes(d.validation_fpr_target * 100)
    )
      throw Error("Choose a Traceframe case archive.");
    const fresh = makeCase(d.case_id, d.title);
    fresh.started = String(d.opened);
    fresh.limit = d.validation_fpr_target * 100;
    const decode = (s) =>
      Uint8Array.from(atob(s), (x) => x.charCodeAt(0)).buffer;
    let bytes = 0;
    for (const r of d.evidence) {
      const buf = decode(r.data),
        ref = r.original ? decode(r.original) : null;
      bytes += buf.byteLength + (ref?.byteLength || 0);
      if (bytes > maxBytes)
        throw Error("Archive exceeds the evidence size limit.");
      const f = await read({
        name: String(r.filename),
        buf,
        ref,
        refName: ref ? String(r.reference) : null,
        note: String(r.note || ""),
        done: r.reviewed,
        added: r.imported_utc,
      });
      recovered.push(f);
      if (
        !!ref !== !!r.reference_sha256 ||
        !f.results.sha256 ||
        f.results.sha256 !== r.sha256 ||
        (ref &&
          (!f.results.reference_sha256 ||
            f.results.reference_sha256 !== r.reference_sha256))
      )
        throw Error("Hash mismatch. No case was opened.");
      f.id = recovered.length;
    }
    fresh.items = recovered;
    fresh.events = d.events.map((e) => ({
      time: String(e.time),
      analyst: String(e.analyst),
      action: String(e.action),
      detail: String(e.detail),
    }));
    if (cases.some((c) => c.id === fresh.id)) {
      fresh.id = unique();
      fresh.title += " (restored)";
    }
    cases.push(fresh);
    chart = "signal";
    cas = fresh;
    record(
      "Archive reopened",
      "Source case " +
        d.case_id +
        " · " +
        files().length +
        " JPEGs verified against archive hashes",
    );
    go("home");
    toast("Archive reopened · " + cas.id);
  } catch (e) {
    for (const f of recovered) URL.revokeObjectURL(f.url);
    notice("Archive rejected. " + e.message, true);
  } finally {
    spin();
  }
}
function threshold(value) {
  if (value !== cas.limit) {
    record("False alarm budget changed", cas.limit + "% → " + value + "%");
    cas.limit = value;
  }
}
function perform(k) {
  if (busy) return;
  if (k === "side") {
    document.body.classList.toggle(innerWidth < 1000 ? "drawer" : "collapse");
    return;
  }
  if (k === "close") {
    $("modal").close();
    return;
  }
  if (
    ["cases", "new", "settings", "help", "note", "export", "rank"].includes(k)
  )
    return dialog(k);
  $("modal").close();
  if (k.startsWith("switch")) {
    chart = "signal";
    cas = cases[+k.slice(6)];
    go("home");
    return;
  }
  if (nav[k]) return go(k);
  const f = active();
  switch (k) {
    case "find":
      go("evidence");
      $("q").focus();
      break;
    case "alerts":
      go("queue");
      break;
    case "add":
      $("file").click();
      break;
    case "font":
    case "restore":
      $(k).click();
      break;
    case "reference":
      $("ref").click();
      break;
    case "next":
    case "prev":
      pageNo += k === "next" ? 1 : -1;
      render();
      break;
    case "flip":
      showChanges = !showChanges;
      paint();
      break;
    case "savejpg":
      save(
        new Blob([f.buf], { type: "image/jpeg" }),
        /\.jpe?g$/i.test(f.name) ? f.name : f.name + ".jpg",
      );
      break;
    case "done":
      f.done = !f.done;
      record(
        f.done ? "Review completed" : "Review reopened",
        eid(f) + " · " + f.name,
      );
      render();
      toast(f.done ? "Review recorded" : "Review reopened");
      break;
    case "single":
      record("File report prepared", eid(f));
      saveJSON(
        {
          ...result(f),
          case_id: cas.id,
          analyst,
          extracted_at_utc: now(),
          model_test_auc: best.roc_auc,
          ...(f.results.comparison
            ? { changed_coefficients_per_block: Array.from(f.map) }
            : {}),
        },
        safeFile(cas.id) + "-" + eid(f) + ".json",
      );
      break;
    case "json":
      record("JSON report prepared", files().length + " files");
      saveJSON(dossier(), safeFile(cas.id) + "-report.json");
      break;
    case "print":
      record("Print preview prepared", files().length + " files");
      $("print").innerHTML = reportHTML();
      window.print();
      break;
    case "archive":
      archive();
      break;
  }
}
document.addEventListener("click", async (e) => {
  const el = e.target.closest(
    "[data-do],[data-nav],[data-view],[data-focus],[data-copy]",
  );
  if (!el || busy) return;
  const d = el.dataset;
  if (d.do) return perform(d.do);
  if (d.nav) return go(d.nav);
  if (d.copy) {
    const h = files()[d.copy - 1].results.sha256;
    if (!h) return toast("Hash unavailable");
    try {
      await navigator.clipboard.writeText(h);
      toast("SHA-256 copied");
    } catch {
      modal("SHA-256", `<textarea readonly>${h}</textarea>`);
    }
    return;
  }
  cas.active = +(d.focus || d.view) - 1;
  if (d.view || (innerWidth <= 690 && el.tagName === "TR")) go("inspect");
  else {
    pageNo = Math.floor(cas.active / 5);
    render();
  }
});
$("modal").addEventListener("submit", (e) => {
  e.preventDefault();
  const a = e.target.dataset.action,
    v = Object.fromEntries(new FormData(e.target));
  if (!a) return;
  if (a === "new") {
    if (
      !v.title.trim() ||
      cases.some((c) => c.id.toLowerCase() === v.id.toLowerCase())
    ) {
      const bad = e.target.elements.namedItem(v.title.trim() ? "id" : "title");
      bad.setCustomValidity("Enter a title and a unique case ID.");
      bad.reportValidity();
      bad.oninput = () => bad.setCustomValidity("");
      return;
    }
    chart = "signal";
    cas = makeCase(v.id, v.title.trim());
    cases.push(cas);
    record("Case created", cas.title);
    go("home");
  } else if (a === "settings") {
    analyst = v.analyst.trim() || analyst;
    threshold(+v.budget);
    render();
  } else if (a === "note") {
    active().note = v.note;
    record("Examiner note updated", eid(active()));
    render();
  }
  $("modal").close();
});
document.addEventListener("change", async (e) => {
  const t = e.target,
    id = t.id,
    v = t.value;
  if (t.type === "file") {
    const arr = Array.from(t.files);
    t.value = "";
    if (!arr.length || busy) return;
    if (id === "restore") return restore(arr[0]);
    if (id === "font") {
      try {
        let face = new FontFace("UserDisplay", await arr[0].arrayBuffer());
        await face.load();
        for (const old of document.fonts)
          if (old.family === "UserDisplay") document.fonts.delete(old);
        document.fonts.add(face);
        document.documentElement.style.setProperty(
          "--display",
          "UserDisplay, Display, sans-serif",
        );
        toast("Heading font loaded for this session");
      } catch {
        toast("Unable to read this font file.");
      }
      return;
    }
    return intake(arr, id === "ref");
  }
  if (id === "chart") chart = v;
  else if (id === "pick") cas.active = +v - 1;
  else if (id === "limit") threshold(+v);
  else if (id === "filter") {
    filter = v;
    pageNo = 0;
  } else if (id === "sort") {
    sort = v;
    pageNo = 0;
  } else return;
  render();
});
document.addEventListener("input", (e) => {
  if (e.target.id === "q") {
    query = e.target.value;
    pageNo = 0;
    $("rows").innerHTML = regTable(false);
  }
});
window.onkeydown = (e) => {
  if (e.key === "Escape") document.body.classList.remove("drawer");
  if (
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === "k" &&
    !$("modal").open
  ) {
    e.preventDefault();
    perform("find");
  }
};
window.ondragover = (e) => {
  e.preventDefault();
  if (!busy && !$("modal").open) document.body.classList.add("dragging");
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) document.body.classList.remove("dragging");
};
window.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove("dragging");
  if (!busy && !$("modal").open) intake(Array.from(e.dataTransfer.files));
};
init();
