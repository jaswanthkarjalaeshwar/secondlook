import { defineConfig } from "@playwright/test";

/** Set E2E_PORT to run two parts of the suite side by side: each gets its own server, database and build folder. */
const PORT = Number(process.env.E2E_PORT ?? 3411);
const suffix = process.env.E2E_PORT ? `-${PORT}` : "";

/**
 * End-to-end tests run against a development server with its own throwaway database
 * (.data/e2e), no API key, and the scripted provider: the same conditions as a fresh clone.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  outputDir: `test-results${suffix}`,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    // For machines that already have a Chromium and cannot download the one Playwright ships.
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  webServer: {
    command: `pnpm exec next dev --port ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: { PGLITE_DIR: `.data/e2e${suffix}`, AI_PROVIDER: "scripted", DEEPSEEK_API_KEY: "", NEXT_DIST_DIR: `.next-e2e${suffix}` },
  },
});
