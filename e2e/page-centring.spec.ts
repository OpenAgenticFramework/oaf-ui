// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Every ordinary page sits in the middle of the work area, the space right of the drawer (LAYOUT.md "Page
 * widths"): on a wide screen the room left of a list, a content and a form page equals the room right of
 * it, with the drawer docked full and as the rail. A list page grows to 1280 from 1920 px and stops there.
 * Beside the run page's Explain panel the column is centred in what the panel leaves (the runs pages' own widths:
 * e2e/runs-width.spec.ts).
 *
 * jsdom draws no layout, so this is measured here, in the browser, against `FakeApi` through the
 * development harness.
 */
import { expect, test, type Page } from "@playwright/test";
import { failOnShapeRefusals } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const HARNESS = "/ds-gallery.html";

const PAGES = [
  { kind: "list", path: "/connections", seed: "&providers", ready: "role=list[name='AI providers']" },
  { kind: "content", path: "/", seed: "", ready: "role=heading[name='Add a provider']" },
  { kind: "form", path: "/account", seed: "", ready: "role=textbox[name='Your name']" },
] as const;

const CAP = { list: 1280, content: 760, form: 640 } as const;

/** The page column's room on each side of it inside the work area (`#main` less its gutter), and its width. */
async function gutters(page: Page) {
  return page.locator("#main > [data-page]").evaluate((el) => {
    const main = el.parentElement!;
    const style = getComputedStyle(main);
    const m = main.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return {
      left: Math.round(r.left - (m.left + parseFloat(style.paddingLeft))),
      right: Math.round(m.right - parseFloat(style.paddingRight) - r.right),
      width: Math.round(r.width),
    };
  });
}

for (const width of [1920, 2560]) {
  for (const shell of ["expanded", "rail"] as const) {
    test(`a list, a content and a form page have equal gutters at ${width} px, drawer ${shell}`, async ({ page }) => {
      await page.addInitScript((mode) => window.localStorage.setItem("oaf.shell", mode), shell);
      await page.setViewportSize({ width, height: 1000 });
      for (const { kind, path, seed, ready } of PAGES) {
        await page.goto(`${HARNESS}?screens&path=${encodeURIComponent(path)}&theme=light${seed}`);
        await expect(page.locator("#main").locator(ready).first(), path).toBeVisible();
        await expect(page.locator(".oaf-shell")).toHaveAttribute("data-shell", shell);
        const g = await gutters(page);
        expect(g.width, path).toBe(CAP[kind]);
        expect(g.left, path).toBeGreaterThan(0);
        expect(Math.abs(g.left - g.right), `${path}: ${g.left} left, ${g.right} right`).toBeLessThanOrEqual(1);
      }
    });
  }
}

test("a list page keeps the 1040 cap below 1920 px", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("oaf.shell", "rail"));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/connections")}&theme=light&providers`);
  await expect(page.locator("#main").getByRole("list", { name: "AI providers" })).toBeVisible();
  const g = await gutters(page);
  expect(g.width).toBe(1040);
  expect(Math.abs(g.left - g.right)).toBeLessThanOrEqual(1);
});

test("beside Explain the run fills what the panel leaves, with the same room on both sides", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto(`${HARNESS}?screens&assistant=ready&planted_run&run_fails&theme=light&at=${encodeURIComponent("/runs/run_1")}`);
  await expect(page.getByTestId("run-status")).toContainText("Failed", { timeout: 30_000 });
  await page.getByRole("button", { name: "Explain", exact: true }).click();
  const panel = page.getByRole("region", { name: "Explanation" });
  await expect(panel).toBeVisible();
  const m = await page.locator("#main > [data-page]").evaluate((el) => {
    const main = el.parentElement!;
    const style = getComputedStyle(main);
    const r = el.getBoundingClientRect();
    const end = parseFloat(getComputedStyle(el).paddingRight);
    const panelLeft = document.querySelector(".oaf-explain-host .oaf-rpanel")!.getBoundingClientRect().left;
    const gutter = parseFloat(style.paddingLeft);
    return {
      width: Math.round(r.width - end),
      left: Math.round(r.left - main.getBoundingClientRect().left),
      right: Math.round(panelLeft - (r.right - end)),
      gutter: Math.round(gutter),
    };
  });
  // The runs pages' width (the work area up to 2240) is more than 1920 px leaves beside the drawer and the panel: the
  // column takes all of it, 1624 less the 440 panel.
  expect(m.width).toBe(1624 - 440);
  // From the drawer's edge to the column, and from the column to the panel's edge: the same room.
  expect(Math.abs(m.left - m.right), JSON.stringify(m)).toBeLessThanOrEqual(1);
});

test("a page inside another page starts at its edge: only the outer page centres", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("oaf.shell", "expanded"));
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/runs")}&theme=light&chat_agent`);
  await expect(page.locator("#main [data-run-id]").first()).toBeVisible();
  // No screen nests a page today; a frame that draws a page-sized section inside its own page must not move it.
  const m = await page.locator("#main > [data-page]").evaluate((outer) => {
    const inner = document.createElement("div");
    inner.setAttribute("data-page", "");
    inner.setAttribute("data-width", "form");
    inner.textContent = "nested";
    outer.append(inner);
    const o = outer.getBoundingClientRect();
    const i = inner.getBoundingClientRect();
    inner.remove();
    return { outerLeft: Math.round(o.left), innerLeft: Math.round(i.left), innerWidth: Math.round(i.width) };
  });
  expect(m.innerWidth).toBe(640);
  expect(m.innerLeft).toBe(m.outerLeft);
});
