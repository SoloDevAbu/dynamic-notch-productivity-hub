import { expect, test, type Page, type TestInfo } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function capture(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
}
async function state(page: Page, mode: string) {
  const notch = page.locator(".notch");
  await expect(notch).toHaveAttribute("data-mode", mode);
  await expect(notch).toHaveAttribute("data-phase", mode);
}
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
test("offline visual states and widget switching", async ({ page, context, baseURL }, info) => {
  const external: string[] = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    external.push(url.href);
    return route.abort();
  });
  await page.goto("/");
  await state(page, "expanded");
  await expect(page.getByText("Project brief.pdf")).toBeVisible();
  await page.locator(".photo").evaluate((img: HTMLImageElement) => img.decode());
  await capture(page, info, "expanded");
  await button(page, "Quick Notes").click();
  await expect(page.getByText("Design ideas")).toBeVisible();
  await capture(page, info, "widget");
  await page.mouse.move(10, 400);
  await context.setOffline(true);
  for (const mode of ["idle", "compact", "drop", "activity"]) {
    await button(page, mode).click();
    await state(page, mode);
    await capture(page, info, mode);
  }
  await expect(page.getByText("Sample transfer")).toBeVisible();
  await state(page, "idle");
  expect(external).toEqual([]);
});

test("hover, reentry, drag, pin, outside and click", async ({ page }) => {
  await page.goto("/");
  await button(page, "idle").click();
  await state(page, "idle");
  await page.mouse.move(720, 12);
  await state(page, "expanded");
  await button(page, "Pin expanded").click();
  await page.mouse.move(500, 600);
  await page.waitForTimeout(750);
  await state(page, "expanded");
  await page.keyboard.press("Escape");
  await state(page, "idle");
  await button(page, "Expand notch").click();
  await state(page, "expanded");
  await button(page, "Pin expanded").click();
  await button(page, "Desktop").click({ position: { x: 100, y: 350 } });
  await state(page, "idle");
  await page.locator(".notch").dispatchEvent("dragenter");
  await state(page, "drop");
  await page.locator(".notch").dispatchEvent("drop");
  await state(page, "idle");
  await page.mouse.move(720, 10);
  await state(page, "expanded");
  await page.mouse.move(100, 400);
  await state(page, "idle");
});
test("preferences, keyboard, persistence and scaled layouts", async ({ page }, info) => {
  await page.goto("/");
  await button(page, "Open settings").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await capture(page, info, "general");
  await button(page, "Appearance").click();
  await button(page, "#67dfb0").click();
  await page.getByRole("switch", { name: "Reduce motion" }).click();
  await page.getByLabel("Expanded width").press("End");
  await capture(page, info, "appearance");
  await button(page, "Widgets").click();
  await button(page, "Move Clipboard Manager up").click();
  await page.getByRole("switch", { name: "Enable File Shelf" }).click();
  await capture(page, info, "widgets");
  await button(page, "Close settings").click();
  await page.reload();
  await state(page, "expanded");
  await expect(page.getByRole("heading", { name: "Clipboard Manager" })).toBeVisible();
  await expect(page.locator(".notch")).toHaveCSS("width", "800px");
  await expect(page.locator(".accent")).toHaveCSS("color", "rgb(103, 223, 176)");
  await page.keyboard.press("Escape");
  await state(page, "idle");
  await page.keyboard.press("Control+Shift+Space");
  await state(page, "expanded");
  await page.getByLabel("Simulated display").selectOption("MacBook");
  await expect(page.locator(".notch")).toHaveCSS("height", "310px");
  await capture(page, info, "physical-simulation");
  await page.getByLabel("Simulated display").selectOption("Windows");
  await page.setViewportSize({ width: 390, height: 680 });
  await expect(page.locator(".notch")).toHaveCSS("width", "390px");
  await capture(page, info, "windows-narrow");
});
