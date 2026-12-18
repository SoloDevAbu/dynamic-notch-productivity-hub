import assert from "node:assert/strict";

export function quantile(values, p = 0.5) {
  if (!values?.length || !values.every(Number.isFinite)) return null;
  return [...values].sort((a, b) => a - b)[Math.ceil(p * values.length) - 1];
}

// Compare identically ordered workloads. Exact one-sided paired sign test above margin.
// Require persistence across thirds too. Hosted samples may be autocorrelated.
export function regression(before, after, margin) {
  const n = Math.min(before?.length ?? 0, after?.length ?? 0);
  if (n < 6 || ![...before, ...after].every(Number.isFinite)) return { status: "NOT VERIFIED" };
  const differences = Array.from({ length: n }, (_, i) => after[i] - before[i] * (1 + margin));
  const slower = differences.filter((d) => d > 0).length;
  let mass = 2 ** -n,
    p = 0;
  for (let i = 0; i <= n; i++) {
    if (i >= slower) p += mass;
    mass *= (n - i) / (i + 1);
  }
  const persistent = [0, 1, 2].every(
    (i) => quantile(differences.slice(Math.floor((i * n) / 3), Math.floor(((i + 1) * n) / 3))) > 0,
  );
  return { n, slower, p, persistent, status: p < 0.05 && persistent ? "FAIL" : "PASS" };
}

export function memoryCheck(memory) {
  assert.equal(memory.length, 6);
  const steady = memory.slice(1);
  for (const key of ["JSEventListeners", "Nodes", "JSHeapUsedSize"]) {
    assert(steady.every((x) => Number.isFinite(x[key]) && x[key] > 0));
  }
  const growth = (key) => steady.at(-1)[key] - steady[0][key];
  const rising = (key) => steady.slice(1).every((v, i) => v[key] > steady[i][key]);
  return {
    listeners: growth("JSEventListeners"),
    nodes: growth("Nodes"),
    heap: growth("JSHeapUsedSize"),
    retained:
      (rising("JSEventListeners") && growth("JSEventListeners") > 10) ||
      (rising("Nodes") && growth("Nodes") > 100),
    suspectHeap:
      rising("JSHeapUsedSize") && growth("JSHeapUsedSize") > steady[0].JSHeapUsedSize * 0.1,
  };
}

export function resources(report) {
  if (!report) return {};
  const rows = report.samples;
  const values = {};
  for (const mode of ["cold", "warm", "idle", "active", "hidden", "populated"]) {
    const run = rows.find((x) => x.mode === mode);
    if (
      !run?.confirmed ||
      (mode === "hidden" && !rows.some((x) => x.mode === "idle" && x.confirmed))
    )
      continue;
    if (mode === "cold" || mode === "warm") {
      values[mode + "Ms"] = rows
        .filter((x) => x.mode === mode || (mode === "warm" && x.mode === "idle"))
        .map((x) => x.startup);
      continue;
    }
    const samples = run.readings;
    if (samples.reduce((n, x) => n + x.seconds, 0) < 60 || samples.some((x) => x.count <= 1))
      continue;
    values[mode + "MB"] = samples.map((x) => x.ram);
    values[mode + "MainMB"] = samples.map((x) => x.main);
    if (samples.some((x) => x.cpu === null)) continue;
    values[mode + "CPU"] = samples.map((x) => x.cpu);
  }
  return values;
}
export function score(key, values, report) {
  if (!values?.length || values.some((v) => !Number.isFinite(v))) return null;
  if (key.endsWith("CPU")) {
    const rows = report.samples.find((r) => r.mode === key.slice(0, -3)).readings;
    return (
      rows.reduce((sum, r) => sum + r.seconds * r.cpu, 0) /
      rows.reduce((sum, r) => sum + r.seconds, 0)
    );
  }
  return quantile(values, key.endsWith("P95") ? 0.95 : 0.5);
}

// Lazy chunks can also be named index-*. Read the actual Vite entry point.
export function entryAsset(html, assets) {
  const tags = [...html.matchAll(/<script\b[^>]*\bsrc="\/assets\/([^"/]+\.js)"/g)];
  assert.equal(tags.length, 1, "Expected one desktop script entry");
  assert(assets.includes(tags[0][1]), "Missing desktop entry asset");
  return tags[0][1];
}
