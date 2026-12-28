// One read-only snapshot, no polling or raw logs. Times are elapsed, not a bill.
import { classify, links, readRun, verifyOrigin, one, positive } from "./validation.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export function seconds(row) {
  if (!row.started_at || !row.completed_at) return null;
  return (Date.parse(row.completed_at) - Date.parse(row.started_at)) / 1000;
}

export function summarize(jobs, artifacts) {
  const lines = [];
  for (const job of jobs) {
    const steps = job.steps ?? [];
    const active = steps.filter((s) => s.status === "in_progress" || s.conclusion === "failure");
    const slow = steps
      .filter((s) => seconds(s) > 0)
      .sort((a, b) => seconds(b) - seconds(a))
      .slice(0, 3);
    const elapsed = seconds(job);
    lines.push(
      [
        job.name.split(",")[0].replace(" (", " "),
        job.conclusion ?? job.status,
        elapsed === null ? "pending" : `${elapsed}s / ${Math.ceil(elapsed / 60)} rounded min`,
        ...active.map((s) => s.name),
        ...slow.map((s) => `${s.name.slice(0, 31)} ${seconds(s)}s`),
      ].join(" | "),
    );
  }
  const available = artifacts.filter((a) => !a.expired);
  lines.push(
    available.length +
      " live artifacts, " +
      available.reduce((n, a) => n + a.size_in_bytes, 0) +
      " bytes",
  );
  return lines;
}

export function verdict(snapshot, api, now = Date.now()) {
  const { run } = snapshot;
  if (run.status !== "completed") return { code: 2, message: "PENDING CI" };
  try {
    const result = classify(snapshot, now);
    if (result.mode === "full") return { code: 0, message: "PASS · fresh full validation" };
    // Even a successful routing verdict cannot restore deleted or expired evidence.
    const origin = readRun(api, result.id);
    const pr = one(api(`commits/${run.head_sha}/pulls?per_page=2`), () => true, "ambiguous PR");
    const commit = api(`git/commits/${run.head_sha}`);
    const base = commit.parents[0].sha;
    assert(
      positive(pr.number) &&
        pr.merge_commit_sha === run.head_sha &&
        pr.base.sha === base &&
        pr.base.ref === "main" &&
        pr.head.repo.id === run.repository.id &&
        pr.base.repo.id === run.repository.id,
    );
    verifyOrigin(origin, {
      pr,
      base,
      tree: commit.tree.sha,
      repo: run.repository.full_name,
      repositoryId: run.repository.id,
      workflowId: run.workflow_id,
      now: Date.parse(run.created_at),
    });
    classify(origin, now);
    const source = origin.jobs.find((j) => j.name.startsWith("Source ")).name.slice(7);
    return {
      code: 0,
      message: [
        "PASS · verified reuse · native matrix intentionally skipped",
        ...links({ id: result.id, pr: pr.number, source, artifacts: origin.artifacts }),
      ].join("\n"),
    };
  } catch (error) {
    return {
      code: 1,
      message:
        "FAIL · failed or incomplete validation, unexpected skip or unavailable evidence · " +
        error.message.split("\n")[0],
    };
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = process.argv[2];
  assert(/^\d+$/.test(id), "Supply a numeric Actions run ID");
  const api = (path) =>
    JSON.parse(
      execFileSync("gh", ["api", `repos/{owner}/{repo}/${path}`], {
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
      }),
    );
  const snapshot = readRun(api, Number(id));
  const { run, jobs, artifacts } = snapshot;
  console.log(run.head_sha, run.event, run.conclusion ?? run.status, run.html_url);
  console.log(summarize(jobs, artifacts).join("\n"));
  const status = verdict(snapshot, api);
  console.log(status.message);
  process.exitCode = status.code;
}
