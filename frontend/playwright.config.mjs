import { defineConfig, devices } from "@playwright/test";

// A disposable production bundle uses a reserved host. No live credentials or API
// URL are read, and each browser context refuses unexpected network traffic.
const app = "http://127.0.0.1:4397";
const build = "node_modules/.cache/aa-e2e/site";
export default defineConfig({
  testDir: "./tests",
  outputDir: "test-results",
  fullyParallel: true,
  workers: 2,
  retries: 0,
  timeout: 35000,
  expect: { timeout: 7000 },
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: {
    baseURL: app,
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {},
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1366, height: 850 },
      },
    },
    {
      name: "android",
      use: { ...devices["Pixel 7"], viewport: { width: 393, height: 852 } },
    },
  ],
  webServer: {
    command: `npm run build -- --outDir ${build} --emptyOutDir && npm run preview -- --host 127.0.0.1 --port 4397 --strictPort --outDir ${build}`,
    url: app,
    env: { VITE_API_URL: "https://aa-fixture.invalid/api" },
    reuseExistingServer: false,
    timeout: 120000,
  },
});
