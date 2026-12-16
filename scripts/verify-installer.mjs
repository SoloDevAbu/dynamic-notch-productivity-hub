// Disposable GitHub-hosted Windows/macOS runners only. Never touch an existing profile.
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  statSync,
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
assert(!existsSync(data) && !existsSync(installDir), "Expected an empty test profile");
const artifact = resolve(process.argv[2]);
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const sum = sha(artifact);
writeFileSync(artifact + ".sha256", sum + "  " + basename(artifact) + "\n");
console.log("Installer bytes", statSync(artifact).size, "SHA-256", sum);
const run = (file, ...args) => execFileSync(file, args, { timeout: 180000, stdio: "inherit" });
function install(file, upgrade = false) {
  console.log("Installing", basename(file), upgrade ? "upgrade" : "clean");
  if (win) {
    run(file, "/S", ...(upgrade ? ["/UPDATE"] : []));
  } else {
    const mount = join(dir, "mount");
    mkdirSync(mount, { recursive: true });
    run("hdiutil", "verify", file);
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
  assert(existsSync(exe), "Missing installed executable at " + exe);
  if (file === artifact) {
    const resources = win ? installDir : join(installDir, "Contents/Resources");
    assert(
      existsSync(join(resources, "notices/THIRD-PARTY.txt")),
      "Missing bundled acknowledgements",
    );
    assert.equal(
      sha(exe),
      sha(resolve(process.argv[3])),
      "Installed binary differs from release build",
    );
    console.log("Executable bytes", statSync(exe).size);
  }
}
async function launch(second = false) {
  const proc = spawn(exe, [], { stdio: "ignore" });
  try {
    await once(proc, "spawn");
    await delay(5000);
    assert.equal(proc.exitCode, null, "App exited during launch");
    assert(existsSync(database), "No local database after launch");
    if (second) {
      const duplicate = spawn(exe, [], { stdio: "ignore" });
      try {
        const [code] = await once(duplicate, "exit", { signal: AbortSignal.timeout(15000) });
        assert.equal(code, 0, "Second instance failed");
        assert.equal(proc.exitCode, null, "Original instance exited");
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
install(artifact);
await launch(true);
checkDb(4, true);
await launch();
checkDb(4);
await uninstall();
if (
  existsSync("previous") &&
  readdirSync("previous").some((n) => n.endsWith(win ? ".exe" : ".dmg"))
) {
  if (existsSync(data)) renameSync(data, data + "-clean-" + randomUUID());
  const old = resolve(
    "previous",
    readdirSync("previous").find((n) => n.endsWith(win ? ".exe" : ".dmg")),
  );
  install(old);
  await launch();
  checkDb(3, true);
  install(artifact, true);
  await launch();
  checkDb(4);
  console.log("Upgrade from Phase 3 retained the test note");
  await uninstall();
} else console.log("Previous artifact unavailable. Upgrade NOT VERIFIED");
