import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { auditSteps, desktopSteps, decide, targets, workflow } from "./validation.mjs";
import { verdict } from "./ci-summary.mjs";

const after = "a".repeat(40),
  base = "b".repeat(40),
  tree = "c".repeat(40),
  head = "d".repeat(40),
  blob = "e".repeat(40);
const now = Date.parse("2026-01-01T12:00:00Z");
const date = (minutes) => new Date(now + minutes * 60000).toISOString();
const repo = { id: 1496571068, full_name: "SoloDevAbu/dynamic-notch-productivity-hub" };
const ok = { status: "completed", conclusion: "success" };
const id = 60000000000;
function job(name, steps = [], uploads = 0) {
  return {
    name,
    ...ok,
    run_attempt: 1,
    run_id: id,
    head_sha: head,
    steps: [...steps, ...Array(uploads).fill("Run actions/upload-artifact@ref")].map((name) => ({
      name,
      ...ok,
    })),
  };
}
const list = (key, values) => ({ total_count: values.length, [key]: values });
function fixture() {
  const pr = {
    number: 17,
    state: "closed",
    merge_commit_sha: after,
    merged_at: date(-2),
    base: { ref: "main", sha: base, repo },
    head: { ref: "work", sha: head, repo },
  };
  const run = {
    id,
    ...ok,
    event: "pull_request",
    head_branch: "work",
    run_attempt: 1,
    head_sha: head,
    workflow_id: 19,
    path: workflow,
    repository: repo,
    head_repository: repo,
    created_at: date(-80),
    updated_at: date(-5),
  };
  const jobs = [
    job("audit", auditSteps, 1),
    job(
      `desktop (windows-2022, ${targets[0]}, nsis)`,
      [...desktopSteps, "Build Windows test kit"],
      4,
    ),
    job(`desktop (macos-26, ${targets[1]}, dmg)`, desktopSteps, 4),
    job(`Source ${"f".repeat(40)}`),
    job(`Evidence pr-17-${base}-${tree}`, ["Require every planned check"]),
  ];
  const artifacts = [
    "candidate-audits",
    ...targets.flatMap((t) =>
      ["performance", "installer", "checks", "media-tests"].map((k) => `${k}-${t}`),
    ),
  ].map((name, i) => ({
    name,
    id: i + 1,
    expired: false,
    size_in_bytes: 123,
    digest: `sha256:${"a".repeat(64)}`,
    created_at: date(-10),
    expires_at: date(60),
    workflow_run: { id, head_sha: head, repository_id: repo.id, head_repository_id: repo.id },
  }));
  const input = {
    event: "push",
    ref: "refs/heads/main",
    after,
    base,
    tree,
    forced: false,
    attempt: 1,
    files: ["src/ui.tsx"],
    parents: [base, head],
    workflowBlob: blob,
    now,
    repo: repo.full_name,
    repositoryId: repo.id,
  };
  const path = `actions/runs/${id}`;
  const responses = {
    [`commits/${after}/pulls?per_page=2`]: [pr],
    [`contents/${workflow}?ref=${head}`]: { sha: blob },
    [`git/commits/${head}`]: { tree: { sha: tree } },
    [`git/commits/${after}`]: { tree: { sha: tree }, parents: [{ sha: base }, { sha: head }] },
    "actions/workflows/desktop.yml": { id: 19, path: workflow, state: "active" },
    [`actions/workflows/desktop.yml/runs?event=pull_request&head_sha=${head}&per_page=2`]: list(
      "workflow_runs",
      [run],
    ),
    [path]: run,
    [`${path}/jobs?per_page=100`]: list("jobs", jobs),
    [`${path}/artifacts?per_page=100`]: list("artifacts", artifacts),
    "git/ref/heads/main": { object: { sha: after } },
  };
  const api = (path) => structuredClone(responses[path]);
  return { pr, input, run, jobs, artifacts, responses, api };
}

