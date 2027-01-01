import { test, expect, type Page, type TestInfo } from "@playwright/test";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function capture(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
}
test.use({ viewport: { width: 1080, height: 740 } });
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Project brief.pdf")).toBeVisible();
});
test("multi-drop, deduplication, search, pin, grid and removal", async ({ page }, info) => {
  const notch = page.locator(".notch");
  const files = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    for (const name of ["Atlas.txt", "Journal.md", "Atlas.txt"])
      dt.items.add(new File(["abc"], name));
    return dt;
  });
  await notch.dispatchEvent("dragenter", { dataTransfer: files });
  await expect(page.getByText("Add to File Shelf")).toBeVisible();
  await notch.dispatchEvent("drop", { dataTransfer: files });
  await expect(page.getByText("2 files added")).toBeVisible();
  await capture(page, info, "files-added");
  await expect(page.getByText("5 items")).toBeVisible();
  await button(page, "Pin Atlas.txt").click();
  await button(page, "Grid view").click();
  await expect(page.locator(".cards")).toBeVisible();
  const pinBounds = await button(page, "Unpin Atlas.txt").boundingBox();
  expect(pinBounds?.width).toBeLessThan(40);
  await capture(page, info, "grid");
  await page.reload();
  await expect(button(page, "Unpin Atlas.txt")).toBeVisible();
  await page.getByLabel("Search files").fill("atlas");
  await expect(page.locator(".entry")).toHaveCount(1);
  await page.getByText("Atlas.txt").click({ button: "right" });
  await button(page, "Remove").click();
  await expect(page.getByText("No matching files")).toBeVisible();
});
test("clipboard consent, history, keyboard, filters, pause and deletion", async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const paste = (text: string) =>
    page.evaluate((text) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt }));
    }, text);
  await button(page, "Clipboard Manager").click();
  await expect(page.getByText("Clipboard recording is off")).toBeVisible();
  await paste("before consent");
  await button(page, "Recording settings").click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  for (const name of ["File Shelf", "Quick Notes", "Storage", "Clipboard"]) {
    await settings.getByRole("button", { name, exact: true }).click();
    await expect(settings.getByRole("heading", { name, exact: true })).toBeVisible();
    await capture(page, info, `settings-${name.replace(" ", "-")}`);
  }
  await settings.getByRole("switch", { name: "Record clipboard" }).click();
  await expect(settings.getByRole("switch", { name: "Pause recording" })).toBeVisible();
  await button(page, "Close settings").click();
  await button(page, "expanded").click();
  await expect(button(page, "Pause")).toBeVisible();
  await paste("A short field guide");
  await paste("A short field guide");
  await paste("https://example.test/maps");
  await paste("password: sample");
  await paste("const distance = 420");
  await expect(page.getByText("3 saved")).toBeVisible();
  await button(page, "Pin A short field guide").click();
  await expect(page.getByText("Pinned", { exact: true })).toBeVisible();
  await capture(page, info, "clipboard");
  await button(page, "Pause").click();
  await expect(button(page, "Resume")).toBeVisible();
  await paste("while paused");
  await button(page, "Resume").click();
  await expect(button(page, "Pause")).toBeVisible();
  await paste("Back again");
  await expect(page.getByText("4 saved")).toBeVisible();
  const entries = page.locator(".primary");
  await entries.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(entries.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Copied", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Back again");
  await capture(page, info, "copied");
  await page.getByLabel("Filter history").selectOption("url");
  await expect(entries).toHaveCount(1);
  await button(page, "More actions").click();
  const menu = page.getByRole("dialog");
  await expect(menu).toHaveAttribute("data-placement", "actions");
  const bounds = await menu.boundingBox();
  const overlay = await page.locator(".notch").boundingBox();
  if (!bounds || !overlay) throw new Error("Missing clipboard geometry");
  expect(Math.abs(bounds.x + bounds.width / 2 - overlay.x - overlay.width / 2)).toBeLessThan(2);
  expect(bounds.height).toBeLessThan(overlay.height - 40);
  await capture(page, info, "clipboard-actions");
  await page.mouse.click(overlay.x + 30, overlay.y + 60);
  await expect(menu).toHaveCount(0);
  await button(page, "More actions").click();
  await button(page, "Remove").click();
  await expect(page.getByText("No matching copies")).toBeVisible();
  await page.getByLabel("Filter history").selectOption("");
  await button(page, "Clear unpinned").click();
  await button(page, "Confirm clear").click();
  await expect(page.getByText("1 saved")).toBeVisible();
  await button(page, "Open settings").click();
  await settings.getByRole("button", { name: "Clipboard", exact: true }).click();
  await button(page, "Clear all history").click();
  await expect(
    page.getByText("Permanently delete all history, including pinned items?"),
  ).toBeVisible();
  await button(page, "Confirm clear").click();
  await button(page, "Close settings").click();
  await button(page, "expanded").click();
  await expect(page.getByText("0 saved")).toBeVisible();
});
test("notes autosave, markdown safety, export, persistence and shortcut", async ({
  page,
}, info) => {
  await button(page, "Quick Notes").click();
  await button(page, "New note").click();
  await page.getByLabel("Note title").fill("Trail journal");
  const body = page.getByLabel("Note body");
  await body.fill("# Saturday\n\nPack **water** and a raincoat.\n\n- [x] Check the route");
  await page.mouse.move(30, 600);
  await page.waitForTimeout(800);
  await expect(button(page, "Saved")).toBeVisible();
  await capture(page, info, "editor");
  await button(page, "Markdown preview").click();
  await expect(page.getByRole("heading", { name: "Saturday" })).toBeVisible();
  await capture(page, info, "markdown");
  await button(page, "Edit").click();
  await body.fill("![Private](https://example.test/tracker) **water**");
  await button(page, "Markdown preview").click();
  await expect(page.locator(".markdown strong")).toHaveText("water");
  await expect(page.locator(".markdown img")).toHaveCount(0);
  const download = page.waitForEvent("download");
  await button(page, "Export Markdown").click();
  expect((await download).suggestedFilename()).toMatch(/\.md$/);
  await button(page, "All notes").click();
  await expect(page.getByText("Note saved")).toBeVisible();
  await button(page, "Pin Trail journal").click();
  await expect(button(page, "Unpin Trail journal")).toBeVisible();
  await capture(page, info, "notes");
  await page.reload();
  await button(page, "Quick Notes").click();
  await page.getByLabel("Search notes").fill("water");
  await expect(page.locator(".entry")).toHaveCount(1);
  await button(page, "More actions").click();
  await button(page, "Duplicate").click();
  await expect(page.getByLabel("Note title")).toHaveValue("Trail journal copy");
  await button(page, "All notes").click();
  await page.getByText("Trail journal copy").click({ button: "right" });
  await button(page, "Delete note").click();
  await button(page, "Confirm removal").click();
  await expect(page.getByText("Trail journal copy")).toHaveCount(0);
  await page.keyboard.press("Control+Alt+n");
  await expect(body).toBeFocused();
});

