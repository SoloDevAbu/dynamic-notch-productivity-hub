import { test, expect } from "@playwright/test";
test.use({ reducedMotion: "reduce" });
test("video settings, batch job and cancellation", async ({ page }, info) => {
  await page.goto("/?studio=video");
  await page.getByRole("button", { name: "Quick File Tools", exact: true }).click();
  await page.getByLabel("Choose files", { exact: true }).click();
  await expect(page.getByText(/1920×1080/)).toBeVisible();
  await page.getByLabel("Container").selectOption("mov");
  await page.getByLabel("Height · px").selectOption("720");
  await page.getByLabel("Length · 0 to end").fill("15");
  await expect(page.getByText(/Target size/)).toBeVisible();
  await page
    .locator(".file-tools .results")
    .first()
    .evaluate((e) => (e.scrollTop = 0));
  await page.locator(".notch").screenshot({ path: info.outputPath("video.png") });
  await page.getByLabel("Run operation").click();
  await expect(page.getByText(/Video studio · running/)).toBeVisible();
  await page.locator(".notch").screenshot({path:info.outputPath("video-processing.png")});
  await page
    .getByRole("button", { name: /Cancel processing|Cancel job|^Cancel$/ })
    .first()
    .click();
  await expect(page.getByText(/Video studio · cancelled/)).toBeVisible();
});

test("audio conversion options and normalization", async ({ page }, info) => {
  await page.goto("/?studio=audio");
  await page.getByRole("button", { name: "Quick File Tools", exact: true }).click();
  await page.getByLabel("Choose files", { exact: true }).click();
  await expect(page.getByText(/48000 Hz/)).toBeVisible();
  await page.getByLabel("Audio format").selectOption("flac");
  await page.getByLabel("Channels").selectOption("1");
  await page.getByLabel("Normalize").check();
  await page.getByLabel("Gain · dB").fill("-5");
  await page.locator(".notch").screenshot({ path: info.outputPath("audio.png") });
  await page.getByLabel("Run operation").click();
  await expect(page.getByText(/Audio studio · complete/)).toBeVisible();
});
