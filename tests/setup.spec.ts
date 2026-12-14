import { test, expect } from "@playwright/test";

test("bundled UI runs locally and responds offline", async ({ page, context, baseURL }, testInfo) => {
  const external: string[] = [];
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) return route.continue();
    external.push(url.href);
    return route.abort();
  });
  await page.goto("/");
  await expect(page.getByRole("heading")).toHaveText("Dynamic Notch");
  await expect(page.getByRole("status")).toHaveText("Ready to check");
  await page.screenshot({ path: testInfo.outputPath("ready.png") });
  await context.setOffline(true);
  await page.getByRole("button", { name: "Run local check" }).click();
  await expect(page.getByRole("status")).toHaveText("Browser check passed");
  await page.screenshot({ path: testInfo.outputPath("passed.png") });
  expect(external).toEqual([]);
});
