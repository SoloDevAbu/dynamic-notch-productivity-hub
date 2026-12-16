(() => {
  let clicked = false;
  const interval = setInterval(async () => {
    const notch = document.querySelector("[data-mode]");
    if (!notch || notch.dataset.phase === "transitioning") return;
    if (!clicked && ["idle", "hovered"].includes(notch.dataset.mode) && innerWidth < 370) {
      clicked = true;
      notch.click();
    }
    if (
      clicked &&
      notch.dataset.mode === "expanded" &&
      document.querySelector('[aria-label="Open settings"]') &&
      innerHeight >= 240 &&
      document.querySelector(".shelf")
    ) {
      clearInterval(interval);
      const call = (request) => window.__TAURI_INTERNALS__.invoke("productivity", { request });
      const prefs = await call({ op: "preferences" });
      if (prefs.clipboard.enabled || prefs.notes.shortcut === "Off") throw Error("Module defaults");
      const id = crypto.randomUUID();
      await call({ op: "save", id, title: "Smoke", body: "fixture", markdown: false });
      const page = await call({ op: "list", module: "notes", q: "fixture", kind: "", offset: 0 });
      if (page.items[0]?.id !== id) throw Error("Missing note");
      await call({ op: "remove", module: "notes", id, all: false });
      const utility = (request) => window.__TAURI_INTERNALS__.invoke("utility", { request });
      const { prefs: settings } = await utility({ op: "init" });
      if (!settings.launcher.discover || settings.system.background)
        throw Error("Utility defaults");
      await utility({ op: "launch", action: "refresh" });
      if (!Array.isArray(await utility({ op: "catalog" }))) throw Error("Launcher catalog");
      await utility({
        op: "launch",
        action: "web",
        name: "Fixture",
        address: "https://example.test",
      });
      const fixture = (await utility({ op: "catalog" })).find(
        (entry) => entry.custom && entry.label === "Fixture",
      );
      if (fixture?.position == null) throw Error("Shortcut persistence");
      await utility({ op: "launch", action: "remove", id: fixture.id });
      const timer = (action, mode) => utility({ op: "timer", action, mode });
      await timer("select", "stopwatch");
      await timer("start");
      await new Promise((resolve) => setTimeout(resolve, 250));
      const paused = await timer("pause");
      if (paused.status !== "paused" || paused.elapsed < 150) throw Error("Timer clock");
      await timer("reset");
      await timer("select", "pomodoro");
      document.querySelector('button[aria-label="System Monitor"]').click();
      const memory = () => document.querySelector('.metric[data-key="memory"] strong')?.textContent;
      for (let n = 0; n < 80 && !memory()?.includes("%"); n++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (!memory()?.includes("%")) throw Error("Missing native memory sample");
      await window.__TAURI_INTERNALS__.invoke("smoke_passed");
    }
  }, 100);
})();
