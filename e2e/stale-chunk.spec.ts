// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * oaf-ui#126: a tab opened before a UI upgrade asks for a lazy screen's chunk that the new build no
 * longer has, and the server answers with `index.html`. Measured on the LAN tester as "Failed to load
 * module script ... MIME type of text/html", then the error page. A reload fixed it, so the app now
 * does that reload itself, once.
 *
 * The upgrade is reproduced at the one point the tab sees it: the chunk request. Its first answer is
 * the SPA's `index.html` as `text/html`, exactly what the old server config sent for a missing file;
 * after that the request reaches the current build, as it does once the page has reloaded onto it.
 */
import { expect, test, type Page, type Route } from "./fixtures";

const HARNESS = "/ds-gallery.html";
// The workflows list: a lazy screen of its own (the builder's start page it used was retired, oaf-ui#121).
// `chunk_reload`: the harness turns the recovery off unless asked (oaf-ui#329), and here it is what is tested.
const LIST = `${HARNESS}?screens&theme=light&chunk_reload&path=${encodeURIComponent("/workflows")}`;
// The same screen as most specs open one: the app's path in the address bar (`at=`), recovery off.
const LIST_AT = `${HARNESS}?screens&theme=light&at=${encodeURIComponent("/workflows")}`;
// The development server's module, or the production build's hashed chunk (the CSP run serves a
// build: playwright.csp.config.ts).
const CHUNK = /\/(src\/screens\/m08\/WorkflowList\.tsx|assets\/WorkflowList-[\w-]+\.js)(\?.*)?$/;
const INDEX_HTML = '<!doctype html><html><head><script type="module" src="/src/main.tsx"></script></head><body><div id="root"></div></body></html>';

/** Serves the chunk as `index.html` for the first `stale` requests, then lets it through. */
async function upgradeUnder(page: Page, stale: number): Promise<{ served: () => number; loads: () => number }> {
  let staleServed = 0;
  let loads = 0;
  // Documents fetched for the harness: the first visit, then one per reload. Counted at the request,
  // because a "load" event also fires for the initial blank page in some browsers.
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame() && request.url().includes(HARNESS)) loads += 1;
  });
  await page.route(CHUNK, async (route: Route) => {
    if (staleServed < stale) {
      staleServed += 1;
      await route.fulfill({ status: 200, contentType: "text/html", body: INDEX_HTML });
      return;
    }
    await route.continue();
  });
  return { served: () => staleServed, loads: () => loads };
}

test("a lazy screen whose chunk vanished in an upgrade reloads once and lands on the screen (oaf-ui#126)", async ({ page }) => {
  const upgrade = await upgradeUnder(page, 1);
  await page.goto(LIST);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: 15_000 });
  expect(upgrade.served()).toBe(1);
  // One reload: the first document, then the one the recovery loaded.
  expect(upgrade.loads()).toBe(2);
  await expect(page.getByText("This could not be completed.")).toHaveCount(0);
});

test("a chunk still missing after that reload shows the error, and does not reload again (oaf-ui#126)", async ({ page }) => {
  const upgrade = await upgradeUnder(page, Infinity);
  await page.goto(LIST);
  await expect(page.getByText("This could not be completed.")).toBeVisible({ timeout: 15_000 });
  expect(upgrade.loads()).toBe(2);
  // Settled, not between reloads: it stays at two documents.
  await page.waitForTimeout(1_000);
  expect(upgrade.loads()).toBe(2);
});

test("in the gallery a chunk that fails shows the error and stays in the harness, with no reload (oaf-ui#329)", async ({ page }) => {
  await upgradeUnder(page, Infinity);
  // Every document, whatever its address: a reload here would fetch the app's path, not the harness.
  let documents = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents += 1;
  });
  await page.goto(LIST_AT);
  await expect(page.getByText("This could not be completed.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  // Settled: one document, the harness's, and no Sign in.
  await page.waitForTimeout(1_000);
  expect(documents).toBe(1);
  expect(await page.evaluate(() => typeof (window as unknown as { __oafRefreshCalls?: unknown }).__oafRefreshCalls)).toBe("function");
  await expect(page.getByRole("heading", { name: "Sign in" })).toHaveCount(0);
});
