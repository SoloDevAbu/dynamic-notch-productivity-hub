import { test, expect, type Page, type TestInfo } from "@playwright/test";
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const emit = (p: Page, detail: object) =>
  p.evaluate((d) => {
    window.dispatchEvent(new CustomEvent("live-test", { detail: d }));
  }, detail);
test.use({ viewport: { width: 1080, height: 740 } });
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("live-fixture", "test");
    localStorage.setItem(
      "notch-preview",
      JSON.stringify({ initial: "expanded", hover: false, pinned: true }),
    );
    localStorage.setItem(
      "live-prefs",
      JSON.stringify({ changes: false, media: true, downloads: true }),
    );
  });
  await page.goto("/");
  await expect(button(page, "Now Playing")).toBeVisible();
});
async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
}
test("local media, source capabilities, denied access and termination", async ({ page }, info) => {
  await button(page, "Now Playing").click();
  await expect(page.getByAltText("Album cover")).toBeVisible();
  await shot(page, info, "player");
  await button(page, "Next track").click();
  await expect(page.getByRole("heading", { name: "Afterglow" })).toBeVisible();
  await button(page, "Pause media").click();
  await expect(button(page, "Play media")).toBeVisible();
  await button(page, "Shuffle").click();
  await expect(button(page, "Shuffle")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Forward 10 seconds").click();
  await expect(page.getByLabel("Seek", { exact: true })).toHaveValue("77000");
  await page.getByLabel("Media source").selectOption("b");
  await expect(button(page, "Next track")).toHaveCount(0);
  await expect(page.getByText("Northern Sky", { exact: true })).toBeVisible();
  await emit(page, { sessions: [], issue: "Permission denied" });
  await expect(page.getByText("No active player")).toBeVisible();
  await expect(page.getByText("Permission denied")).toBeVisible();
  await shot(page, info, "permission");
});
test("multiple transfers, completion, shelf and tools handoff", async ({ page }, info) => {
  await button(page, "Downloads").click();
  await expect(page.getByText("In progress · 2")).toBeVisible();
  await shot(page, info, "downloads");
  await button(page, "Add to shelf Summit.png").click();
  await expect(page.locator(".panel h1")).toHaveText("File Shelf");
  await button(page, "Downloads").click();
  await button(page, "Process Brief.pdf").click();
  await expect(page.locator(".panel h1")).toHaveText("Quick File Tools");
  await button(page, "Downloads").click();
  await button(page, "Clear history").click();
  await expect(page.getByText("Summit.png")).toHaveCount(0);
  await emit(page, {
    active: [],
    issue: "",
    notice: { id: "downloaded", title: "Downloaded · Field recordings.zip" },
  });
  await button(page, "Collapse").click();
  await expect(page.locator(".compact")).toContainText("Downloaded");
  await shot(page, info, "completed");
});
test("persistent playback, downloads and timer under a battery event", async ({ page }, info) => {
  await button(page, "Focus Timer").click();
  await button(page, "Start").click();
  await button(page, "Collapse").click();
  await page.mouse.move(10, 600);
  await expect(button(page, "Next activity")).toBeVisible();
  for (let i = 0; i < 3; i++) {
    const face = page.locator(".compact");
    await expect(face).toBeVisible();
    if (await face.getByText("Distant Light").count())
      await expect(page.getByAltText("Album cover")).toBeVisible();
    await shot(
      page,
      info,
      await face.evaluate((el) =>
        el.classList.contains("song")
          ? "compact-media"
          : el.classList.contains("timer-mini")
            ? "compact-timer"
            : "compact-downloads",
      ),
    );
    await button(page, "Next activity").click();
  }
  await emit(page, { notice: { id: "power-warning", title: "Low battery · 15%" } });
  await expect(page.locator(".compact")).toContainText("Low battery");
  await shot(page, info, "battery");
  await button(page, "Dismiss activity").click();
  await expect(page.locator(".compact")).not.toContainText("Low battery");
});
test("integration preferences and activity priorities", async ({ page }, info) => {
  await button(page, "Open settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  for (const name of [
    "Media Controls",
    "Download Monitor",
    "Battery Activities",
    "Live Activities",
  ]) {
    await dialog.getByRole("button", { name, exact: true }).click();
    await expect(dialog.getByRole("switch").first()).toBeVisible();
    await shot(page, info, name);
  }
  await dialog.getByLabel("media priority").selectOption("5");
  await expect(dialog.getByLabel("media priority")).toHaveValue("5");
  await dialog.getByRole("switch", { name: "Do Not Disturb" }).click();
  await expect(dialog.getByRole("switch", { name: "Do Not Disturb" })).toBeChecked();
});

test("temporary playback states restore the player and release it on disable", async ({
  page,
}, info) => {
  await button(page, "Open settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("button", { name: "Media Controls" }).click();
  await dialog.getByRole("switch", { name: "Track and playback activities" }).click();
  await dialog.getByRole("button", { name: "Close settings" }).click();
  await button(page, "Now Playing").click();
  await button(page, "Next track").click();
  await expect(page.locator(".liner h2")).toHaveText("Afterglow");
  await button(page, "Collapse").click();
  await expect(page.locator(".song strong")).toContainText("Now playing");
  await shot(page, info, "track-change");
  await button(page, "Pause media").click();
  await expect(page.locator(".song strong")).toContainText("Paused");
  await shot(page, info, "paused");
  await button(page, "Play media").click();
  await expect(page.locator(".song strong")).toContainText("Resumed");
  await shot(page, info, "resumed");
  await button(page, "Dismiss activity").click();
  await expect(page.locator(".song strong")).toHaveText("Afterglow");
  await button(page, "Expand notch").focus();
  await page.keyboard.press("Enter");
  await button(page, "Open settings").click();
  await dialog.getByRole("button", { name: "Media Controls" }).click();
  await dialog.getByRole("switch", { name: "Connect media players" }).click();
  await dialog.getByRole("button", { name: "Close settings" }).click();
  await expect(button(page, "Enable media")).toBeVisible();
  await button(page, "Collapse").click();
  await expect(page.locator(".compact")).toContainText("2 downloads");
});
