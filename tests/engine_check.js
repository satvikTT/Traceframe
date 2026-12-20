const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const ctx = vm.createContext({ self: {}, console });
for (const path of ["web/vendor/jpeg-dct.js", "web/engine.js"])
  vm.runInContext(fs.readFileSync(path, "utf8"), ctx);
const data = JSON.parse(fs.readFileSync(0, "utf8"));
let n = 0;
for (const file of data.files) {
  const bytes = fs.readFileSync(file.path),
    d = ctx.decodeDCT(bytes);
  const x = ctx.features(d),
    score = ctx.infer(x, data.model).score;
  assert.equal(x.length, file.features.length);
  const err = Math.max(
    ...Array.from(x, (v, i) => Math.abs(v - file.features[i])),
  );
  assert(err < 0.000001, file.path + " Feature error " + err);
  assert(
    Math.abs(score - file.score) < 0.000001,
    file.path + " Score error " + score + " vs " + file.score,
  );
  if (file.reference) {
    const a = ctx.analyze(bytes, fs.readFileSync(file.reference), data.model);
    assert.equal(a.results.comparison.changed, file.changed);
  }
  n++;
}
assert.throws(() => ctx.decodeDCT(new Uint8Array([2, 3, 4])));
console.log(n + " JPEGs passed Python / JavaScript parity tests");