test("hover reveals a stable shelf and the centered actions dismiss on backdrop and Escape", async ({
  page,
}, info) => {
  const notch = page.locator(".notch");
  await button(page, "idle").click();
  await expect(notch).toHaveAttribute("data-phase", "idle");
  await page.mouse.move(540, 10);
  await expect(notch).toHaveAttribute("data-mode", "expanded");
  const sizes = await notch.evaluate(async (element) => {
    const samples = [];
    for (let n = 0; n < 18; n++) {
      const panel = element.querySelector(".panel");
      if (panel) samples.push([panel.clientWidth, panel.clientHeight].join("x"));
      await new Promise(requestAnimationFrame);
    }
    return [...new Set(samples)];
  });
  expect(sizes).toEqual(["536x370"]);
  await expect(notch).toHaveAttribute("data-phase", "expanded");
  await button(page, "More actions").first().click();
  const menu = page.getByRole("dialog");
  await expect(menu).toBeVisible();
  const bounds = await menu.boundingBox();
  const panel = await notch.boundingBox();
  if (!bounds || !panel) throw new Error("Missing shelf geometry");
  expect(Math.abs(bounds.x + bounds.width / 2 - panel.x - panel.width / 2)).toBeLessThan(2);
  expect(Math.abs(bounds.y + bounds.height / 2 - panel.y - panel.height / 2)).toBeLessThan(2);
  const last = await menu.getByText("Remove", { exact: true }).boundingBox();
  if (!last) throw new Error("Missing shelf actions");
  expect(bounds.y + bounds.height - last.y - last.height).toBeLessThan(16);
  // Measure the rendered columns. Browsers serialize start alignment differently.
  const columns = await menu.locator(":scope > button").evaluateAll((rows) =>
    rows.map((row) => {
      const icon = row.querySelector("svg");
      if (!icon) throw new Error("Missing action icon");
      const label = document.createRange();
      label.selectNodeContents(row);
      label.setStartAfter(icon);
      return { icon: icon.getBoundingClientRect().left, text: label.getBoundingClientRect().left };
    }),
  );
  expect(columns.length).toBeGreaterThan(2);
  for (const column of columns) {
    expect(column.icon - bounds.x).toBeLessThan(30);
    expect(column.text).toBeGreaterThan(column.icon);
    expect(Math.abs(column.icon - columns[0].icon)).toBeLessThan(1);
    expect(Math.abs(column.text - columns[0].text)).toBeLessThan(1);
  }
  await notch.screenshot({ path: info.outputPath("shelf-actions.png") });
  await page.mouse.click(panel.x + 25, panel.y + 60);
  await expect(menu).toHaveCount(0);
  await expect(notch).toHaveAttribute("data-mode", "expanded");
  await page.getByText("Project brief.pdf").click({ button: "right" });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(notch).toHaveAttribute("data-mode", "expanded");
});

