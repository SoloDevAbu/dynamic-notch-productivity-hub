import { test, expect, type Page, type TestInfo } from "@playwright/test";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function shot(page: Page, info: TestInfo, name: string) {
  await expect(page.locator(".notch")).not.toHaveAttribute("data-phase", "transitioning");
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
}
test.use({ viewport: { width: 1080, height: 740 } });
const external = new WeakMap<Page, string[]>();
test.afterEach(async ({ page }) => {
  expect(external.get(page)).toEqual([]);
});
test.beforeEach(async ({ page, baseURL }) => {
  const blocked: string[] = [];
  external.set(page, blocked);
  await page.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    if (origin === baseURL) return route.continue();
    blocked.push(origin);
    return route.abort();
  });
  await page.goto("/");
  await expect(page.getByText("Project brief.pdf")).toBeVisible();
});
test("keyboard launcher, fuzzy ranking, context menu, validation and persistence", async ({
  page,
}, info) => {
  await page.keyboard.press("Control+Alt+Space");
  const search = page.getByLabel("Search launcher");
  await expect(search).toBeFocused();
  await expect(page.getByText("Calculator", { exact: true })).toBeVisible();
  await shot(page, info, "launcher");
  await search.press("ArrowDown");
  await expect(page.locator(".launch-entry[data-selected=true]")).toContainText("Text Editor");
  await search.fill("clculator");
  await expect(page.locator(".launch-entry").first()).toContainText("Calculator");
  await search.fill("Maps");
  await search.press("Enter");
  await expect(page.getByText("Preview launch")).toBeVisible();
  await search.fill("");
  await expect(page.locator(".launch-entry").nth(2)).toContainText("Maps");
  await button(page, "Favourite Maps").click();
  await page.getByText("Maps", { exact: true }).click({ button: "right" });
  await button(page, "Pin").click();
  await expect(page.locator(".launch-entry").nth(1)).toContainText("Maps");
  await button(page, "Add shortcut").click();
  await page.getByLabel("Shortcut name").fill("Docs");
  await page.getByLabel("Website address").fill("file:///tmp/private");
  await button(page, "Save website").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("Website address").fill("https://example.test");
  await button(page, "Save website").click();
  await expect(button(page, "Unfavourite Docs")).toBeVisible();
  await page.reload();
  await button(page, "Quick Launcher").click();
  await search.fill("Docs");
  await expect(button(page, "Unfavourite Docs")).toBeVisible();
  await search.fill("Archive Utility");
  await expect(page.getByText("Unavailable", { exact: true })).toBeVisible();
  await search.press("Escape");
  await expect(search).toHaveCount(0);
});
test("timer runs across widgets, pauses in compact mode and recovers on reload", async ({
  page,
}, info) => {
  await button(page, "Focus Timer").click();
  await expect(page.getByRole("timer")).toHaveText("25:00");
  await shot(page, info, "pomodoro");
  await button(page, "Start").click();
  await button(page, "Quick Notes").click();
  await button(page, "Collapse").click();
  await expect(page.locator(".timer-mini")).toContainText("Pomodoro");
  await page.locator(".timer-mini button").click();
  await page.mouse.move(20, 600);
  await expect(button(page, "Resume")).toBeVisible();
  await shot(page, info, "timer-compact");
  await page.reload();
  await button(page, "Focus Timer").click();
  await button(page, "Resume").click();
  await page.keyboard.press("Control+Alt+t");
  await expect(button(page, "Resume")).toBeVisible();
  await button(page, "Reset").click();
  await button(page, "Skip phase").click();
  await expect(page.getByText("Short break")).toBeVisible();
  await button(page, "Countdown").click();
  await button(page, "10m").click();
  await expect(page.getByRole("timer")).toHaveText("10:00");
  await shot(page, info, "countdown");
  await page.getByLabel("Custom seconds").fill("3");
  await button(page, "Set").click();
  await expect(page.getByRole("timer")).toHaveText("00:03");
  await button(page, "Start").click();
  await button(page, "Collapse").click();
  await page.mouse.move(20, 600);
  await expect(page.locator(".compact")).toContainText("Countdown finished", { timeout: 8000 });
  await expect(page.locator(".compact")).toHaveCount(1);
  await expect(page.locator(".compact strong")).toHaveCSS("opacity", "1");
  await expect(page.locator(".face:has(.compact)")).toHaveCSS("opacity", "1");
  await shot(page, info, "completion");
  await expect(page.locator(".notch")).toHaveAttribute("data-mode", "activity", { timeout: 500 });
  await button(page, "expanded").click();
  await button(page, "Stopwatch").click();
  await button(page, "Start").click();
  await button(page, "Lap").click();
  await expect(page.getByText("Lap 1", { exact: false })).toBeVisible();
  await button(page, "Pause").click();
  await shot(page, info, "stopwatch");
  await button(page, "Reset").click();
  await expect(page.getByRole("timer")).toHaveText("00:00");
});
test("live monitor details, compact metrics, settings and shortcut persistence", async ({
  page,
}, info) => {
  await button(page, "System Monitor").click();
  await expect(page.locator(".metric[data-key=cpu] polyline")).toBeVisible({ timeout: 8000 });
  await shot(page, info, "system-monitor");
  await page.locator(".metric[data-key=cpu] button").click();
  await expect(page.getByText(/Simulated processor/)).toBeVisible();
  await button(page, "Collapse").click();
  await page.mouse.move(20, 600);
  await expect(page.locator(".metric-mini")).toContainText("RAM");
  await shot(page, info, "system-compact");
  await button(page, "expanded").click();
  await button(page, "Open settings").click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  const go = async (name: string) => {
    await settings.getByRole("button", { name, exact: true }).click();
  };
  await go("System Monitor");
  await settings.getByLabel("GPU", { exact: true }).first().click();
  await expect(settings.getByLabel("GPU", { exact: true }).first()).toBeChecked();
  await settings.getByLabel("High CPU", { exact: true }).click();
  await expect(settings.getByLabel("High CPU", { exact: true })).toBeChecked();
  await shot(page, info, "settings-monitor");
  await go("Focus Timer");
  const minutes = settings.getByLabel("Focus minutes");
  await minutes.fill("35");
  await minutes.press("Enter");
  await settings.getByLabel("Auto-start breaks").click();
  await shot(page, info, "settings-focus");
  await go("Quick Launcher");
  await settings.getByLabel("Global shortcut").selectOption("Alt+Shift+L");
  await expect(settings.getByLabel("Search launcher")).toBeVisible();
  await shot(page, info, "settings-launcher");
  await page.reload();
  await expect(page.getByText("Project brief.pdf")).toBeVisible();
  await page.keyboard.press("Alt+Shift+l");
  await expect(page.getByLabel("Search launcher")).toBeFocused();
  await button(page, "Focus Timer").click();
  await expect(page.getByRole("timer")).toHaveText("35:00");
  await button(page, "System Monitor").click();
  await expect(page.locator(".metric[data-key=gpu]")).toContainText("Unavailable");
});
