// One read-only snapshot, no polling or raw logs. Times are elapsed, not a bill.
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
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = process.argv[2];
  assert(/^\d+$/.test(id), "Supply a numeric Actions run ID");
  const fetch = (suffix = "") =>
    JSON.parse(
      execFileSync("gh", ["api", `repos/{owner}/{repo}/actions/runs/${id}${suffix}`], {
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
      }),
    );
  const run = fetch();
  const jobs = fetch("/jobs?per_page=100");
  const artifacts = fetch("/artifacts?per_page=100");
  assert(
    jobs.jobs.length === jobs.total_count && artifacts.artifacts.length === artifacts.total_count,
    "Use gh api --paginate for larger runs",
  );
  console.log(run.head_sha, run.event, run.conclusion ?? run.status, run.html_url);
  console.log(summarize(jobs.jobs, artifacts.artifacts).join("\n"));
  if (run.status !== "completed") process.exitCode = 2;
  else if (
    run.conclusion !== "success" ||
    !jobs.jobs.length ||
    jobs.jobs.some((j) => j.conclusion !== "success")
  )
    process.exitCode = 1;
}
