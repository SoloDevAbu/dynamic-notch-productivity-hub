// Disposable GitHub-hosted Windows/macOS runners only. Never touch an existing profile.
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  statSync,
  openSync,
  readSync,
  closeSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdtempSync,
  renameSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { join, basename, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { homedir, tmpdir } from "node:os";

import { measure, config } from "./native-perf.mjs";
const win = process.platform === "win32";
assert(
  process.env.GITHUB_ACTIONS === "true" &&
    process.env.RUNNER_ENVIRONMENT === "github-hosted" &&
    (win || process.platform === "darwin"),
);
const dir = mkdtempSync(join(tmpdir(), "notch-check-"));
const data = join(
  win ? process.env.LOCALAPPDATA : join(homedir(), "Library/Application Support"),
  "com.solodevabu.dynamicnotch",
  "productivity",
);
const database = join(data, "hub.sqlite");
const installDir = win
  ? join(process.env.LOCALAPPDATA, "Dynamic Notch")
  : join(dir, "Dynamic Notch.app");
const exe = win
  ? join(installDir, "dynamic-notch.exe")
  : join(installDir, "Contents/MacOS/dynamic-notch");
assert(
  !existsSync(config) && !existsSync(data) && !existsSync(installDir),
  "Expected an empty test profile",
);
const artifact = resolve(process.argv[2]);
// NSIS bundles include the offline runtime and can exceed 300 MB.
const chunk = Buffer.allocUnsafe(1024 * 1024);
function sha(file) {
  const fd = openSync(file, "r");
  const hash = createHash("sha256");
  try {
    for (let n = readSync(fd, chunk); n; n = readSync(fd, chunk)) hash.update(chunk.subarray(0, n));
    return hash.digest("hex");
  } finally {
    closeSync(fd);
  }
}
const sum = sha(artifact);
const expectedDigest = (() => {
  // Tauri's bundler patches the first bundle token before packaging and
  // restores the original file after bundling. No other byte may change.
  const expected = readFileSync(resolve(process.argv[3]));
  if (win) {
    const at = expected.indexOf("__TAURI_BUNDLE_TYPE_VAR_UNK");
    assert(at >= 0, "Missing bundle token in release build");
    expected.write("__TAURI_BUNDLE_TYPE_VAR_NSS", at, "ascii");
  }
  return createHash("sha256").update(expected).digest("hex");
})();
let verifiedCandidate = false;
writeFileSync(`${artifact}.sha256`, `${sum}  ${basename(artifact)}\n`);
console.log("::notice title=Installer::Bytes", statSync(artifact).size, "SHA-256", sum);
const run = (file, ...args) => execFileSync(file, args, { timeout: 180000, stdio: "inherit" });
function install(file, upgrade = false) {
  console.log("Installing", basename(file), upgrade ? "upgrade" : "clean");
  if (win) {
    run(file, "/S", ...(upgrade ? ["/UPDATE"] : []));
  } else {
    const mount = join(dir, "mount");
    mkdirSync(mount, { recursive: true });
    if (file === artifact && verifiedCandidate) {
      assert.equal(sha(file), sum, "Candidate DMG changed after verification");
    } else {
      run("hdiutil", "verify", file);
      if (file === artifact) verifiedCandidate = true;
    }
    run("hdiutil", "attach", "-readonly", "-nobrowse", "-mountpoint", mount, file);
    try {
      const staged = join(dir, "new.app");
      run("ditto", join(mount, "Dynamic Notch.app"), staged);
      if (upgrade) renameSync(installDir, join(dir, "previous.app"));
      renameSync(staged, installDir);
    } finally {
      run("hdiutil", "detach", mount);
    }
    run("lipo", exe, "-verify_arch", "arm64");
    run("plutil", "-lint", join(installDir, "Contents/Info.plist"));
  }
  assert(existsSync(exe), `Missing installed executable at ${exe}`);
  if (file === artifact) {
    const codecs = readdirSync(installDir, { recursive: true }).filter((name) =>
      /^(?:ffmpeg|ffprobe|ffplay)(?:\.exe)?$|^(?:lib)?(?:avcodec|avformat|avutil|swscale|swresample)(?:[.-].*)?\.(?:dll|dylib)$/i.test(
        basename(name),
      ),
    );
    assert.equal(codecs.length, 0, "Unexpected media kit payload");
    const resources = win ? installDir : join(installDir, "Contents/Resources");
    assert(
      existsSync(join(resources, "notices/THIRD-PARTY.txt")),
      "Missing bundled acknowledgements",
    );
    assert.equal(sha(exe), expectedDigest, "Installed binary differs from packaged release build");
    console.log("::notice title=Executable::Bytes", statSync(exe).size);
  }
}
async function launch(stage, second = false) {
  const proc = spawn(exe, [], { stdio: "ignore" });
  try {
    await once(proc, "spawn");
    await delay(5000);
    assert(
      proc.exitCode === null && !proc.signalCode,
      stage +
        " exited during launch (code " +
        proc.exitCode +
        ", signal " +
        proc.signalCode +
        ", database exists " +
        existsSync(database) +
        ")",
    );
    assert(existsSync(database), `${stage} created no local database`);
    if (second) {
      const duplicate = spawn(exe, [], { stdio: "ignore" });
      try {
        const [code] = await once(duplicate, "exit", { signal: AbortSignal.timeout(15000) });
        assert.equal(code, 0, "Second instance failed");
        assert(proc.exitCode === null && !proc.signalCode, "Original instance exited");
      } finally {
        if (duplicate.exitCode === null) duplicate.kill();
      }
    }
    console.log(second ? "Launch and single instance passed" : "Launch passed");
  } finally {
    if (proc.exitCode === null && proc.pid && !proc.signalCode) {
      const done = once(proc, "exit", { signal: AbortSignal.timeout(10000) });
      proc.kill();
      await done;
    }
    await delay(1800);
  }
}
async function uninstall() {
  if (win) run(join(installDir, "uninstall.exe"), "/S");
  else rmSync(installDir, { recursive: true });
  for (let i = 0; i < 40 && existsSync(exe); i++) await delay(500);
  assert(!existsSync(exe), "Uninstall left executable");
  console.log("Removal passed");
}
const id = randomUUID();
function checkDb(version, seed = false) {
  const db = new DatabaseSync(database);
  try {
    assert.equal(db.prepare("PRAGMA user_version").get().user_version, version);
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    if (seed) db.prepare("INSERT INTO notes VALUES(?, 'RC', 'fixture',0,0,1,1)").run(id);
    assert.equal(db.prepare("SELECT body FROM notes WHERE id=?").get(id)?.body, "fixture");
  } finally {
    db.close();
  }
}
function installer(folder) {
  const matches = readdirSync(folder).filter((name) => name.endsWith(win ? ".exe" : ".dmg"));
  assert.equal(matches.length, 1, `Expected exactly one installer in ${folder}`);
  return resolve(folder, matches[0]);
}
function isolateProfile() {
  for (const path of [data, config])
    if (existsSync(path)) renameSync(path, `${path}-fixture-${randomUUID()}`);
}
const seconds = {};
async function stage(label, work) {
  const start = performance.now();
  console.log("Starting installer stage", label);
  try {
    await work();
  } catch (error) {
    console.error(`::error title=Installer::Failed stage ${label}`);
    throw error;
  } finally {
    seconds[label] = Math.round(performance.now() - start) / 1000;
    mkdirSync("reports/perf", { recursive: true });
    writeFileSync("reports/perf/installer-stages.json", JSON.stringify(seconds));
  }
}
await stage("clean", async () => {
  install(artifact);
  await launch("Clean candidate", true);
  checkDb(5, true);
  await launch("Candidate restart");
  checkDb(5);
  await uninstall();
});
await stage("upgrade3", async () => {
  isolateProfile();
  install(installer("previous"));
  await launch("Phase 3 before upgrade");
  checkDb(3, true);
  install(artifact, true);
  await launch("Upgraded candidate");
  checkDb(5);
  console.log("::notice title=Upgrade::Upgrade from Phase 3 retained the test note");
  await uninstall();
});

// Keep every fresh sample serial and in the original order. Only the upgrade
// shares a profile. WebView runtime caches may be warm.
if (process.argv.includes("--measure")) {
  const candidates = [
    ["before", "reference", "baselines"],
    ["phase41", "reference41", "phase41"],
    ...[5, 6, 7].map((n) => [`phase${n}`, `reference${n}`, `phase${n}`]),
    ["after"],
  ];
  for (const [label, folder, metadata] of candidates) {
    await stage(label, async () => {
      const file = folder ? installer(folder) : artifact;
      if (metadata) {
        const ref = JSON.parse(readFileSync(`benchmarks/${metadata}.json`, "utf8"))[
          process.platform
        ];
        assert.equal(sha(file), ref.sha256, `Unexpected installer for ${label}`);
      }
      isolateProfile();
      install(file);
      try {
        await measure(exe, database, label);
      } finally {
        await uninstall();
      }
    });
  }
}
console.log(`::notice title=Installer stage seconds::${JSON.stringify(seconds)}`);
