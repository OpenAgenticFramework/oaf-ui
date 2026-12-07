// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * The browser suite under the Content-Security-Policy nginx serves (oaf-ui#188):
 * `pnpm exec playwright test -c playwright.csp.config.ts`, with `E2E_BROWSERS=chromium,firefox`.
 *
 * Every spec runs against a production build (`vite build` with `OAF_CSP_E2E=1`, into `dist-csp/`)
 * previewed with `security-headers.conf`'s headers plus a `report-uri`. A screen that breaks under the
 * policy fails its own spec; a violation that breaks nothing visible is still reported, and the
 * global teardown fails the run on it (e2e/csp/teardown.ts). e2e/csp/csp.spec.ts proves the policy is
 * served and that a violation does reach the report file, in each browser.
 */
const PORT = Number(process.env.E2E_CSP_PORT ?? 5189);
const REPORTS = process.env.OAF_CSP_REPORT_FILE ?? "test-results/csp-reports.jsonl";
process.env.OAF_CSP_REPORT_FILE = REPORTS;

export default defineConfig({
  ...base,
  testIgnore: [],
  outputDir: "test-results/csp",
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  globalSetup: "./e2e/csp/setup.ts",
  globalTeardown: "./e2e/csp/teardown.ts",
  webServer: {
    command: `node_modules/.bin/vite build && node_modules/.bin/vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/ds-gallery.html`,
    env: { OAF_CSP_E2E: "1", OAF_CSP_REPORT_FILE: REPORTS },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
