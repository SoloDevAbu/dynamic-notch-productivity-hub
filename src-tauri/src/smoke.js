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
      const call = (request) => window.__TAURI_INTERNALS__.invoke("productivity", {request});
      const prefs = await call({op:"preferences"});
      if (prefs.clipboard.enabled || prefs.notes.shortcut === "Off") throw Error("Module defaults");
      const id = crypto.randomUUID();
      await call({op:"save", id, title:"Smoke", body:"fixture", markdown:false});
      const page = await call({op:"list", module:"notes", q:"fixture", kind:"", offset:0});
      if (page.items[0]?.id !== id) throw Error("Missing note");
      await call({op:"remove",module:"notes",id,all:false});
      await window.__TAURI_INTERNALS__.invoke("smoke_passed");
    }
  }, 100);
})();
