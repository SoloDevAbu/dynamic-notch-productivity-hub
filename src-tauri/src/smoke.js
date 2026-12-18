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
      const live = (request) => window.__TAURI_INTERNALS__.invoke("live_action", { request });
      const initial = await live({ op: "init" });
      if (initial.prefs.media || initial.prefs.downloads || initial.prefs.battery)
        throw Error("Live consent");
      await live({ op: "configure", patch: { duration: 6000 } });
      if ((await live({ op: "init" })).prefs.duration !== 6000) throw Error("Live preferences");
      if (
        await live({ op: "control", id: "unavailable", action: "play", value: 0 }).then(
          () => true,
          () => false,
        )
      )
        throw Error("Inactive player");
      const prefs = await call({ op: "preferences" });
      if (prefs.clipboard.enabled || prefs.notes.shortcut === "Off") throw Error("Module defaults");
      const id = crypto.randomUUID();
      await call({ op: "save", id, title: "Smoke", body: "fixture", markdown: false });
      const page = await call({ op: "list", module: "notes", q: "fixture", kind: "", offset: 0 });
      if (page.items[0]?.id !== id) throw Error("Missing note");
      await call({ op: "remove", module: "notes", id, all: false });
      const tools = (request) => window.__TAURI_INTERNALS__.invoke("file_tools", { request });
      const { options } = await tools({ op: "preferences" });
      options.quality = 81;
      await tools({ op: "configure", options });
      if ((await tools({ op: "preferences" })).options.quality !== 81) throw Error("Tool settings");
      const shelf = await call({
        op: "list",
        module: "shelf",
        q: "Fixture.png",
        kind: "",
        offset: 0,
      });
      const [file] = await tools({ op: "inputs", ids: [shelf.items[0].id], folders: false });
      if ((await tools({ op: "inspect", token: file.token, offset: 0 })).width !== 16)
        throw Error("Image metadata");
      const job = await tools({
        op: "start",
        tokens: [file.token],
        plan: { op: "convert", options },
        choose: false,
      });
      for (let i = 0; i < 100; i++) {
        if ((await tools({ op: "jobs" }))[0]?.state === "complete") break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const [result] = (await tools({ op: "results", job: job.id, offset: 0 })).items;
      if (!result?.added || !result.name.endsWith(".webp") || !result.after)
        throw Error("Image conversion");
      await tools({ op: "dismiss", job: job.id });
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
