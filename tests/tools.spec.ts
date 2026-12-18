import { expect, test, type Page, type TestInfo } from "@playwright/test";
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
async function shot(p: Page, info: TestInfo, name: string) {
  await p
    .locator(".notch")
    .screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
}
test.use({ viewport: { width: 1080, height: 760 }, reducedMotion: "reduce" });
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Project brief.pdf")).toBeVisible();
});
test("Contextual tools, batch order and background processing offline", async ({
  page,
  context,
}, info) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== "127.0.0.1")
      external.push(r.url());
  });
  await button(page, "Quick Notes").click();
  await expect(page.getByText("Design ideas")).toBeVisible();
  await button(page, "File Shelf").click();
  await expect(page.getByText("Project brief.pdf")).toBeVisible();
  const files = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    for (const name of ["Mesa.png", "東京.jpg"]) dt.items.add(new File(["sample"], name));
    return dt;
  });
  const notch = page.locator(".notch");
  await notch.dispatchEvent("dragenter", { dataTransfer: files });
  await notch.dispatchEvent("drop", { dataTransfer: files });
  await page.getByRole("button", { name: /File tools · 2 selected.*Resize or convert/ }).click();
  const op = page.getByLabel("Operation", { exact: true });
  await expect(op).toHaveValue("convert");
  await context.setOffline(true);
  await button(page, "Manage inputs").click();
  await button(page, "Move up").last().click();
  await expect(page.locator(".file-tools strong").first()).toHaveText("東京.jpg");
  await button(page, "Back").click();
  for (const action of ["convert", "compress", "strip", "imagePdf", "resize"]) {
    await op.selectOption(action);
    await expect(page.getByText(/Orientation/).first()).toBeVisible();
    await shot(page, info, action);
  }
  await page.getByLabel("Resize mode").selectOption("percent");
  await page.getByLabel("Scale percent").fill("75");
  await button(page, "Run operation").click();
  await expect(page.getByText(/Resize · running/)).toBeVisible();
  await expect(page.locator("progress")).not.toHaveAttribute("value", "0");
  await shot(page, info, "processing");
  await button(page, "Quick Notes").click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("2 processed").first()).toBeVisible();
  await shot(page, info, "completion");
  await notch.click();
  await expect(page.getByText("Resize · complete")).toBeVisible();
  await expect(button(page, "Open output")).toHaveCount(2);
  await shot(page, info, "outputs");
  expect(external).toEqual([]);
});
test("ZIP selection, cancellation, PDF ranges and folders", async ({ page }, info) => {
  await button(page, "Quick File Tools").click();
  await expect(button(page, "Choose files")).toBeEnabled();
  await shot(page, info, "home");
  async function shelf(title: string) {
    await button(page, "From shelf").click();
    await page.getByText(title, { exact: true }).click();
    await button(page, "Use selection").click();
  }
  await shelf("Assets.zip");
  await page.getByLabel("Alpine.jpg").check();
  await expect(page.getByText(/1 selected/)).toBeVisible();
  await shot(page, info, "extract");
  await button(page, "Run operation").click();
  await button(page, "Cancel").click();
  await expect(button(page, "Retry")).toBeVisible();
  await shot(page, info, "cancelled");
  await button(page, "New operation").click();
  await shelf("Project brief.pdf");
  await expect(page.getByText("12 pages")).toBeVisible();
  await page.getByLabel("Split interval").fill("0");
  await page.getByLabel("Pages", { exact: true }).fill("1-4,5-12");
  await shot(page, info, "split");
  await page.getByLabel("Operation", { exact: true }).selectOption("rotate");
  await shot(page, info, "rotate");
  await button(page, "Back").click();
  await button(page, "Choose folders").click();
  await expect(page.getByLabel("Operation", { exact: true })).toHaveValue("zip");
  await shot(page, info, "zip");
});
test("File tool defaults persist", async ({ page }, info) => {
  for (const pass of [1, 2]) {
    await button(page, "Open settings").click();
    const dialog = page.getByRole("dialog", { name: "Settings" });
    await dialog.getByRole("button", { name: "Quick File Tools", exact: true }).click();
    const format = dialog.getByLabel("Output format");
    if (pass === 1) {
      await format.selectOption("jpeg");
      await dialog.getByLabel("Parallel jobs").fill("2");
      await page.screenshot({ path: info.outputPath("tool-settings.png") });
      await page.reload();
    } else {
      await expect(format).toHaveValue("jpeg");
      await expect(dialog.getByLabel("Parallel jobs")).toHaveValue("2");
    }
  }
});

test("Drop PDFs onto the tools widget and inspect merge order", async ({ page }, info) => {
  await button(page, "Quick File Tools").click();
  await expect(button(page, "Choose files")).toBeEnabled();
  const files = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    for (const name of ["Chapter.pdf", "Appendix.pdf"]) dt.items.add(new File(["sample"], name));
    return dt;
  });
  const notch = page.locator(".notch");
  await notch.dispatchEvent("dragenter", { dataTransfer: files });
  await notch.dispatchEvent("drop", { dataTransfer: files });
  const op = page.getByLabel("Operation", { exact: true });
  await expect(op).toHaveValue("merge");
  await button(page, "Manage inputs").click();
  await expect(page.getByText("12 pages")).toHaveCount(2);
  await button(page, "Move down").first().click();
  await expect(page.locator(".file-tools strong").first()).toHaveText("Appendix.pdf");
  await shot(page, info, "merge-order");
  await button(page, "Back").click();
  for (const name of ["merge", "reorder", "pages", "remove", "optimize", "gzip"]) {
    await op.selectOption(name);
    await shot(page, info, name);
  }
});
