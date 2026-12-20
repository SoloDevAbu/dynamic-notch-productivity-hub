// A receipt for one clean, unsigned CI checkout. Never restored from a cache.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, writeFileSync, lstatSync } from "node:fs";
import { strict as assert } from "node:assert";

const receipt = "reports/desktop-assets.sha256";
const command = process.argv[2];
assert(process.env.GITHUB_SHA && process.env.GITHUB_RUN_ID && process.env.GITHUB_RUN_ATTEMPT);
const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
assert.equal(head, process.env.GITHUB_SHA);
const hash = createHash("sha256");
hash.update(
  JSON.stringify([
    head,
    process.platform,
    process.arch,
    process.version,
    process.env.GITHUB_RUN_ID,
    process.env.GITHUB_RUN_ATTEMPT,
    "desktop",
  ]),
);
const assets = globSync("dist/**/*").filter((p) => !lstatSync(p).isDirectory());
assert(assets.some((p) => p.endsWith("index.html")) && assets.some((p) => p.endsWith(".js")));
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
for (const file of [...tracked, ...assets, "src-tauri/notices/THIRD-PARTY.txt"].sort()) {
  assert(lstatSync(file).isFile(), `Unexpected input ${file}`);
  hash.update(
    JSON.stringify([file, createHash("sha256").update(readFileSync(file)).digest("hex")]),
  );
}
const digest = hash.digest("hex");
if (command === "record") writeFileSync(receipt, digest, { flag: "wx" });
else {
  assert.equal(command, "check");
  assert.equal(
    readFileSync(receipt, "utf8"),
    digest,
    "Desktop inputs or outputs changed. Rebuild in a clean job.",
  );
}
