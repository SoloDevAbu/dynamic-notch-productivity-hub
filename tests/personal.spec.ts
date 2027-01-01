import { test, expect, type Page, type TestInfo } from "@playwright/test";
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const field = (p: Page, name: string) => p.getByLabel(name, { exact: true });
const shot = (p: Page, info: TestInfo, name: string) =>
  p.screenshot({ path: info.outputPath(`${name}.png`), animations: "disabled" });
test.use({ viewport: { width: 1060, height: 740 } });
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() =>
    localStorage.setItem(
      "notch-preview",
      JSON.stringify({ initial: "expanded", hover: false, pinned: true }),
    ),
  );
  await page.goto("/");
});
test("edit a calendar series, validate join, convert to task and remove", async ({
  page: p,
}, info) => {
  const click = (name: string) => button(p, name).click();
  await click("Calendar");
  await click("Next date");
  await click("Previous date");
  await click("Today");
  await click("New event");
  await field(p, "Title").fill("Design review");
  await field(p, "Repeat").selectOption("WEEKLY");
  await field(p, "Location").fill("Studio 2");
  await field(p, "Meeting URL").fill("file:///bad");
  await click("Save");
  await expect(p.getByRole("alert")).toBeVisible();
  await field(p, "Meeting URL").fill("https://example.test/chat");
  await click("Save");
  await expect(button(p, "Join Design review")).toBeVisible();
  await shot(p, info, "calendar");
  await field(p, "Calendar view").selectOption("Week");
  await expect(p.locator(".month-grid button")).toHaveCount(7);
  await field(p, "Calendar view").selectOption("Day");
  await p.getByText("Design review", { exact: true }).click();
  await field(p, "Title").fill("Studio review");
  await click("Save");
  await p.getByText("Studio review", { exact: true }).click();
  await click("Create task");
  await expect(field(p, "Title")).toHaveValue("Studio review");
  await click("Save");
  await expect(field(p, "Complete Studio review")).toBeVisible();
  await click("Calendar");
  await p.getByText("Studio review", { exact: true }).click();
  await click("Delete");
  await click("Confirm delete");
  await expect(p.getByText("No events")).toBeVisible();
});
test("overdue, compact controls, snooze and history survive reload", async ({ page: p }, info) => {
  const click = (name: string) => button(p, name).click();
  await click("Reminders");
  await click("New list");
  await field(p, "List name").fill("Studio");
  await click("Add");
  await expect(field(p, "Filter list")).toHaveValue("Studio");
  await click("New reminder");
  await field(p, "Title").fill("Review sketches");
  await field(p, "Due").fill("2024-02-29T12:00");
  await field(p, "Priority").selectOption("3");
  await click("Pin task");
  await click("Save");
  await expect(field(p, "Complete Review sketches")).toBeVisible();
  await shot(p, info, "reminders");
  await click("Collapse");
  await expect(button(p, "Snooze reminder")).toBeVisible();
  await shot(p, info, "compact-task");
  await click("Snooze reminder");
  await expect(button(p, "Snooze reminder")).toHaveCount(0);
  await p.reload();
  await click("Reminders");
  await expect(p.getByText(/Snoozed/)).toBeVisible();
  await field(p, "Complete Review sketches").click();
  await expect(field(p, "Complete Review sketches")).toHaveCount(0);
  await field(p, "Task view").selectOption("completed");
  await field(p, "Reopen Review sketches").click();
  await expect(field(p, "Reopen Review sketches")).toHaveCount(0);
  await field(p, "Task view").selectOption("all");
  await click("Focus on Review sketches");
  await expect(button(p, "Pause")).toBeVisible();
});
test("next meeting compact action and explicit open", async ({ page: p }, info) => {
  const click = (name: string) => button(p, name).click();
  await click("Calendar");
  await click("New event");
  await field(p, "Title").fill("Studio call");
  await field(p, "Starts").fill("2038-02-02T11:00");
  await field(p, "Meeting URL").fill("https://example.test/room");
  await click("Save");
  await click("Collapse");
  await expect(button(p, "Join meeting")).toBeVisible();
  await shot(p, info, "compact-event");
  await click("Expand notch");
  await expect(field(p, "Title")).toHaveValue("Studio call");
});
test("keyboard grid, disabled native actions and local settings", async ({ page: p }, info) => {
  const click = (name: string) => button(p, name).click();
  await click("Quick Actions");
  await expect(button(p, "Sleep")).toBeDisabled();
  await shot(p, info, "actions");
  await button(p, "Quick note").focus();
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Enter");
  await expect(field(p, "Title")).toBeVisible();
  await click("Back");
  await click("Open settings");
  const prefs = p.locator(".prefs");
  for (const name of ["Calendar", "Reminders", "Quick Actions"]) {
    await prefs.getByRole("button", { name, exact: true }).click();
    if (name === "Calendar") await prefs.getByRole("switch", { name: "24-hour time" }).click();
    if (name === "Reminders") await field(p, "Shortcut reminder").selectOption("2");
    if (name === "Quick Actions") await click("Hide Quick note");
    await shot(p, info, `settings-${name}`);
  }
  await p.reload();
  await click("Quick Actions");
  await expect(p.locator(".action-grid")).toBeVisible();
  await expect(button(p, "Quick note")).toHaveCount(0);
  await expect(button(p, "Reminder")).toHaveAttribute("title", /Shift\+2/);

  await p.keyboard.press("Alt+Shift+Digit2");
  await expect(field(p, "Title")).toBeVisible();
});
test("a note becomes a reminder draft without changing the source", async ({ page: p }) => {
  const click = (name: string) => button(p, name).click();
  await click("Quick Notes");
  await click("More actions");
  await click("Create reminder");
  await expect(field(p, "Title")).toHaveValue("Design ideas");
  await expect(field(p, "Description")).toHaveValue(/Field notes/);
  await click("Save");
  await expect(field(p, "Complete Design ideas")).toBeVisible();
  await click("Quick Notes");
  await expect(p.getByText("Design ideas", { exact: true })).toBeVisible();
});

test("reminder picker toggles, dismisses and preserves the selected wall time", async ({
  page: p,
}, info) => {
  await button(p, "Reminders").click();
  await button(p, "New reminder").click();
  const trigger = button(p, "Choose due date");
  const popup = p.getByRole("dialog", { name: "Reminder date and time" });
  const due = field(p, "Due");
  await due.fill("2028-01-31T15:35");
  await trigger.click();
  await expect(popup).toBeVisible();
  await trigger.click();
  await expect(popup).toHaveCount(0);
  await trigger.click();
  await button(p, "Next month").click();
  await expect(button(p, "2028-02-29")).toHaveAttribute("aria-pressed", "true");
  await field(p, "Due time").fill("09:47");
  await shot(p, info, "reminder-picker");
  await button(p, "Done").click();
  await expect(due).toHaveValue("2028-02-29T09:47");
  await trigger.click();
  await p.keyboard.press("ArrowRight");
  await expect(button(p, "2028-03-01")).toHaveAttribute("aria-pressed", "true");
  await p.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(due).toHaveValue("2028-02-29T09:47");
  await trigger.click();
  await button(p, "Pin task").click();
  await expect(popup).toHaveCount(0);
  for (const name of ["Priority", "Repeat", "Task list"]) {
    await expect(field(p, name)).toHaveCSS("background-position", "calc(100% - 8px) 50%");
  }
});
