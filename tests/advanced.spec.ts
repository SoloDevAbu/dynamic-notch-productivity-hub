import { test, expect, type Page } from "@playwright/test";
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
test.use({ reducedMotion: "reduce", viewport: { width: 1080, height: 760 } });
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Project brief.pdf")).toBeVisible();
});
test("build, validate and run a workflow", async ({ page: p }, info) => {
  await button(p, "Open settings").click();
  await button(p, "Workflows").click();
  await button(p, "New workflow").click();
  await p.getByLabel("Workflow name").fill("Daily review");
  await button(p, "＋ Add step").click();
  await p.getByLabel("Step 2").selectOption("zip");
  await expect(button(p, "Save workflow")).toBeDisabled();
  await p.getByLabel("Step 2").selectOption("reminder");
  await p.getByLabel("Title", { exact: true }).first().fill("Daily notes");
  await p.screenshot({ path: info.outputPath("workflow-builder.png") });
  await button(p, "Save workflow").click();
  await button(p, "Edit").first().click();
  await p.getByLabel("Global key").selectOption("2");
  await button(p, "Back").click();
  await p.reload();
  await button(p, "Quick Actions").click();
  await button(p, "Workflows").click();
  await button(p, "Run Daily review").click();
  await expect(
    p.locator(".studio").getByRole("status").filter({ hasText: "Completed" }),
  ).toBeVisible();
  await p.screenshot({ path: info.outputPath("workflow-results.png") });
  await button(p, "Quick Notes").click();
  await expect(p.getByText("Daily notes").first()).toBeVisible();
});
test("armed file workflow accepts one drop and cancels", async ({ page: p }, info) => {
  await button(p, "Quick Actions").click();
  await button(p, "Workflows").click();
  await button(p, "Drop to run").first().click();
  const dataTransfer = await p.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File(["test"], "Frame.png"));
    return d;
  });
  await p.locator(".notch").dispatchEvent("dragenter", { dataTransfer });
  await p.locator(".notch").dispatchEvent("drop", { dataTransfer });
  await expect(p.locator(".studio [role=status]")).toContainText("Resize");
  await p.screenshot({ path: info.outputPath("workflow-progress.png") });
  await button(p, "Cancel").click();
  await expect(p.locator(".studio [role=status]")).toContainText("Cancelled");
});
test("profiles preserve notes and switch by key", async ({ page: p }, info) => {
  await button(p, "Open settings").click();
  await button(p, "Profiles").click();
  await p.getByLabel("Profile name").fill("Editing");
  await button(p, "Create from current").click();
  await p.getByLabel("Global key").nth(1).selectOption("4");
  await p.getByLabel("Switch profile").selectOption("Focus");
  await expect(p.getByLabel("Switch profile")).toHaveValue("Focus");
  await p.screenshot({ path: info.outputPath("profiles.png") });
  await p.reload();
  await expect(p.locator(".panel h1")).toHaveText("Focus Timer");
  await p.keyboard.press("Control+Alt+Shift+Digit4");
  await expect(p.locator(".panel h1")).toHaveText("Calendar");
  await button(p, "Quick Actions").click();
  await p.getByLabel("Switch profile").selectOption({ label: "Editing" });
  await button(p, "Quick Notes").click();
  await expect(p.getByText("Design ideas")).toBeVisible();
});
test("theme, icon and motion preferences persist", async ({ page: p }, info) => {
  await button(p, "Open settings").click();
  await button(p, "Appearance").click();
  const sample = p.locator(".sample-shell");
  await expect(sample.locator(".idle svg")).toBeVisible();
  await expect(sample).toHaveCSS("clip-path", /^path/);
  await p.getByLabel("Collapsed width", { exact: true }).fill("202");
  await expect(sample).toHaveCSS("width", "202px");
  await button(p, "Midnight").click();
  await expect(sample).toHaveCSS("background-color", "rgb(13, 21, 42)");
  await p.getByLabel("Navigation", { exact: true }).selectOption("labels");
  await button(p, "Gentle").click();
  await p.screenshot({ path: info.outputPath("appearance.png") });
  await p.locator(".prefs").getByRole("button", { name: "Widgets", exact: true }).click();
  await p.getByLabel("Icon for File Shelf").selectOption("★");
  await p.reload();
  await expect(p.locator(".notch")).toHaveCSS("background-color", "rgb(13, 21, 42)");
  await expect(button(p, "File Shelf")).toContainText("★");
});
test("widget install from disk, explicit grants, edit and removal", async ({ page: p }, info) => {
  await button(p, "Open settings").click();
  await button(p, "Extensions").click();
  await p.getByLabel("Install widget").setInputFiles("examples/widgets/clock.json");
  await button(p, "Allow time").click();
  await button(p, "Edit").click();
  await p.getByLabel("Widget title").fill("Team time");
  await button(p, "Save widget").click();
  await p.screenshot({ path: info.outputPath("extensions.png") });
  await p.reload();
  await button(p, "Team time").click();
  await expect(p.getByText("Asia/Tokyo")).toBeVisible();
  await p.screenshot({ path: info.outputPath("world-clock.png") });
  await button(p, "Open settings").click();
  await button(p, "Extensions").click();
  await button(p, "Disable").click();
  await button(p, "Remove").click();
  await p.reload();
  await expect(button(p, "Team time")).toHaveCount(0);
});
test("portable selective export, preview, transaction and recovery", async ({ page: p }, info) => {
  await button(p, "Open settings").click();
  await button(p, "Import & export").click();
  await p.getByLabel("workflows", { exact: true }).uncheck();
  const file = p.waitForEvent("download");
  await button(p, "Export selection").click();
  const path = await (await file).path();
  const target = p.getByLabel("Import settings");
  await target.setInputFiles(path);
  await expect(button(p, "Back up & apply")).toBeVisible();
  const set = (data: unknown) =>
    target.setInputFiles({
      name: "settings.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await set({ version: 2, theme: { paint: "#fafafa" } });
  await expect(p.getByText(/Invalid configuration/)).toBeVisible();
  await set({ version: 2, theme: { paint: "#243339" } });
  await p.screenshot({ path: info.outputPath("import-preview.png") });
  await button(p, "Back up & apply").click();
  await expect(p.locator(".notch")).toHaveCSS("background-color", "rgb(36, 51, 57)");
  await button(p, "Restore pre-import settings").click();
  await expect(p.locator(".notch")).toHaveCSS("background-color", "rgb(0, 0, 0)");
});

test("focus and DND changes require approval and recover after cancellation", async ({
  page: p,
}) => {
  await button(p, "Quick Actions").click();
  await button(p, "Workflows").click();
  await button(p, "Run Deep work").click();
  await expect(button(p, "Confirm run")).toBeVisible();
  await button(p, "Cancel").click();
  await expect(p.locator(".studio [role=status]")).toContainText("Cancelled");
  await button(p, "Run Deep work").click();
  await button(p, "Confirm run").click();
  await expect(p.locator(".studio [role=status]")).toContainText("Completed");
  await button(p, "Focus Timer").click();
  await expect(button(p, "Pause")).toBeVisible();
});

test("a running timer survives a profile change and restart", async ({ page: p }) => {
  await button(p, "Focus Timer").click();
  await button(p, "Start").click();
  await expect(button(p, "Pause")).toBeVisible();
  await button(p, "Open settings").click();
  await button(p, "Profiles").click();
  await p.getByLabel("Switch profile").selectOption("Work");
  await expect(p.getByLabel("Switch profile")).toHaveValue("Work");
  await p.reload();
  await expect(p.locator(".panel h1")).toHaveText("Calendar");
  await button(p, "Focus Timer").click();
  await expect(button(p, "Pause")).toBeVisible();
  await button(p, "Pause").click();
  await expect(button(p, "Resume")).toBeVisible();
});

test("materials match the live notch, persist and reset", async ({ page: p }, info) => {
  await button(p, "Open settings").click();
  await button(p, "Appearance").click();
  const shell = p.locator(".notch");
  const preview = p.locator(".sample-shell");
  for (const [label, id] of Object.entries({
    Metallic: "metallic",
    Obsidian: "obsidian",
    "Brushed Titanium": "titanium",
    "Liquid Glass": "liquid",
    "Frosted Glass": "frosted",
    Aurora: "aurora",
  })) {
    const choice = button(p, label);
    await choice.click();
    await expect(choice).toHaveAttribute("aria-pressed", "true");
    for (const node of [shell, preview]) {
      await expect(node).toHaveAttribute("data-material", id);
      const layer = node.locator(".finish");
      await expect(layer).toBeVisible();
      expect(
        await layer.evaluate((el) => getComputedStyle(el, "::before").backgroundImage),
      ).toContain("gradient");
    }
  }
  await p.locator(".prefs").screenshot({ path: info.outputPath("materials.png") });
  await p.reload();
  await expect(shell).toHaveAttribute("data-material", "aurora");
  await button(p, "Open settings").click();
  await button(p, "Appearance").click();
  await button(p, "Reset style").click();
  await expect(shell).toHaveAttribute("data-material", "solid");
  await expect(preview.locator(".finish")).toHaveCount(0);
});
