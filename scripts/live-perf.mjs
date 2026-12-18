// Local fixtures measure webview work, never external player or disk latency.
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { quantile } from "./comparison.mjs";
const server = await preview({ preview: { host: "127.0.0.1", port: 4176, strictPort: true } });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
try {
  const page = await browser.newPage();
  const errors = [];
  const origin = "http://127.0.0.1:4176";
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => {
    if (new URL(r.request().url()).origin === origin) return r.continue();
    errors.push("external request");
    return r.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem("live-fixture", "test");
    localStorage.setItem(
      "live-prefs",
      JSON.stringify({ media: true, downloads: true, changes: false }),
    );
  });
  const cdp = await page.context().newCDPSession(page);
  async function heap() {
    await cdp.send("HeapProfiler.collectGarbage");
    return (await cdp.send("Runtime.getHeapUsage")).usedSize;
  }
  await page.goto(origin);
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  await click("Focus Timer");
  await click("Start");
  await click("Now Playing");
  await page.waitForSelector(".player");
  const before = await heap();
  const samples = await page.evaluate(async (extended) => {
    const events = [],
      queue = [],
      frames = [],
      controls = [],
      switching = [];
    function emit(detail) {
      window.dispatchEvent(new CustomEvent("live-test", { detail }));
    }
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 20; i++) {
      const select = document.querySelector(".source select");
      const start = performance.now();
      select.value = i % 2 ? "a" : "b";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      await frame();
      if (!document.querySelector(".liner h2").textContent.includes(i % 2 ? "Distant" : "Northern"))
        throw Error("source did not change");
      switching.push(performance.now() - start);
      if (i % 2 === 0) continue;
      const button = document.querySelector(".player .toggle-player");
      const label = button.getAttribute("aria-label");
      const at = performance.now();
      button.click();
      for (
        let attempts = 0;
        attempts < 60 && button.getAttribute("aria-label") === label;
        attempts++
      )
        await frame();
      if (button.getAttribute("aria-label") === label) throw Error("stale control");
      controls.push(performance.now() - at);
    }
    let last = await frame();
    for (let i = 0; i < 1000; i++) {
      if (i % 10 === 0) emit({ sessions: [] });
      const t = performance.now();
      emit({
        sessions: [
          {
            id: "a",
            source: "Music",
            playing: i % 2 === 1,
            title: "Track " + i,
            controls: ["play", "pause"],
            duration: 240000,
            position: i * 10,
          },
        ],
      });
      events.push(performance.now() - t);
      const now = performance.now();
      emit({
        notice: {
          id: "files-benchmark",
          progress: i % 100,
          title: "Work " + i,
          priority: 2,
          persistent: true,
        },
      });
      queue.push(performance.now() - now);
      if (extended || i % 5 === 4) {
        const next = await frame();
        frames.push(next - last);
        last = next;
      }
    }
    return { events, queue, controls, switching, frames };
  }, process.env.PERF_EXTENDED === "true");
  await page.waitForSelector('.liner h2[title="Track 999"]');
  const active = await heap();
  await page.waitForTimeout(process.env.PERF_EXTENDED === "true" ? 60000 : 3000);
  const playing = await heap();
  await page.evaluate(() => {
    for (const detail of [
      { sessions: [], active: [] },
      { notice: { id: "files-benchmark", title: "Complete" } },
    ])
      window.dispatchEvent(new CustomEvent("live-test", { detail }));
  });
  await page.waitForSelector(".quiet");
  const recovered = await heap();
  const metrics = Object.fromEntries(
    Object.entries(samples).map(([k, v]) => [k + "P95ms", Number(quantile(v, 0.95).toFixed(3))]),
  );
  const report = { ...metrics, before, active, playing, recovered };
  mkdirSync("reports/perf", { recursive: true });
  writeFileSync("reports/perf/live-web.json", JSON.stringify({ report, samples }));
  console.log("::notice title=Live UI::" + JSON.stringify(report));
  assert.deepEqual(errors, []);
  assert.equal(samples.events.length, 1000);
  assert.equal(samples.queue.length, 1000);
  assert(recovered - before < 8 * 1024 * 1024, "live workload retained more than 8 MiB");
  assert(metrics.eventsP95ms < 50 && metrics.queueP95ms < 50, "excessive synchronous event cost");
} finally {
  await browser.close();
  server.httpServer.close();
}
