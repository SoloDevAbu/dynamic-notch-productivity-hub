import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { entryAsset, regression, memoryCheck, resources, score } from "./comparison.mjs";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const baseline = read("benchmarks/baselines.json"),
  budget = read("benchmarks/budgets.json");
const dir = "reports/perf/";
const optional = (name) =>
  existsSync(dir + name + ".json") ? read(dir + name + ".json") : undefined;
const control = process.env.PERF_PROFILE;
const approved = baseline.approvedProfiles[control];
if (control)
  assert(
    approved && approved.platform === process.platform && approved.arch === process.arch,
    "Unknown or incompatible controlled profile",
  );
const browser = read(dir + "browser.json"),
  db = read(dir + "database.json");
assert.deepEqual(db.rows, budget.rows);
assert.equal(browser.launcherEntries, budget.rows.launcher);
assert.equal(browser.idle.animations, budget.idleAnimationLoops);
assert(
  browser.idle.counts.some((n) => n === 0),
  "Animation frames requested continuously at rest",
);
assert(Math.max(...browser.samples.layers) <= 2, "Outgoing widgets accumulated during navigation");
assert(
  browser.cycles >= (process.env.PERF_EXTENDED === "true" ? budget.extendedCycles : budget.cycles),
);
assert.equal(browser.settingsCycles, browser.cycles / 10);
assert(db.plans.every((rows) => rows.some((r) => r.includes("USING INDEX"))));
const after = optional("after"),
  before = optional("before");
const memory = memoryCheck(browser.memory);
const assets = readdirSync("dist/assets").filter((n) => n.endsWith(".js"));
const size = (n) => gzipSync(readFileSync("dist/assets/" + n)).length;
const current = {
  entryGzip: size(entryAsset(readFileSync("dist/index.html", "utf8"), assets)),
  allGzip: assets.reduce((n, f) => n + size(f), 0),
};
const [binary, installer] = process.argv.slice(2);
if (process.env.GITHUB_ACTIONS)
  assert(binary && installer && after, "Missing release measurements");
if (binary) {
  current.binary = statSync(binary).size;
  current.installer = statSync(installer).size;
}
function series(web, db, report) {
  const w = web?.samples;
  return {
    ...resources(report),
    ...db?.samples,
    notesSearchP95: db?.samples.notesSearch,
    clipboardSearchP95: db?.samples.clipboardSearch,
    interactionP95: w?.interaction,
    searchP95: w?.search,
    switchP95: w?.switch,
    frameP95: w?.frames,
    expand: w?.expand,
    collapse: w?.collapse,
  };
}
const reference = {
  ...series(optional("browser-before"), optional("database-before"), before),
  ...approved?.samples,
};
const times = series(browser, db, after);
const checks = {};
const round = (n) => (n === null ? null : Number(n.toPrecision(5)));
const delta = (a, b) => (a && b !== null ? round(100 * (b / a - 1)) : null);
const comparisons = {};
let failed = memory.retained || Boolean(control && memory.suspectHeap);
const warning = (message) => console.log("::warning title=Performance::" + message);
if (memory.suspectHeap) warning("Investigate retained heap");
for (const [key, value] of Object.entries(current)) {
  const base = baseline[process.platform]?.[key] ?? baseline[key];
  assert(base > 0);
  const limit = Math.floor(base * (1 + budget.maxRegression));
  const status = value <= limit ? "PASS" : "FAIL";
  if (status === "FAIL") failed = true;
  checks[key] = { before: base, after: value, changePct: delta(base, value), status, limit };
}
for (const key of new Set([...Object.keys(budget.limits), "hiddenCPU", ...Object.keys(times)])) {
  const prev = reference[key],
    next = times[key];
  const a = score(key, prev, before),
    b = score(key, next, after);
  const limit = budget.limits[key];
  const comparison = regression(prev, next, budget.maxRegression);
  comparisons[key] = comparison;
  const status = b === null || !limit ? "NOT VERIFIED" : b < limit ? "PASS" : "FAIL";
  if (comparison.status === "FAIL" || status === "FAIL") {
    if (control) failed = true;
    warning(key + " target " + status + ", sustained regression " + comparison.status);
  }
  checks[key] = {
    before: round(a),
    after: round(b),
    changePct: delta(a, b),
    limit,
    status,
    regression: comparison.status,
  };
}
for (const key of ["idleMB", "activeMB", "hiddenMB"]) {
  const v = times[key];
  if (
    v?.length &&
    v.slice(1).every((x, i) => x > v[i]) &&
    v.at(-1) > v[0] * (1 + budget.maxRegression)
  ) {
    warning(key + " sustained growth over 10 percent");
    if (control) failed = true;
  }
}
for (const [key, label] of [
  ["phase41", "Phase 4.1"],
  ["phase5", "Phase 5"],
  ["phase6", "Phase 6"],
  ["phase7", "Phase 7"],
]) {
  const referenceRun = optional(key);
  const prior = read("benchmarks/" + key + ".json")[process.platform];
  if (prior) {
    const values = resources(referenceRun);
    const comparison = {};
    for (const k of new Set([...Object.keys(values), ...Object.keys(prior)])) {
      if (k === "sha256") continue;
      const a = prior[k] ?? score(k, values[k], referenceRun);
      const b = current[k] ?? score(k, times[k], after);
      comparison[k] = [round(a), round(b)];
    }
    writeFileSync(dir + key + "-delta.json", JSON.stringify(comparison, null, 2));
    console.log("::notice title=" + label + "::" + JSON.stringify(comparison));
  }
}
const motion = (b) =>
  b && {
    frames: b.samples.frames.length,
    misses: b.droppedAt60,
    longTasks: b.samples.longTasks.length,
    maxTask: Math.max(0, ...b.samples.longTasks),
  };
const details = {
  memory,
  idle: browser.idle,
  peakLayers: Math.max(...browser.samples.layers),
  motion: motion(browser),
  priorMotion: motion(optional("browser-before")),
  cycles: browser.cycles,
  browser: browser.browser,
  os: after?.os,
  model: after?.model,
  logical: after?.logical,
  totalMB: after?.totalMB,
};
const report = {
  revision: process.env.GITHUB_SHA,
  baseline: baseline.revision,
  control: control ?? "observational",
  details,
  checks,
  comparisons,
  failed,
};
writeFileSync(dir + "comparison.json", JSON.stringify(report, null, 2));
const rows = [
  "|Metric|Before|After|Change %|Target or cap|Status|Regression|",
  "|---|---:|---:|---:|---:|---|---|",
];
for (const [key, r] of Object.entries(checks))
  rows.push([key, r.before, r.after, r.changePct, r.limit, r.status, r.regression].join("|"));
writeFileSync(
  dir + "comparison.md",
  "## Performance (" +
    report.control +
    ")\n\n" +
    rows.join("\n") +
    "\n\nTiming checks require a controlled profile for enforcement. Lower is better. See comparison.json for samples and confidence checks.\n",
);
console.log("::notice title=Workload::" + JSON.stringify(details));
for (const [label, group] of Object.entries({
  Native: /CPU|MB|Ms$/,
  Browser: /P95|expand|collapse/,
  Costs: /Page|^catalog|Dedup|thumbnail|Gzip|installer|binary/,
})) {
  const values = Object.fromEntries(
    Object.entries(checks)
      .filter(([k]) => group.test(k))
      .map(([k, v]) => [k, [v.before, v.after]]),
  );
  console.log("::notice title=" + label + "::" + JSON.stringify(values));
}
assert(!failed, "Performance gate failed. Inspect comparison.json");
