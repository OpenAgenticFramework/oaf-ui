// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { describe, expect, it, vi } from "vitest";
import { loadOrReload, RELOAD_KEY, RELOAD_WINDOW_MS, type ReloadDeps } from "./lazyRoute";

/** What Chromium throws when the server answers a chunk request with `index.html` (oaf-ui#126). */
const missingChunk = () => Promise.reject(new TypeError("Failed to fetch dynamically imported module: /assets/WorkflowBuilder-BiWYjLl7.js"));

function deps(at = 1_000_000, storage: Storage = window.sessionStorage, online = true) {
  const reload = vi.fn();
  const d: ReloadDeps & { clock: number } = { clock: at, storage: () => storage, reload, now: () => d.clock, online: () => online };
  return { d, reload };
}

describe("loadOrReload (oaf-ui#126)", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("a chunk that loads is returned, and nothing reloads", async () => {
    const { d, reload } = deps();
    await expect(loadOrReload(() => Promise.resolve({ default: "screen" }), d)).resolves.toEqual({ default: "screen" });
    expect(reload).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(RELOAD_KEY)).toBeNull();
  });

  it("a chunk the new build removed reloads the page once, and records when", async () => {
    const { d, reload } = deps();
    let settled = false;
    void loadOrReload(missingChunk, d).then(
      () => (settled = true),
      () => (settled = true),
    );
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(window.sessionStorage.getItem(RELOAD_KEY)).toBe(String(d.clock));
    // The page is going away: the error boundary must not draw in the meantime.
    await new Promise((r) => setTimeout(r, 0));
    expect(settled).toBe(false);
  });

  it("what a screen keeps for the reload is kept once, before the page goes away", async () => {
    const { d, reload } = deps();
    const keep = vi.fn(() => expect(reload).not.toHaveBeenCalled());
    void loadOrReload(missingChunk, d, keep);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(keep).toHaveBeenCalledTimes(1);
  });

  it("nothing is kept when the page is not reloaded: loaded, offline, or failed again", async () => {
    const keep = vi.fn();
    await loadOrReload(() => Promise.resolve("screen"), deps().d, keep);
    await expect(loadOrReload(missingChunk, deps(1_000_000, window.sessionStorage, false).d, keep)).rejects.toThrow();
    const { d } = deps();
    window.sessionStorage.setItem(RELOAD_KEY, String(d.clock - 1));
    await expect(loadOrReload(missingChunk, d, keep)).rejects.toThrow();
    expect(keep).not.toHaveBeenCalled();
  });

  it("a second failure soon after the reload is shown, not reloaded again (no loop)", async () => {
    const { d, reload } = deps();
    window.sessionStorage.setItem(RELOAD_KEY, String(d.clock - RELOAD_WINDOW_MS + 1));
    await expect(loadOrReload(missingChunk, d)).rejects.toThrow("Failed to fetch dynamically imported module");
    expect(reload).not.toHaveBeenCalled();
  });

  it("a failure long after the last reload (the next upgrade) reloads again", async () => {
    const { d, reload } = deps();
    window.sessionStorage.setItem(RELOAD_KEY, String(d.clock - RELOAD_WINDOW_MS));
    void loadOrReload(missingChunk, d);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it("with storage blocked there is no way to tell a loop, so the error is shown", async () => {
    const blocked = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    } as unknown as Storage;
    const { d, reload } = deps(1_000_000, blocked);
    await expect(loadOrReload(missingChunk, d)).rejects.toThrow("Failed to fetch dynamically imported module");
    expect(reload).not.toHaveBeenCalled();
  });

  it("offline, the error is shown in the app rather than reloading onto the browser's offline page", async () => {
    const { d, reload } = deps(1_000_000, window.sessionStorage, false);
    await expect(loadOrReload(missingChunk, d)).rejects.toThrow("Failed to fetch dynamically imported module");
    expect(reload).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(RELOAD_KEY)).toBeNull();
  });
});
