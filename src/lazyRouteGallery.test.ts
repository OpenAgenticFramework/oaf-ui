// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { describe, expect, it, vi } from "vitest";
import { RELOAD_KEY, type ReloadDeps } from "./lazyRoute";

/** What Chromium throws when a lazy screen's chunk does not arrive. */
const failedImport = () => Promise.reject(new TypeError("Failed to fetch dynamically imported module: /assets/RunPage-C0ffee12.js"));

/** A fresh copy of the module, so the gallery's switch set in one test does not reach the next. */
async function freshModule() {
  vi.resetModules();
  return import("./lazyRoute");
}

function deps(neverReload: boolean) {
  const reload = vi.fn();
  const d: ReloadDeps = { storage: () => window.sessionStorage, reload, now: () => 1_000_000, online: () => true, neverReload: () => neverReload };
  return { d, reload };
}

describe("loadOrReload in the development gallery (oaf-ui#329)", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("with reload turned off, a failed import is rethrown as it was, nothing is recorded and nothing reloads", async () => {
    const { loadOrReload } = await freshModule();
    const { d, reload } = deps(true);
    await expect(loadOrReload(failedImport, d)).rejects.toThrow("Failed to fetch dynamically imported module: /assets/RunPage-C0ffee12.js");
    expect(reload).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(RELOAD_KEY)).toBeNull();
  });

  it("what a screen keeps for a reload is not asked for when reload is turned off", async () => {
    const { loadOrReload } = await freshModule();
    const keep = vi.fn();
    await expect(loadOrReload(failedImport, deps(true).d, keep)).rejects.toThrow();
    expect(keep).not.toHaveBeenCalled();
  });

  it("once the gallery turns it off, the page's own loader leaves the address and the document as they were", async () => {
    const { loadOrReload, neverReloadOnFailedImport } = await freshModule();
    // The gallery has put an app path in the address bar, as `?at=` does.
    window.history.replaceState(null, "", "/runs/run_1?tab=steps#step-2");
    const href = window.location.href;
    const doc = window.document;
    const marker = document.createElement("div");
    marker.id = "gallery-root";
    document.body.append(marker);
    try {
      neverReloadOnFailedImport();
      // The default dependencies: the real `location.reload`, which jsdom cannot carry out, so the
      // promise would never settle if it were called.
      const error = await loadOrReload(failedImport).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TypeError);
      expect((error as Error).message).toBe("Failed to fetch dynamically imported module: /assets/RunPage-C0ffee12.js");
      expect(window.location.href).toBe(href);
      expect(window.document).toBe(doc);
      expect(document.getElementById("gallery-root")).toBe(marker);
      expect(window.sessionStorage.getItem(RELOAD_KEY)).toBeNull();
    } finally {
      marker.remove();
      window.history.replaceState(null, "", "/");
    }
  }, 2_000);
});

describe("loadOrReload in the app (oaf-ui#126 unchanged)", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("the app never turns reload off, so a failed import still reloads once and records when", async () => {
    const { loadOrReload } = await freshModule();
    const { d, reload } = deps(false);
    void loadOrReload(failedImport, d);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(window.sessionStorage.getItem(RELOAD_KEY)).toBe("1000000");
  });

  it("dependencies without the switch (as the app's tests give) reload as before", async () => {
    const { loadOrReload } = await freshModule();
    const reload = vi.fn();
    void loadOrReload(failedImport, { storage: () => window.sessionStorage, reload, now: () => 1_000_000, online: () => true });
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });
});
