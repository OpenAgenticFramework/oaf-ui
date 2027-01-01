// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { availableParallelism } from "node:os";
import { cspPreview } from "./e2e/csp/server.ts";
import { testLimits } from "./scripts/test-limits.ts";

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
    ...(cspE2e ? { outDir: "dist-csp" } : {}),
    rolldownOptions: {
      ...(cspE2e ? { input: { index: "index.html", gallery: "ds-gallery.html", activity: "feedback-activity.html" } } : {}),
      // What the first load imports statically (Rolldown's `$initial` tag) goes into two chunks, the
      // libraries and the app, instead of the fifty-odd small shared chunks automatic splitting made:
      // each small chunk paid its own gzip header and import glue, and nothing shared a dictionary.
      // Measured 21 Dec 2026: initial JavaScript 298.3 KB gzip in 54 chunks to 277.1 KB in 3 (one
      // chunk would be 275.9 KB; the libraries stay apart so a release that changes only app code
      // keeps them cached). Lazy screens keep automatic splitting. The entry modules stay out of the
      // app chunk: with the CSP run's second page in the build, both entries would land in one shared
      // chunk and each page would start both.
      output: {
        codeSplitting: {
          groups: [
            { name: "vendor", test: /[\\/]node_modules[\\/]/, tags: ["$initial"], priority: 2 },
            { name: "initial", test: (id) => !/\.html$|[\\/]src[\\/](main\.tsx|dev[\\/])/.test(id), tags: ["$initial"], priority: 1 },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    exclude: [...configDefaults.exclude, "e2e/**", "measurements/**"],
    // The 5 s default is spent waiting for a core, not testing, when the workers fill the free cores:
    // a fixed cap and a wider budget in CI (shared host), a 15 s budget on small machines and a cap of
    // CI's 4 workers on big ones locally. scripts/test-limits.ts has the rule (oaf-ui#12).
    ...testLimits(Boolean(process.env.CI), availableParallelism()),
  },
});
