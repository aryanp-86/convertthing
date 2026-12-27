import { defineConfig, devices } from "@playwright/test";

const PORT = 3491;
const TLS_PORT = 3492;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", testMatch: "document-conversion.spec.ts", use: { ...devices["Desktop Firefox"] } },
    {
      name: "webkit",
      testMatch: ["document-conversion.spec.ts", "layout.spec.ts"],
      use: { ...devices["Desktop Safari"], baseURL: `https://localhost:${TLS_PORT}`, ignoreHTTPSErrors: true },
    },
  ],
  webServer: [
    {
      command: `pnpm build && pnpm start --port ${PORT}`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
    {
      command: `node e2e/https-proxy.mjs ${TLS_PORT} ${PORT}`,
      url: `https://localhost:${TLS_PORT}`,
      ignoreHTTPSErrors: true,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
