import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import defaults from "../src/settings/defaults.json" with { type: "json" };

test("twelve widgets fit the smallest overlay and survive rapid switching offline", async ({
  page,
  context,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const external: string[] = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== "127.0.0.1")
      external.push(r.url());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    (settings) => localStorage.setItem("notch-preview", JSON.stringify(settings)),
    { ...defaults, panelWidth: 380, panelHeight: 250, initial: "expanded", pinned: true },
  );
  await page.goto("/");
  const notch = page.locator(".notch");
  await expect(notch).toHaveCSS("width", "380px");
  const modules = [
    "File Shelf",
    "Clipboard Manager",
    "Quick Notes",
    "Quick Launcher",
    "Focus Timer",
    "System Monitor",
    "Quick File Tools",
    "Now Playing",
    "Downloads",
    "Calendar",
    "Reminders",
    "Quick Actions",
  ];
  for (const name of modules) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator(".widget .hub")).toHaveCount(1);
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(page.locator(".widget .hub")).toBeVisible();
    expect(
      await page.locator(".widget .hub").evaluate((el) => el.scrollWidth - el.clientWidth),
      name,
    ).toBeLessThanOrEqual(1);
    await notch.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
  }
  await context.setOffline(true);
  const timing = await page.evaluate(async () => {
    const buttons = document.querySelectorAll<HTMLButtonElement>(".panel nav button");
    const frames = [];
    for (let i = 0; i < 24; i++) {
      const start = performance.now();
      buttons[i % 6].click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      frames.push(performance.now() - start);
    }
    return frames;
  });
  await expect(page.getByRole("heading", { name: "System Monitor" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(notch).toHaveAttribute("data-phase", "compact");
  await page.getByRole("button", { name: "Expand notch" }).focus();
  await page.keyboard.press("Enter");
  await expect(notch).toHaveAttribute("data-phase", "expanded");
  writeFileSync(
    info.outputPath("switch-performance.json"),
    JSON.stringify({ twoFrameLatencyMs: timing }),
  );
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
