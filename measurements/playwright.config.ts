// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The canvas measurement (oaf-ui#26), kept out of the browser suite: it runs for a minute and records
 * numbers rather than passing or failing on a machine's speed. Run it on a quiet host:
 *   pnpm exec playwright test --config measurements/playwright.config.ts
 * It measures a production build of the harness (`measurements/vite.config.ts`), since that is what
 * ships; `MEASURE_DEV=1` measures the development server instead.
 */
import { defineConfig, devices } from "@playwright/test";
import base from "../playwright.config";

const dev = process.env.MEASURE_DEV === "1";

export default defineConfig({
  ...base,
  testDir: ".",
  retries: 0,
  workers: 1,
  fullyParallel: false,
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  timeout: 180_000,
  reporter: "list",
  use: dev ? base.use : { ...base.use, baseURL: "http://localhost:5180" },
  // Both servers run from the repository root, as the browser suite's does.
  webServer: dev
    ? { ...(base.webServer as { command: string; url: string }), cwd: ".." }
    : {
        command: "node_modules/.bin/vite build --config measurements/vite.config.ts && node_modules/.bin/vite preview --config measurements/vite.config.ts",
        url: "http://localhost:5180/ds-gallery.html",
        cwd: "..",
        reuseExistingServer: false,
        timeout: 180_000,
      },
});
