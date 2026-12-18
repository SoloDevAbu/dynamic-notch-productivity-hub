import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 75000,
  // Expose test names, locations and failures through the Checks API as well as artifacts.
  reporter: [
    ["list"],
    ["junit", { outputFile: "reports/browser.xml" }],
    ...(process.env.GITHUB_ACTIONS ? [["github"] as [string]] : []),
  ],
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 800, height: 560 },
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "pnpm preview --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
  },
});
