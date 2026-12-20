// Run the real optimized workers while a separate, local Chromium renders the notch.
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { quantile } from "./comparison.mjs";

const target = process.argv[2];
const studio = process.argv[3] === "studio";
const server = await preview({
  build: { outDir: target ? "reports/tool-preview" : "dist" },
  preview: { host: "127.0.0.1", port: 4175, strictPort: true },
});
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const origin = "http://127.0.0.1:4175";
  await page.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  if (studio)
    await page.addInitScript(() => {
      localStorage.setItem("live-fixture", "test");
      localStorage.setItem("live-prefs", JSON.stringify({ media: true, changes: false }));
      localStorage.setItem(
        "notch-preview",
        JSON.stringify({ initial: "expanded", pinned: true, hover: false, reduced: true }),
      );
    });
  await page.goto(origin);
  if (studio) {
    for (const name of ["Focus Timer", "Start"])
      await page.getByRole("button", { name, exact: true }).click();
    await page.getByRole("button", { name: "Pause", exact: true }).waitFor();
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const name of ["Quick Notes", "Quick File Tools", "File Shelf"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.locator(".widget .hub").last().waitFor();
  }
  await page.locator(".shelf").waitFor();
  const measure = () =>
    page.evaluate(async () => {
      const samples = [];
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      for (const name of [
        "Quick File Tools",
        "Quick Notes",
        "File Shelf",
        "Quick File Tools",
        "File Shelf",
        "Quick Notes",
      ]) {
        const start = performance.now();
        document.querySelector('.panel nav button[aria-label="' + name + '"]').click();
        do {
          await frame();
        } while (
          document.querySelector(".panel h1")?.textContent !== name &&
          performance.now() - start < 2000
        );
        if (document.querySelector(".panel h1")?.textContent !== name)
          throw Error("Unresponsive widget");
        samples.push(performance.now() - start);
      }
      return samples;
    });
  const idle = await measure();
  const child = spawn(
    "cargo",
    [
      "test",
      "--release",
      "--locked",
      ...(target ? ["--target", target] : []),
      "--manifest-path",
      "src-tauri/Cargo.toml",
      studio ? "studio_benchmark" : "file_tools_performance",
      "--",
      "--ignored",
      "--nocapture",
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const done = once(child, "close");
  const ready = new Promise((resolve) =>
    child.stdout.on("data", (buf) => {
      process.stdout.write(buf);
      if (buf.toString().includes(studio ? "BEGIN_STUDIO" : "BEGIN_TOOLS")) resolve(true);
    }),
  );
  assert(await Promise.race([ready, done.then(() => false)]), "Fixture did not start");
  const samples = [];
  let finished = false;
  done.then(() => {
    finished = true;
  });
  while (!finished && samples.length < 60) {
    samples.push(...(await measure()));
    await page.waitForTimeout(80);
  }
  assert.equal((await done)[0], 0);
  assert.deepEqual(errors, []);
  const perf = "reports/perf/";
  const data = JSON.parse(readFileSync(perf + (studio ? "studio.json" : "tools.json")));
  if (studio) {
    assert(
      data.batch100Ms > 0 &&
        data.audio.ms > 0 &&
        data["3840x2160"].output > 0 &&
        data["1920x1080"].output > 0 &&
        data.kitBytes > 0,
    );
    if (process.env.PERF_EXTENDED === "true")
      assert(data.audio.seconds === 3600 && data["3840x2160"].input === 1000000000);
    assert(samples.length > 0);
  } else {
    assert(data["8K"].peakBytes > 0 && data.cancelUs.length === 20 && data.batch100Ms > 0);
    if (process.env.PERF_EXTENDED === "true")
      assert(data.batch1000Ms > 0 && data.streamBytes === 1073741824);
  }
  const summary = {
    idleP95: quantile(idle, 0.95),
    busyP95: quantile(samples, 0.95),
    samples: samples.length,
    cancelP95Us: studio ? undefined : quantile(data.cancelUs, 0.95),
  };
  writeFileSync(
    perf + (studio ? "studio-ui.json" : "tools-ui.json"),
    JSON.stringify({ summary, idle, samples }, null, 2),
  );
  console.log(
    (studio ? "::notice title=Studio interaction::" : "::notice title=Tool interaction::") +
      JSON.stringify(summary),
  );
  const { limits } = JSON.parse(readFileSync("benchmarks/budgets.json"));
  if (summary.busyP95 >= limits.switchP95)
    console.log("::warning::Concurrent switch target missed");
} finally {
  await browser.close();
  await server.close();
}
