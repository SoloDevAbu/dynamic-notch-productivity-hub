import test from "node:test";
import assert from "node:assert/strict";
import { entryAsset, regression, memoryCheck, quantile, resources, score } from "./comparison.mjs";
test("Persistent paired changes above ten percent, no single spike or tiny sample", () => {
  const reference = Array(12).fill(100);
  assert.equal(
    regression(
      reference,
      reference.map(() => 111),
      0.1,
    ).status,
    "FAIL",
  );
  assert.equal(
    regression(
      reference,
      reference.map(() => 110),
      0.1,
    ).status,
    "PASS",
  );
  assert.equal(regression(reference, [900, ...reference.slice(1)], 0.1).status, "PASS");
  assert.equal(regression(reference, [999], 0.1).status, "NOT VERIFIED");
  assert.equal(quantile([2, 8, 1], 0.95), 8);
});
test("Retained objects accumulate across batches", () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    Nodes: 200,
    JSEventListeners: 20 + i * 5,
    JSHeapUsedSize: 900,
  }));
  assert(memoryCheck(rows).retained);
  assert(!memoryCheck(rows.map((r) => ({ ...r, JSEventListeners: 20 }))).retained);
});
test("Reject short windows, missing helpers and incomplete CPU pairs", () => {
  const run = {
    mode: "idle",
    confirmed: true,
    readings: Array.from({ length: 6 }, () => ({
      cpu: 0.2,
      seconds: 10,
      ram: 100,
      main: 50,
      count: 3,
    })),
  };
  const data = { samples: [run] };
  assert.equal(score("idleCPU", resources(data).idleCPU, data), 0.2);
  run.readings[0].cpu = null;
  assert.equal(resources(data).idleCPU, undefined);
  run.readings[0].count = 1;
  assert.equal(resources(data).idleMB, undefined);
  run.readings.shift();
  assert.deepEqual(resources(data), {});
});

test("Measure the HTML entry even when a lazy chunk sorts first", () => {
  const html = '<script type="module" crossorigin src="/assets/index-real.js"></script>';
  assert.equal(entryAsset(html, ["index--helper.js", "index-real.js"]), "index-real.js");
  assert.throws(() => entryAsset(html, ["index--helper.js"]));
});