test("only the matching synthetic checkout permits merge, squash or one rebased commit", () => {
  for (const parents of [[base, head], [base]]) {
    const f = fixture();
    assert.equal(decide({ ...f.input, parents }, f.api).id, id);
    assert.equal(verdict(f, f.api, now).code, 0);
  }
});
for (const [name, change] of Object.entries({
  "additional source": (f) => (f.input.tree = after),
  "different synthetic tree despite matching head": (f) =>
    (f.jobs[4].name = `Evidence pr-17-${base}-${head}`),
  "stale base on concurrent merge": (f) => (f.pr.base.sha = head),
  "main advanced": (f) => (f.responses["git/ref/heads/main"].object.sha = head),
  "multi-commit rebase": (f) => (f.input.parents = [head]),
  "wrong second parent": (f) => (f.input.parents = [base, after]),
  "direct push": (f) => (f.responses[`commits/${after}/pulls?per_page=2`] = []),
  "multiple PRs": (f) => f.responses[`commits/${after}/pulls?per_page=2`].push(f.pr),
  "forced update": (f) => (f.input.forced = true),
  "push retry": (f) => (f.input.attempt = 2),
  "failed PR": (f) => (f.run.conclusion = "failure"),
  "cancelled PR": (f) => (f.run.conclusion = "cancelled"),
  "mixed attempts": (f) => (f.jobs[1].run_attempt = 2),
  "stale PR": (f) => (f.run.created_at = date(-1441)),
  "wrong workflow": (f) => (f.run.workflow_id = 20),
  "different workflow on PR": (f) => (f.responses[`contents/${workflow}?ref=${head}`].sha = tree),
  "wrong repo": (f) => (f.run.repository = { ...repo, id: 1 }),
  "untrusted fork": (f) => (f.pr.head.repo = { id: 1 }),
  "missing Windows": (f) => (f.jobs[1].name = "other"),
  "missing macOS": (f) => (f.jobs[2].name = "other"),
  "skipped audit": (f) => (f.jobs[0].steps[1].conclusion = "skipped"),
  "missing benchmark": (f) =>
    (f.jobs[1].steps = f.jobs[1].steps.filter((s) => !s.name.includes("permanent budgets"))),
  "missing installer test": (f) =>
    (f.jobs[2].steps = f.jobs[2].steps.filter((s) => !s.name.includes("Verify clean"))),
  "missing performance evidence": (f) => (f.artifacts[1].name = "other"),
  "expired installer": (f) => (f.artifacts[2].expires_at = date(-1)),
  "missing digest": (f) => delete f.artifacts[2].digest,
  "wrong artifact origin": (f) => (f.artifacts[3].workflow_run.head_sha = after),
  "partial API response": (f) => f.artifacts.pop(),
  "rate limit": (f) =>
    (f.api = () => {
      throw new Error("403");
    }),
})) {
  test(`full fallback on ${name}`, () => {
    const f = fixture();
    change(f);
    assert.equal(decide(f.input, f.api).id, undefined);
  });
}

test("schedule, manual, release and protected inputs force full checks without API access", () => {
  const { input } = fixture();
  const cases = [
    ...["schedule", "workflow_dispatch", "workflow_call", "pull_request"].map((event) => ({
      event,
    })),
    { ref: "refs/tags/release" },
    ...[
      workflow,
      ".github/workflows/sign.yml",
      "scripts/rust-key.mjs",
      "src-tauri/build.rs",
      "src-tauri/Cargo.lock",
      "pnpm-lock.yaml",
      "src/.cargo/config.toml",
      "rust-toolchain.toml",
      "package.json",
      "benchmarks/phase7.json",
    ].map((path) => ({ files: ["README.md", path] })),
  ];
  let calls = 0;
  for (const patch of cases)
    assert.equal(decide({ ...input, ...patch }, () => calls++).id, undefined);
  assert.equal(calls, 0);
});

test("status checks intentional omission against live PR evidence and propagates incomplete checks", () => {
  const f = fixture();
  const snapshot = structuredClone(f.run);
  const run = {
    ...snapshot,
    id: id + 1,
    event: "push",
    head_sha: after,
    head_branch: "main",
    created_at: date(-1),
  };
  const jobs = [
    job("audit", auditSteps, 1),
    job(`Source ${after}`),
    job(`Evidence reuse-${id}`, ["Require every planned check"]),
    { ...job("desktop"), conclusion: "skipped" },
  ].map((j) => ({ ...j, run_id: run.id, head_sha: after }));
  const audit = {
    ...f.artifacts[0],
    created_at: date(0),
    workflow_run: { ...f.artifacts[0].workflow_run, id: run.id, head_sha: after },
  };
  const inspect = () => verdict({ run, jobs, artifacts: [audit] }, f.api, now);
  assert.equal(inspect().code, 0);
  assert.match(inspect().message, /intentionally skipped.*[\s\S]*installer-x86/);
  f.artifacts[2].expired = true;
  assert.equal(inspect().code, 1);
  f.artifacts[2].expired = false;
  jobs[2].name = "Evidence full";
  assert.equal(inspect().code, 1);
  f.jobs[1].conclusion = "skipped";
  assert.equal(verdict(f, f.api, now).code, 1);
  run.conclusion = "failure";
  assert.equal(inspect().code, 1);
  run.status = "in_progress";
  assert.equal(inspect().code, 2);
});

test("all six references fail closed, signing waits for fresh extended checks", () => {
  const checks = readFileSync(workflow, "utf8");
  assert.equal(checks.match(/digest-mismatch: error/g)?.length, 6);
  assert.doesNotMatch(checks, /continue-on-error:/);
  assert.match(checks, /needs: \[route, audit, desktop\]\s+if: always\(\)/);
  assert.match(checks, /git show -s --format=%P HEAD/);
  const signing = readFileSync(".github/workflows/sign.yml", "utf8");
  assert.match(
    signing,
    /uses: \.\/.github\/workflows\/desktop.yml\s+with:\s+extended: true\s+sign:\s+needs: fresh/,
  );
  assert.doesNotMatch(signing, /secrets: inherit/);
});
