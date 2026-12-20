// Only invoked from a main push. A failed lookup leaves the workflow default (full).
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { decide, workflow, links } from "./validation.mjs";

const env = process.env;
function evaluate() {
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  const git = (...args) =>
    execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const after = git("rev-parse", "HEAD").trim();
  const base = event.before;
  assert(after === env.GITHUB_SHA && after === event.after && /^[a-f0-9]{40}$/.test(base));
  const repo = env.GITHUB_REPOSITORY;
  const input = {
    event: env.GITHUB_EVENT_NAME,
    ref: env.GITHUB_REF,
    attempt: Number(env.GITHUB_RUN_ATTEMPT),
    forced: event.forced,
    after,
    base,
    repo,
    repositoryId: event.repository.id,
    now: Date.now(),
    tree: git("rev-parse", "HEAD^{tree}").trim(),
    parents: git("show", "-s", "--format=%P", "HEAD").trim().split(" "),
    workflowBlob: git("rev-parse", `HEAD:${workflow}`).trim(),
    files: git("diff", "--no-renames", "--name-only", "-z", base, after, "--")
      .split("\0")
      .filter(Boolean),
  };
  return decide(input, (path) =>
    JSON.parse(
      execFileSync("gh", ["api", `repos/${repo}/${path}`], {
        encoding: "utf8",
        timeout: 12000,
        maxBuffer: 8388608,
        stdio: ["ignore", "pipe", "pipe"],
      }),
    ),
  );
}

let decision;
try {
  decision = evaluate();
} catch {
  decision = { reason: "Checkout or push metadata unavailable" };
}
const summary = decision.id
  ? [
      "### Verified equivalent source",
      "Fresh main audit required. Native jobs intentionally omitted.",
      ...links(decision),
    ]
  : ["### Fresh full validation", decision.reason];
appendFileSync(env.GITHUB_STEP_SUMMARY, `${summary.join("\n\n")}\n`);
if (decision.id) appendFileSync(env.GITHUB_OUTPUT, `proof=reuse-${decision.id}\n`);
