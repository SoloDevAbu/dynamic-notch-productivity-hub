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
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const sum = sha(artifact);
writeFileSync(artifact + ".sha256", sum + "  " + basename(artifact) + "\n");
console.log("::notice title=Installer::Bytes", statSync(artifact).size, "SHA-256", sum);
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
    // Tauri's bundler patches the first bundle token before packaging and
    // restores the original file after bundling. No other byte may change.
    const expected = readFileSync(resolve(process.argv[3]));
    if (win) {
      const at = expected.indexOf("__TAURI_BUNDLE_TYPE_VAR_UNK");
      assert(at >= 0, "Missing bundle token in release build");
      expected.write("__TAURI_BUNDLE_TYPE_VAR_NSS", at, "ascii");
    }
    assert.equal(
      sha(exe),
      createHash("sha256").update(expected).digest("hex"),
      "Installed binary differs from packaged release build",
    );
    console.log("::notice title=Executable::Bytes", statSync(exe).size);
  }
}
async function launch(second = false) {
  const proc = spawn(exe, [], { stdio: "ignore" });
  try {
    await once(proc, "spawn");
    await delay(5000);
    assert(proc.exitCode === null && !proc.signalCode, "App exited during launch");
    assert(existsSync(database), "No local database after launch");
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
install(artifact);
await launch(true);
checkDb(5, true);
await launch();
checkDb(5);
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
  checkDb(5);
  console.log("::notice title=Upgrade::Upgrade from Phase 3 retained the test note");
  await uninstall();
} else console.log("::warning::Previous artifact unavailable. Upgrade NOT VERIFIED");

// The checks above run first. Preserve their synthetic profiles and use empty
// application data for each comparison. WebView runtime caches may be warm.
if (process.argv.includes("--measure")) {
  const baseline = JSON.parse(readFileSync("benchmarks/baselines.json", "utf8"))[process.platform];
  const name =
    existsSync("reference") &&
    readdirSync("reference").find((n) => n.endsWith(win ? ".exe" : ".dmg"));
  const candidates = [];
  if (name) {
    const file = resolve("reference", name);
    assert.equal(sha(file), baseline.sha256, "Unexpected reference installer");
    candidates.push(["before", file]);
  } else
    console.log("::warning::Reference installer unavailable. Paired native timing NOT VERIFIED");
  const name41 =
    existsSync("reference41") &&
    readdirSync("reference41").find((n) => n.endsWith(win ? ".exe" : ".dmg"));
  if (name41) {
    const file = resolve("reference41", name41);
    const ref = JSON.parse(readFileSync("benchmarks/phase41.json", "utf8"))[process.platform];
    assert.equal(sha(file), ref.sha256, "Unexpected Phase 4.1 installer");
    candidates.push(["phase41", file]);
  } else console.log("::warning::Phase 4.1 pair NOT VERIFIED");
  const name5 =
    existsSync("reference5") &&
    readdirSync("reference5").find((n) => n.endsWith(win ? ".exe" : ".dmg"));
  if (name5) {
    const file = resolve("reference5", name5);
    const ref = JSON.parse(readFileSync("benchmarks/phase5.json", "utf8"))[process.platform];
    assert.equal(sha(file), ref.sha256, "Unexpected Phase 5 installer");
    candidates.push(["phase5", file]);
  } else console.log("::warning::Phase 5 pair NOT VERIFIED");
  const name6 =
    existsSync("reference6") &&
    readdirSync("reference6").find((n) => n.endsWith(win ? ".exe" : ".dmg"));
  if (name6) {
    const file = resolve("reference6", name6);
    const ref = JSON.parse(readFileSync("benchmarks/phase6.json", "utf8"))[process.platform];
    assert.equal(sha(file), ref.sha256, "Unexpected Phase 6 installer");
    candidates.push(["phase6", file]);
  } else console.log("::warning::Phase 6 pair NOT VERIFIED");
  const name7 =
    existsSync("reference7") &&
    readdirSync("reference7").find((n) => n.endsWith(win ? ".exe" : ".dmg"));
  if (name7) {
    const file = resolve("reference7", name7);
    const ref = JSON.parse(readFileSync("benchmarks/phase7.json", "utf8"))[process.platform];
    assert.equal(sha(file), ref.sha256, "Unexpected Phase 7 installer");
    candidates.push(["phase7", file]);
  } else console.log("::warning::Phase 7 pair NOT VERIFIED");
  candidates.push(["after", artifact]);
  for (const [label, file] of candidates) {
    if (existsSync(data)) renameSync(data, data + "-fixture-" + randomUUID());
    if (existsSync(config)) renameSync(config, config + "-fixture-" + randomUUID());
    install(file);
    try {
      await measure(exe, database, label);
    } finally {
      await uninstall();
    }
  }
}
