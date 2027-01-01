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
async function checkCurves(page: Page, idle = false) {
  const profile = await page.locator(".notch").evaluate((shell, idle) => {
    const { width } = shell.getBoundingClientRect();
    const path = new Path2D(getComputedStyle(shell).clipPath.split('"')[1]);
    const context = document.createElement("canvas").getContext("2d");
    if (!context) throw Error("Canvas unavailable");
    // Adjacent pairs probe just inside and outside each bend.
    const points = idle
      ? [
          [12, 1],
          [12, 8],
          [19, 14],
          [19, 20],
          [30, 29],
          [24, 29],
        ]
      : [
          [-12, 1],
          [-12, 14],
          [-4, 6],
          [-4, 32],
        ];
    return points.map(([x, y]) => [
      context.isPointInPath(path, x, y),
      context.isPointInPath(path, width - x, y),
    ]);
  }, idle);
  expect(profile).toHaveLength(idle ? 6 : 4);
  for (const [i, sides] of profile.entries()) expect(sides).toEqual([i % 2 === 0, i % 2 === 0]);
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
  await checkCurves(page);
  await capture(page, info, "expanded");
  await button(page, "Quick Notes").click();
  await expect(page.getByText("Design ideas")).toBeVisible();
  await capture(page, info, "widget");
  await page.mouse.move(10, 400);
  await context.setOffline(true);
  for (const mode of ["idle", "compact", "drop", "activity"]) {
    await button(page, mode).click();
    await state(page, mode);
    if (mode === "idle" || mode === "compact") await checkCurves(page, mode === "idle");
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
  await expect(page.locator(".notch")).toHaveCSS("height", "402px");
  await capture(page, info, "physical-simulation");
  await page.getByLabel("Simulated display").selectOption("Windows");
  await page.setViewportSize({ width: 390, height: 680 });
  await expect(page.locator(".notch")).toHaveCSS("width", "390px");
  await capture(page, info, "windows-narrow");
});

test("slow and fast reveals stay centered and monotone in both directions", async ({
  page,
}, info) => {
  const notch = page.locator(".notch");
  await page.goto("/");
  for (const speed of [50, 180]) {
    await page.evaluate(
      (speed) =>
        localStorage.setItem(
          "notch-preview",
          JSON.stringify({ initial: "idle", hover: false, speed, intensity: 100 }),
        ),
      speed,
    );
    await page.reload();
    await state(page, "idle");
    await expect(page.locator(".idle")).toHaveAttribute("data-mood", "awake");
    if (speed === 50) await capture(page, info, "puppy");
    for (const mode of ["expanded", "idle"] as const) {
      const samples = await notch.evaluate(async (shell, mode) => {
        const sizes: number[][] = [];
        const control = [...document.querySelectorAll<HTMLButtonElement>(".states button")].find(
          (b) => b.textContent === mode,
        );
        if (!control) throw Error("Preview controls missing");
        control.click();
        for (let i = 0; i < 150; i++) {
          await new Promise(requestAnimationFrame);
          const rect = shell.getBoundingClientRect();
          const path = getComputedStyle(shell).clipPath;
          const coords = path.match(/-?[\d.]+/g)?.map(Number);
          if (!coords) throw Error("Missing notch contour");
          // The first and last points are the two ends of the top edge.
          const span = coords[0] + coords[coords.length - 2];
          if (Math.abs(span - rect.width) > 0.1)
            throw Error(`Contour drift at ${rect.width}: ${path}`);
          sizes.push([rect.width, rect.height, rect.x + rect.width / 2]);
          if (shell.getAttribute("data-phase") === mode) break;
        }
        return sizes;
      }, mode);
      await state(page, mode);
      const dir = mode === "expanded" ? 1 : -1;
      for (let i = 1; i < samples.length; i++) {
        for (const k of [0, 1])
          expect(dir * (samples[i][k] - samples[i - 1][k])).toBeGreaterThanOrEqual(-0.1);
        expect(Math.abs(samples[i][2] - 720)).toBeLessThan(1);
      }
      expect(samples.at(-1)?.slice(0, 2)).toEqual(mode === "expanded" ? [536, 370] : [174, 30]);
    }
  }
});

test("glass reverses mid-reveal, retires old faces and releases idle layers", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "notch-preview",
      JSON.stringify({ initial: "idle", hover: false, material: "liquid", speed: 180 }),
    );
  });
  await page.goto("/");
  await state(page, "idle");
  const shell = page.locator(".notch");
  const result = await shell.evaluate(async (el) => {
    const move = async (name: string) => {
      const control = [...document.querySelectorAll<HTMLButtonElement>(".states button")].find(
        (b) => b.textContent === name,
      );
      if (!control) throw Error("Missing preview control");
      control.click();
      await Promise.resolve();
    };
    // Seek the actual browser transitions. A busy CI runner might otherwise
    // miss the entire reversal between Playwright commands.
    await move("expanded");
    const animations = el.getAnimations();
    const rim = el.querySelector(".rim");
    if (!rim) throw Error("Missing material rim");
    for (const a of [...animations, ...rim.getAnimations()]) {
      a.pause();
      a.currentTime = 140;
    }
    const width = el.getBoundingClientRect().width;
    const aligned = getComputedStyle(rim).getPropertyValue("d") === getComputedStyle(el).clipPath;
    const activeFaces = el.querySelectorAll(".face:not([inert])").length;
    await move("idle");
    const reverse = el.getBoundingClientRect().width;
    return { width, reverse, aligned, activeFaces };
  });
  expect(result.width).toBeGreaterThan(174);
  expect(result.width).toBeLessThan(536);
  expect(result.aligned).toBe(true);
  expect(result.activeFaces).toBe(1);
  expect(Math.abs(result.width - result.reverse)).toBeLessThan(1);
  await state(page, "idle");
  await expect(shell.locator(".face")).toHaveCount(1);
  await expect(shell.locator(".face")).toHaveCSS("will-change", "auto");
  await expect(shell.locator(".idle")).toBeVisible();
  await expect
    .poll(() => shell.evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBe(0);
});
