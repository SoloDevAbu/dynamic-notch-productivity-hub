import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const binary = join("src-tauri", "target", "debug",
  process.platform === "win32" ? "dynamic-notch.exe" : "dynamic-notch");
const [wrapper, ...args] = process.argv.slice(2);
const child = wrapper ? spawn(wrapper, [...args, binary]) : spawn(binary);
let output = "";
for (const stream of [child.stdout, child.stderr]) {
  stream.on("data", chunk => {
    output += chunk;
    process.stdout.write(chunk);
  });
}
const timeout = setTimeout(() => child.kill(), 60_000);
child.on("error", error => { output += error.message; });
child.on("close", (code, signal) => {
  clearTimeout(timeout);
  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/native.log", output + "\nExit: " + (signal ?? code) + "\n");
  if (code !== 0 || !output.includes("Native check passed")) {
    console.error("Native check failed", signal ?? code);
    process.exitCode = 1;
  }
});
