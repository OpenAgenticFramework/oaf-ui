// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A lazily loaded screen that survives an upgrade of the UI under an open tab (oaf-ui#126).
 *
 * Every build names its chunks by content hash. A tab opened before an upgrade still runs the old
 * entry script, so the first lazy screen it opens afterwards asks for a chunk the new build does not
 * have, and the import rejects. Left alone, that rejection reaches the error boundary and the person
 * reads "something went wrong" on a page a reload would have fixed.
 *
 * So a failed import reloads the page once: the reload fetches the new `index.html` (served
 * `no-cache`), which names the new chunks, and the person lands on the screen they asked for. The
 * reload is recorded in `sessionStorage` first, and a second failure inside `RELOAD_WINDOW_MS` is
 * rethrown to the boundary rather than reloaded again — a chunk that is broken in the new build must
 * not become a reload loop. If the record cannot be written (storage blocked), there is no way to
 * tell a first failure from a loop, so the error is rethrown too. So is a failure while the browser
 * says it is offline: a reload then replaces the app with the browser's own offline page, where the
 * error boundary at least keeps the person in the app with a retry.
 *
 * Any failure of the import counts, not only a missing file: browsers word it differently (Chromium
 * "Failed to fetch dynamically imported module", Firefox "error loading dynamically imported module",
 * Safari "Importing a module script failed"), and a module that throws while evaluating costs one
 * reload before it shows the same error it would have shown anyway.
 *
 * `React.lazy` keeps a rejected import for good, so a screen whose chunk failed (offline, say) would
 * fail again on every Try again. A failed screen is therefore marked, and `retryFailedRoutes` (called by
 * the read error boundary when it tries again) gives it a fresh import. Only then: renewing it on the
 * failure itself would start the next import as soon as React draws again, a loop while offline.
 *
 * The fresh import never reloads the page: it may run on the network coming back, before the service
 * can be reached (Wi-Fi still connecting, a VPN, a captive portal), and a reload then would leave the
 * person on the browser's own error page. If it fails, the error stays in the page area, and Try again
 * tries again. The reload-once recovery is for a screen's first import only.
 *
 * A screen that holds something a reload would lose passes `beforeReload`, called right before the
 * reload and only then. If it throws, the page is not reloaded and the import's error is shown.
 *
 * The development gallery (`ds-gallery.html`) turns the recovery off with `neverReloadOnFailedImport`
 * before it draws (oaf-ui#329). It puts the app's path in the address bar, so a reload there would load
 * the app's `index.html` instead of the gallery, and a test would end on Sign in with no trace of the
 * failed import. There a failed import is rethrown to the screen's error boundary, before anything is
 * written to `sessionStorage`. Only the gallery's entry calls it; the app's entry never does.
 */
import { createElement, lazy, type ComponentProps, type ComponentType, type FunctionComponent } from "react";

export const RELOAD_KEY = "oaf.chunk-reload-at";
export const RELOAD_WINDOW_MS = 10_000;

export interface ReloadDeps {
  storage(): Storage;
  reload(): void;
  now(): number;
  online(): boolean;
  /** True where a failed import must never reload the page (the development gallery). */
  neverReload?(): boolean;
}

let reloadTurnedOff = false;

/**
 * Turns the reload-once recovery off for every lazy screen of this page: a failed import is rethrown,
 * the page stays where it is. For the development gallery's entry only, called before its first render.
 */
export function neverReloadOnFailedImport(): void {
  reloadTurnedOff = true;
}

const browser: ReloadDeps = {
  storage: () => window.sessionStorage,
  reload: () => window.location.reload(),
  now: () => Date.now(),
  online: () => window.navigator.onLine !== false,
  neverReload: () => reloadTurnedOff,
};

/** Runs `load`; on failure reloads the page once (see above) and otherwise rethrows. */
export async function loadOrReload<T>(load: () => Promise<T>, deps: ReloadDeps = browser, beforeReload?: () => void): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (deps.neverReload?.() || !deps.online()) throw error;
    let last: number;
    try {
      const storage = deps.storage();
      last = Number(storage.getItem(RELOAD_KEY) ?? 0);
      if (deps.now() - last < RELOAD_WINDOW_MS) throw error;
      storage.setItem(RELOAD_KEY, String(deps.now()));
      beforeReload?.();
    } catch {
      throw error;
    }
    deps.reload();
    // The page is going away; settling either way would draw a loading state's successor for a frame.
    return new Promise<T>(() => {});
  }
}

/** The screens whose import failed, each with the way to give it a fresh one. */
const failed = new Set<() => void>();

/** Gives every screen whose import failed a fresh import, tried the next time it is drawn. */
export function retryFailedRoutes(): void {
  const renewals = [...failed];
  failed.clear();
  for (const renew of renewals) renew();
}

/** `React.lazy`, with the reload-once recovery above on the first import and a fresh import, never a reload, after a failure. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyRoute<T extends ComponentType<any>>(load: () => Promise<{ default: T }>, beforeReload?: () => void): FunctionComponent<ComponentProps<T>> {
  const imported = (first: boolean) =>
    lazy(() =>
      (first ? loadOrReload(load, browser, beforeReload) : load()).catch((error: unknown) => {
        failed.add(renew);
        throw error;
      }),
    );
  const renew = () => {
    current = imported(false);
  };
  let current = imported(true);
  return function LazyRoute(props: ComponentProps<T>) {
    return createElement(current, props);
  };
}