test("drop onto collapsed notch, open Video studio and read the offline guide", async ({
  page,
}, info) => {
  const notch = page.locator(".notch");
  await button(page, "idle").click();
  await expect(notch).toHaveAttribute("data-phase", "idle");
  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["sample"], "Sample clip.mp4", { type: "video/mp4" }));
    return data;
  });
  await page.mouse.move(540, 10);
  await notch.dispatchEvent("dragover", { dataTransfer });
  await expect(notch).toHaveAttribute("data-mode", "drop");
  await notch.dispatchEvent("drop", { dataTransfer });
  await expect(notch).toHaveAttribute("data-mode", "expanded");
  await page.getByText("Sample clip.mp4", { exact: true }).click({ button: "right" });
  await page.getByRole("dialog").getByText("Quick File Tools").click();
  const op = page.getByRole("combobox", { name: "Operation" });
  await expect(op).toHaveValue("video");
  for (const name of ["Operation", "Container", "Quality"]) {
    const select = page.getByRole("combobox", { name, exact: true });
    const row = select.locator("..");
    await row.click({ position: { x: 10, y: 12 } });
    await expect(select).not.toBeFocused();
    await expect(select).toHaveCSS("background-position", "calc(100% - 8px) 50%");
  }
  await page.getByLabel("Container").selectOption("mov");
  await notch.screenshot({ path: info.outputPath("shelf-video.png") });
  await button(page, "See installation guide").click();
  const guide = page.getByRole("dialog", { name: "Install the offline Media Kit" });
  await expect(guide).toContainText("ffprobe.exe");
  await expect(guide).toContainText("/Library/Application Support/Dynamic Notch Media/bin");
  await notch.screenshot({ path: info.outputPath("media-kit-guide.png") });
  await button(page, "Close menu").click();
  await expect(page.getByLabel("Container")).toHaveValue("mov");
});
