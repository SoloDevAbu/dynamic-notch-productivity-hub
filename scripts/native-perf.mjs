// Called only by verify-installer on disposable hosted machines.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { cpus, release, version, totalmem, homedir } from "node:os";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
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
      "Get-CimInstance Win32_Process -Filter \"Name='dynamic-notch.exe' OR Name='msedgewebview2.exe'\" | Select-Object ProcessId,ParentProcessId,WorkingSetSize,PrivatePageCount,@{N='Role';E={if ($_.CommandLine -match '--type=([a-z-]+)') {$Matches[1]} else {'browser'}}},KernelModeTime,UserModeTime | ConvertTo-Json -Compress -AsArray";
    return JSON.parse(
      read("pwsh", ["-NoProfile", "-NonInteractive", "-Command", script]).trim() || "[]",
    ).map((row) => ({
      pid: row.ProcessId,
      parent: row.ParentProcessId,
      ram: Number(row.WorkingSetSize),
      role: row.Role,
      commit: Number(row.PrivatePageCount),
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
      role: command.join(" ").match(/WebKit\.(WebContent|GPU|Networking)/)?.[1],
      web: /WebKit\.(WebContent|GPU|Networking)/.test(command.join(" ")),
    });
  }
  return rows;
}
// Keep the original working set/RSS and attribution unchanged. Never store command lines.
export function memoryParts(members, root) {
  const parts = {};
  for (const row of members) {
    const role =
      row.pid === root
        ? "main"
        : [
              "WebContent",
              "GPU",
              "Networking",
              "gpu-process",
              "renderer",
              "utility",
              "browser",
            ].includes(row.role)
          ? row.role
          : "other";
    parts[role] = (parts[role] ?? 0) + row.ram;
  }
  return {
    roles: Object.fromEntries(
      Object.entries(parts).map(([key, value]) => [key, round(value / 1e6)]),
    ),
    privateCommitMB: members.every((r) => Number.isFinite(r.commit))
      ? round(members.reduce((total, row) => total + row.commit, 0) / 1e6)
      : null,
  };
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
    ...memoryParts(members, root),
    mainMB: round(main.ram / 1e6),
    ramMB: round(members.reduce((n, r) => n + r.ram, 0) / 1e6),
  };
}
function populate(database) {
  const db = new DatabaseSync(database);
  try {
    db.exec("CREATE TEMP TABLE fixture_root(prefix TEXT)");
    db.prepare("INSERT INTO fixture_root VALUES(?)").run(join(configDir, "synthetic", "ref-"));
    db.exec(readFileSync("benchmarks/populated.sql", "utf8"));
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
      const trace = label === "after" && ["cold", "warm"].includes(mode);
      const proc = spawn(
        exe,
        [],
        trace
          ? {
              stdio: ["ignore", "ignore", "pipe"],
              env: { ...process.env, NOTCH_PROFILE_STARTUP: "1" },
            }
          : { stdio: "ignore" },
      );
      const sample = { mode, readings: [] };
      if (trace) {
        sample.marks = {};
        createInterface({ input: proc.stderr }).on("line", (line) => {
          const match = /^NOTCH_STAGE ([a-z]+) (\d+)$/.exec(line);
          if (!match || Object.hasOwn(sample.marks, match[1])) return;
          sample.marks[match[1]] = Number(match[2]);
          if (match[1] === "interactive") sample.interactive = round(performance.now() - start);
        });
      }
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
              roles: current.roles,
              privateCommitMB: current.privateCommitMB,
              count: current.count,
            });
            previous = current;
          }
        }
        report.samples.push(sample);
        if (trace)
          console.log(
            "::notice title=Startup " +
              report.samples.length +
              "::" +
              JSON.stringify({
                mode,
                geometry: sample.startup,
                interactive: sample.interactive ?? null,
                marks: sample.marks,
              }),
          );
        if (label === "after" && sample.readings.length) {
          console.log(
            "::notice title=Footprint " +
              mode +
              "::" +
              JSON.stringify(sample.readings.map((r) => [r.roles, r.privateCommitMB])),
          );
        }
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
