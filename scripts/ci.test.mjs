import "./validation.test.mjs";
import { summarize } from "./ci-summary.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { key } from "./rust-key.mjs";

const read = (file) => readFileSync(file, "utf8");
test("changes to Rust inputs and toolchains invalidate the dependency cache", () => {
  const env = { INPUTS: "lock+config", ImageVersion: "1" };
  const target = "aarch64-apple-darwin";
  const rust = `host: ${target}`;
  const base = key(target, rust, env);
  for (const patch of [{ ImageVersion: "2" }, { INPUTS: "other" }, { RUSTFLAGS: "-Copt-level=1" }])
    assert.notEqual(key(target, rust, { ...env, ...patch }), base);
  assert.notEqual(key(target, `${rust}\nnew compiler`, env), base);
  assert.throws(() => key("x86_64-pc-windows-msvc", rust, env));
  assert.throws(() => key(target, rust, {}));
});
test("production signing stays manual and isolated from development caches", () => {
  const sign = read(".github/workflows/sign.yml");
  assert.match(sign, /on:\s+workflow_dispatch:\s+permissions:/);
  assert.match(sign, /github.ref == 'refs\/heads\/main'/);
  assert.match(sign, /environment: release-signing/);
  assert.doesNotMatch(sign, /actions\/(cache|download-artifact)/);
  const checks = read(".github/workflows/desktop.yml");
  assert.doesNotMatch(checks, /secrets\.|pull_request_target|permissions: write-all/);
  assert.match(checks, /push:\s+branches: \[main\]\s+pull_request:\s+schedule:/);
  assert.match(checks, /workflow_dispatch:/);
  assert.match(checks, /cancel-in-progress: true/);
  assert.match(
    checks,
    /\(github.event_name == 'push' \|\| github.event_name == 'schedule'\) && github.ref == 'refs\/heads\/main' && steps.deps.outputs.cache-hit/,
  );
  for (const target of ["aarch64-apple-darwin", "x86_64-pc-windows-msvc"])
    assert.ok(checks.includes(`target: ${target}`));
  for (const ref of ["phase41", "phase5", "phase6", "phase7"])
    assert.ok(checks.includes(`run-id: ${JSON.parse(read(`benchmarks/${ref}.json`)).run}`));
});
test("desktop receipt rejects changed inputs, new runs and tampered output", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "notch-assets-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git("init", "--quiet");
  for (const path of ["src-tauri/notices", "reports", "dist/assets"])
    mkdirSync(join(cwd, path), { recursive: true });
  const put = (f, data) => writeFileSync(join(cwd, f), data);
  put("index.html", "source");
  git("add", "index.html");
  git(
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=test@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "-m",
    "fixture",
  );
  for (const f of ["dist/index.html", "dist/assets/app.js", "src-tauri/notices/THIRD-PARTY.txt"])
    put(f, "output");
  const run = (mode, attempt = "1") =>
    spawnSync(process.execPath, [resolve("scripts/desktop-assets.mjs"), mode], {
      cwd,
      env: {
        ...process.env,
        GITHUB_RUN_ID: "12",
        GITHUB_RUN_ATTEMPT: attempt,
        GITHUB_SHA: git("rev-parse", "HEAD"),
      },
    });
  assert.equal(run("check").status, 1);
  assert.equal(run("record").status, 0);
  assert.equal(run("check").status, 0);
  assert.equal(run("check", "2").status, 1);
  put("dist/assets/app.js", "tampered");
  assert.equal(run("check").status, 1);
  put("dist/assets/app.js", "output");
  put("index.html", "changed");
  assert.equal(run("check").status, 1);
});
test("quiet wrapper retains stderr and returns the failing exit code", {
  skip: process.platform === "win32",
}, (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "notch-test-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const r = spawnSync(
    "bash",
    ["scripts/quiet.sh", "bash", "-c", "echo 'fixture error' >&2; exit 23"],
    { encoding: "utf8", env: { ...process.env, TMPDIR: tmp } },
  );
  assert.equal(r.status, 23);
  assert.match(r.stdout, /fixture error/);
});

test("reports failures and pending jobs separately and omits expired artifact bytes", () => {
  const lines = summarize(
    [
      {
        name: "failed job",
        conclusion: "failure",
        started_at: "2026-01-01T01:00:00Z",
        completed_at: "2026-01-01T01:01:01Z",
        steps: [{ name: "bad step", conclusion: "failure" }],
      },
      { name: "pending job", status: "queued" },
    ],
    [
      { expired: true, size_in_bytes: 50 },
      { expired: false, size_in_bytes: 20 },
    ],
  );
  assert.match(lines[0], /failure.*61s.*2 rounded min.*bad step/);
  assert.match(lines[1], /queued.*pending/);
  assert.equal(lines[2], "1 live artifacts, 20 bytes");
});

import { memoryParts } from "./native-perf.mjs";
test("helper attribution preserves overlapping resident totals and separates private commit", () => {
  const rows = ["browser", "renderer", "renderer", "gpu-process", "unknown"].map((role, pid) => ({
    pid,
    role,
    ram: 1000000,
    commit: 500000,
  }));
  assert.deepEqual(memoryParts(rows, 0), {
    roles: { main: 1, renderer: 2, "gpu-process": 1, other: 1 },
    privateCommitMB: 2.5,
  });
  assert.equal(memoryParts([{ pid: 1, ram: 1 }], 1).privateCommitMB, null);
});
