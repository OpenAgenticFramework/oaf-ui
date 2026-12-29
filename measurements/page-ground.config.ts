// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The page ground measurement (page-ground-perf.spec.ts), kept out of the browser suite like the canvas one. It measures
 * the production build of the harness (`measurements/vite.config.ts`); MEASURE_PORT picks the preview port, and an
 * already running preview on that port is reused.
 *   pnpm exec playwright test --config measurements/page-ground.config.ts --project=webkit
 */
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.MEASURE_PORT ?? 5180);

export default defineConfig({
  testDir: ".",
  testMatch: "page-ground-perf.spec.ts",
  retries: 0,
  workers: 1,
  fullyParallel: false,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: `node_modules/.bin/vite build --config measurements/vite.config.ts && node_modules/.bin/vite preview --config measurements/vite.config.ts --port ${PORT}`,
    url: `http://localhost:${PORT}/ds-gallery.html`,
    cwd: "..",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
