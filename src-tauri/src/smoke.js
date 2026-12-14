(() => {
  let clicked = false;
  const timer = setInterval(() => {
    const button = document.querySelector("button");
    if (button && !clicked) {
      clicked = true;
      button.click();
    }
    if (clicked && document.querySelector('[role="status"]')?.textContent === "Local check passed") {
      clearInterval(timer);
      window.__TAURI_INTERNALS__.invoke("smoke_passed");
    }
  }, 100);
})();
