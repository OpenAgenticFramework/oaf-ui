// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cspPreview } from "./e2e/csp/server.ts";

// The browser suite's CSP run (oaf-ui#188, playwright.csp.config.ts): a production build that also
// carries the development gallery the specs drive, into its own folder so the shipped `dist/` never
// holds it, previewed with nginx's security headers.
const cspE2e = process.env.OAF_CSP_E2E === "1";

export default defineConfig({
  // The commit the bundle is built from, for Platform health's Versions (contract M17, 2026-12-10).
  // The image build passes it as BUILD_COMMIT; a local build says "dev", which the screen shows as
  // not reported rather than as a commit.
  define: { __OAF_UI_COMMIT__: JSON.stringify(process.env.BUILD_COMMIT || "dev") },
  plugins: [react(), tailwindcss(), ...(cspE2e ? [cspPreview(process.env.OAF_CSP_REPORT_FILE ?? "test-results/csp-reports.jsonl")] : [])],
  // scripts/bundle-size.ts reads the manifest to find what the first load fetches.
  build: {
    manifest: true,
    ...(cspE2e ? { outDir: "dist-csp", rollupOptions: { input: { index: "index.html", gallery: "ds-gallery.html" } } } : {}),
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    exclude: [...configDefaults.exclude, "e2e/**", "measurements/**"],
    // The CI runners share one host, several jobs at a time: a worker per core there starves every
    // test of CPU and the 5 s default is spent waiting, not testing. Fewer workers and a wider budget
    // in CI only; a developer machine keeps the defaults, so a slow test still shows up locally.
    ...(process.env.CI ? { maxWorkers: 4, testTimeout: 15_000 } : {}),
  },
});
