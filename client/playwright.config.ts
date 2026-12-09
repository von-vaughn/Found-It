import process from "node:process";
import { defineConfig, devices } from "@playwright/test";

const PORT = 5173;
const EXTERNAL_BASE_URL = process.env.PLAYWRIGHT_BASE_URL?.trim();
const BASE_URL = EXTERNAL_BASE_URL || `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.CI ? {} : { channel: "chrome" }),
      },
    },
  ],
  ...(EXTERNAL_BASE_URL
    ? {}
    : {
        webServer: {
          command: `npm run dev -- --host 127.0.0.1 --port ${PORT}`,
          url: BASE_URL,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      }),
});
