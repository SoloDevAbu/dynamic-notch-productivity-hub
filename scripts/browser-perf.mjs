// Production React browser build with synthetic services. Never infer native costs from Chromium.
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const read = (name) => JSON.parse(readFileSync("src/" + name + "/defaults.json", "utf8"));
const extended = process.argv.includes("--extended") || process.env.PERF_EXTENDED === "true";
const server = await preview({ preview: { host: "127.0.0.1", port: 4174, strictPort: true } });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
try {
  const page = await browser.newPage({ viewport: { width: 1152, height: 720 } });
  const errors = [];
  const url = "http://127.0.0.1:4174";
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => {
    if (new URL(r.request().url()).origin === url) return r.continue();
    errors.push("Nonlocal request");
    return r.abort();
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  async function snapshot() {
    await cdp.send("HeapProfiler.collectGarbage");
    const { metrics } = await cdp.send("Performance.getMetrics");
    return Object.fromEntries(
      metrics
        .filter((m) =>
          ["JSHeapUsedSize", "Nodes", "JSEventListeners", "LayoutCount"].includes(m.name),
        )
        .map((m) => [m.name, m.value]),
    );
  }
  await page.addInitScript(
    ({ prefs, shell }) => {
      localStorage.setItem(
        "notch-preview",
        JSON.stringify({
          ...shell,
          initial: "expanded",
          pinned: true,
          reduced: !!sessionStorage.getItem("stress"),
        }),
      );
      localStorage.setItem(
        "preview-utilities",
        JSON.stringify({
          prefs,
          items: Array.from({ length: 10000 }, (_, i) => ({
            id: String(i),
            label: "Studio " + String(i).padStart(5, "0"),
            kind: "app",
            pinned: false,
            position: null,
            recent: null,
            custom: false,
            available: true,
          })),
          sessions: [],
          timer: {
            status: "idle",
            mode: "pomodoro",
            phase: "focus",
            round: 1,
            elapsed: 0,
            duration: 1500000,
            laps: [],
            saved: 0,
          },
        }),
      );
    },
    { prefs: read("utilities"), shell: read("settings") },
  );
  await page.goto(url);
  await page.locator(".shelf").waitFor();
  const result = await page.evaluate(async () => {
    const samples = {
      expand: [],
      collapse: [],
      frames: [],
      search: [],
      switch: [],
      interaction: [],
      longTasks: [],
    };
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const wait = async (ok) => {
      const start = performance.now();
      while (!ok()) {
        if (performance.now() - start > 8000)
          throw Error("Render timeout " + document.querySelector(".notch").dataset.mode);
        await frame();
      }
    };
    const button = (name) => document.querySelector('button[aria-label="' + name + '"]');
    const mode = (name) =>
      [...document.querySelectorAll(".states button")]
        .find((el) => el.textContent === name)
        .click();
    const time = async (action, ok) => {
      const t = performance.now();
      action();
      await frame();
      await wait(ok);
      return performance.now() - t;
    };
    const observer = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) samples.longTasks.push(e.duration);
    });
    observer.observe({ type: "longtask" });
    for (let i = 0; i < 6; i++) {
      for (const name of ["idle", "expanded"]) {
        let prev = await frame();
        const start = performance.now();
        mode(name);
        do {
          const next = await frame();
          if (next > prev) samples.frames.push(next - prev);
          prev = next;
          if (performance.now() - start > 5000) throw Error("Animation did not settle");
        } while (document.querySelector(".notch").dataset.phase !== name);
        samples[name === "idle" ? "collapse" : "expand"].push(performance.now() - start);
      }
    }
    const ids = [
      "Quick Launcher",
      "Quick Notes",
      "Focus Timer",
      "System Monitor",
      "Clipboard Manager",
      "File Shelf",
    ];
    const layers = [];
    const change = async (i) => {
      const b = button(ids[i % ids.length]);
      const elapsed = await time(
        () => b.click(),
        () =>
          b.ariaPressed === "true" &&
          !!document.querySelector(
            ".widget:last-child .hub." +
              ["launcher", "notes", "timer-ui", "monitor-ui", "history", "shelf"][i % 6],
          ),
      );
      layers.push(document.querySelectorAll(".content .widget").length);
      return elapsed;
    };
    for (let i = 0; i < 6; i++) await change(i);
    for (let i = 0; i < 36; i++) samples.switch.push(await change(i));
    await change(0);
    await wait(() => document.querySelector(".launch-entry"));
    const input = document.querySelector(".launcher input");
    const set = (value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    for (let i = 0; i < 32; i++) {
      const q = String(1000 + ((i * 211) % 8999)).padStart(5, "0");
      samples.search.push(
        await time(
          () => set(q),
          () => document.querySelector(".launch-open strong")?.textContent === "Studio " + q,
        ),
      );
    }
    for (let i = 0; i < 100; i++) set("Studio " + i);
    set("01234");
    await wait(() => document.querySelector(".launch-open strong")?.textContent === "Studio 01234");
    if (document.querySelectorAll(".launch-entry").length > 24) throw Error("Unbounded results");
    await change(5);
    for (let i = 0; i < 30; i++) {
      const b = button("Pin expanded"),
        before = b.ariaPressed;
      samples.interaction.push(
        await time(
          () => b.click(),
          () => b.ariaPressed !== before,
        ),
      );
    }
    observer.disconnect();
    return { ...samples, layers };
  });
  // Switch only the endurance phase to reduced motion. Motion reads the preference at mount.
  await page.evaluate(() => {
    const key = "notch-preview";
    sessionStorage.setItem("stress", "yes");
    localStorage.setItem(
      key,
      JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), reduced: true }),
    );
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.locator(".shelf").waitFor();
  const memory = [];
  const cycles = extended ? 1000 : 50;
  for (let batch = 0; batch < 6; batch++) {
    const count = batch === 0 ? 30 : cycles / 5;
    await page.evaluate(async (count) => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const mode = (name) =>
        [...document.querySelectorAll(".states button")]
          .find((b) => b.textContent === name)
          .click();
      const check = async (name) => {
        for (let n = 0; n < 240; n++) {
          await frame();
          if (
            document.querySelector(".notch")?.dataset.phase === name &&
            (name !== "expanded" || document.querySelector(".panel nav"))
          )
            return;
        }
        throw Error("Missing " + name);
      };
      for (let i = 0; i < count; i++) {
        mode("idle");
        await check("idle");
        mode("expanded");
        await check("expanded");
        const buttons = [...document.querySelectorAll(".panel nav button")];
        const b = buttons[(buttons.findIndex((btn) => btn.ariaPressed === "true") + 1) % 6];
        b.click();
        await frame();
        if (b.ariaPressed !== "true") throw Error("Widget did not switch");
        if (i % 10 === 0) {
          document.querySelector('[aria-label="Open settings"]').click();
          await frame();
          document.querySelector('[aria-label="Close settings"]').click();
          await frame();
        }
      }
      mode("idle");
      await check("idle");
    }, count);
    await page.waitForTimeout(350);
    memory.push(await snapshot());
  }
  // The endurance phase ends collapsed. Count app requests without driving a
  // frame loop from the benchmark itself. CSS/Web Animations are checked too.
  const idle = await page.evaluate(async () => {
    const counts = [];
    let ticks = 0;
    const request = window.requestAnimationFrame;
    window.requestAnimationFrame = (callback) => {
      ticks++;
      return request.call(window, callback);
    };
    for (let n = 0; n < 3; n++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      counts.push(ticks);
      ticks = 0;
    }
    window.requestAnimationFrame = request;
    return {
      counts,
      animations: document.getAnimations().filter((a) => a.playState === "running").length,
    };
  });
  assert.deepEqual(errors, []);
  const data = {
    samples: result,
    idle,
    memory,
    cycles,
    settingsCycles: cycles / 10,
    launcherEntries: 10000,
    browser: browser.version(),
    droppedAt60: result.frames.reduce(
      (n, ms) => n + Math.max(0, Math.round(ms / (1000 / 60)) - 1),
      0,
    ),
  };
  mkdirSync("reports/perf", { recursive: true });
  writeFileSync("reports/perf/browser.json", JSON.stringify(data, null, 2));
  console.log("Completed cycles", cycles, "heap and listener samples", memory);
} finally {
  await browser.close();
  server.httpServer.close();
}
