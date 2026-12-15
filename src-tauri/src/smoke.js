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
      await window.__TAURI_INTERNALS__.invoke("smoke_passed");
    }
  }, 100);
})();
