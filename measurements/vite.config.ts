// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A production build of the development harness, for the canvas measurement: the app ships a
 * production React, and a development build's checks would be measured instead of the canvas.
 * Never deployed; written under node_modules so nothing picks it up.
 */
import { defineConfig, mergeConfig } from "vite";
import base from "../vite.config";

export default mergeConfig(
  base,
  defineConfig({
    root: new URL("..", import.meta.url).pathname,
    build: { outDir: "node_modules/.measure-dist", emptyOutDir: true, manifest: false, rollupOptions: { input: "ds-gallery.html" } },
    preview: { port: 5180, strictPort: true },
  }),
);
