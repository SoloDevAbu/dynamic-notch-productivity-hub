// Called only by verify-installer on disposable hosted machines.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { cpus, release, version, totalmem, homedir } from "node:os";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
const win = process.platform === "win32";
const configDir = join(
  win ? process.env.APPDATA : join(homedir(), "Library/Application Support"),
  "com.solodevabu.dynamicnotch",
);
export const config = join(configDir, "preferences.json");
const extended = process.env.PERF_EXTENDED === "true";
const round = (n) => Math.round(n * 1000) / 1000;
function snapshot() {
  const read = (cmd, args) =>
    execFileSync(cmd, args, { encoding: "utf8", timeout: 20000, maxBuffer: 8388608 });
  if (win) {
    const script =
      "Get-CimInstance Win32_Process -Filter \"Name='dynamic-notch.exe' OR Name='msedgewebview2.exe'\" | Select-Object ProcessId,ParentProcessId,WorkingSetSize,KernelModeTime,UserModeTime | ConvertTo-Json -Compress -AsArray";
    return JSON.parse(
      read("pwsh", ["-NoProfile", "-NonInteractive", "-Command", script]).trim() || "[]",
    ).map((row) => ({
      pid: row.ProcessId,
      parent: row.ParentProcessId,
      ram: Number(row.WorkingSetSize),
      cpu: (Number(row.KernelModeTime) + Number(row.UserModeTime)) / 1e7,
    }));
  }
  const rows = [];
  for (const line of read("ps", ["-axo", "pid=,ppid=,rss=,time=,comm="]).trim().split("\n")) {
    const [pid, parent, rss, time, ...command] = line.trim().split(/\s+/);
    const cpu = time.split(":").reduce((n, t) => n * 60 + Number(t), 0);
    rows.push({
      pid: Number(pid),
      parent: Number(parent),
      ram: 1024 * Number(rss),
      cpu,
      web: /WebKit\.(WebContent|GPU|Networking)/.test(command.join(" ")),
    });
  }
  return rows;
}
function family(root, before) {
  const rows = snapshot(),
    selected = new Set([root]);
  for (const row of rows) if (row.web && !before.has(row.pid)) selected.add(row.pid);
  for (let size = -1; size !== selected.size; ) {
    size = selected.size;
    for (const row of rows) if (selected.has(row.parent)) selected.add(row.pid);
  }
  const members = rows.filter((r) => selected.has(r.pid));
  const main = members.find((r) => r.pid === root);
  assert(main, "Release process exited");
  return {
    at: performance.now(),
    cpu: members.reduce((n, r) => n + r.cpu, 0),
    pids: members
      .map((r) => r.pid)
      .sort()
      .join(","),
    count: members.length,
    mainMB: round(main.ram / 1e6),
    ramMB: round(members.reduce((n, r) => n + r.ram, 0) / 1e6),
  };
}
function populate(database) {
  const db = new DatabaseSync(database);
  try {
    db.exec(
      "BEGIN; WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<50000) INSERT INTO clipboard SELECT 'c'||x,'h'||x,'Synthetic '||x,'text',32,1,x FROM n; INSERT INTO notes SELECT 'n'||rowid,'Title '||rowid,'Fixture '||rowid,0,0,rowid,rowid FROM clipboard WHERE rowid<=10000; INSERT INTO shelf SELECT 's'||rowid,'/synthetic/'||rowid,0,'File '||rowid,'txt',12,1,rowid FROM clipboard WHERE rowid<=10000; INSERT INTO launcher SELECT 'a'||rowid,'App '||rowid,'https://example.invalid/'||rowid,'web',1,1 FROM clipboard WHERE rowid<=10000; COMMIT;",
    );
  } finally {
    db.close();
  }
}
export async function measure(exe, database, label) {
  assert(
    process.env.RUNNER_ENVIRONMENT === "github-hosted" &&
      !existsSync(database) &&
      !existsSync(config),
    "Expected disposable empty profile",
  );
  mkdirSync(configDir, { recursive: true });
  const probe = win
    ? spawn("pwsh", ["-NoProfile", "-NonInteractive", "-File", "scripts/window.ps1"])
    : spawn("swift", ["scripts/window.swift"]);
  probe.stderr.pipe(process.stderr);
  const lines = createInterface({ input: probe.stdout });
  const next = async () => (await once(lines, "line", { signal: AbortSignal.timeout(60000) }))[0];
  const report = {
    os: version() + " " + release(),
    arch: process.arch,
    model: cpus()[0].model,
    logical: cpus().length,
    totalMB: Math.round(totalmem() / 1e6),
    memory: win ? "Working set MB" : "RSS MB",
    samples: [],
  };
  try {
    assert.equal(await next(), "ready");
    for (const mode of [
      "cold",
      "warm",
      "warm",
      "idle",
      "hidden",
      "active",
      ...(extended ? ["populated"] : []),
    ]) {
      if (mode === "populated") populate(database);
      const active = mode === "active",
        hidden = mode === "hidden";
      writeFileSync(
        config,
        JSON.stringify({
          settings: {
            initial: active ? "expanded" : "idle",
            enabled: !hidden,
            defaultWidget: active ? "system" : "shelf",
            pinned: active,
          },
        }),
      );
      const before = new Set(snapshot().map((r) => r.pid));
      const start = performance.now();
      const proc = spawn(exe, [], { stdio: "ignore" });
      const sample = { mode, readings: [] };
      try {
        await once(proc, "spawn");
        const minimum = active ? 400 : 100;
        const result = next();
        probe.stdin.write(proc.pid + " " + (hidden ? 0 : minimum) + "\n");
        const width = Number(await result);
        sample.width = width;
        sample.startup = width >= minimum && !hidden ? round(performance.now() - start) : null;
        await delay(4500);
        assert(
          existsSync(database) && proc.exitCode === null && !proc.signalCode,
          "Release launch failed",
        );
        const check = next();
        probe.stdin.write(proc.pid + " 0\n");
        const settled = Number(await check);
        sample.confirmed = hidden ? settled === 0 : settled >= minimum;
        const count = ["cold", "warm"].includes(mode) ? 0 : extended && label === "after" ? 18 : 6;
        if (count) {
          let previous = family(proc.pid, before);
          for (let i = 0; i < count; i++) {
            await delay(10000);
            const current = family(proc.pid, before);
            const seconds = (current.at - previous.at) / 1000;
            const valid =
              previous.pids === current.pids && current.count > 1 && current.cpu >= previous.cpu;
            sample.readings.push({
              seconds: round(seconds),
              cpu: valid ? round(((current.cpu - previous.cpu) * 100) / seconds) : null,
              ram: current.ramMB,
              main: current.mainMB,
              count: current.count,
            });
            previous = current;
          }
        }
        report.samples.push(sample);
        console.log("Native", label, mode, sample.startup, settled);
      } finally {
        if (proc.pid && proc.exitCode === null && !proc.signalCode) {
          const exit = once(proc, "exit", { signal: AbortSignal.timeout(15000) });
          proc.kill();
          await exit;
        }
        await delay(2000);
      }
    }
  } finally {
    probe.stdin.end();
    lines.close();
    mkdirSync("reports/perf", { recursive: true });
    writeFileSync("reports/perf/" + label + ".json", JSON.stringify(report, null, 2));
  }
}
