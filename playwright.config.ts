import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3001",
    trace: "on-first-retry",
  },
  projects: [
    { name: "desktop-chrome", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-safari", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "node apps/api/dist/index.js",
        url: "http://127.0.0.1:3001/api/health",
        reuseExistingServer: !process.env.CI,
        env: {
          SARVAM_MODE: "demo",
          HINDSIGHT_MODE: "off",
          PORT: "3001",
          HOST: "127.0.0.1",
        },
      },
});
