// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { defineConfig, devices } from "@playwright/test";

/** The dev server port: set E2E_PORT so two runs on one host do not share a server. */
const PORT = Number(process.env.E2E_PORT ?? 5179);

/**
 * Browser checks. The design-system suite runs against the development gallery over FakeApi; screen
 * suites that need the real API run against `docker compose up` from the glue repository.
 * Set E2E_BROWSERS (e.g. "chromium,firefox") to run a subset on a host lacking a browser's libraries.
 */
const wanted = (process.env.E2E_BROWSERS ?? "chromium,firefox,webkit").split(",");
const all = [
  { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  { name: "webkit", use: { ...devices["Desktop Safari"] } },
];

export default defineConfig({
  testDir: "e2e",
  // The CSP run's own spec needs its server (playwright.csp.config.ts), not the development one.
  testIgnore: ["csp/**"],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: all.filter((p) => wanted.includes(p.name)),
  webServer: {
    command: `node_modules/.bin/vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/ds-gallery.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
