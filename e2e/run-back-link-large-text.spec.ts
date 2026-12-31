// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page's way back at 320 px with 200 % text (oaf-ui#420, WCAG 1.4.10 Reflow; follow-up of #412 and #419).
 * The first row of the header (the way back and the path to what ran) sits beside the menu button, and the room the
 * shell keeps for that button grows with the text, so at 320 px and 200 % the row was 32 px (es) to 40 px (en) wider
 * than the screen. The Runs list header solved it in #418: when the page is under 12 rem wide the header block drops
 * under the menu button and uses the page's width (`data-menu-drop`, LAYOUT.md). The run page uses the same hook. At
 * the default text size nothing moves.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

/** The runs the gallery plants, by the key of the list that names them. */
async function open(page: Page, width: number, lang: string, kind: "workflow" | "agent", which: string, size: string) {
  const [flags, key] = kind === "workflow" ? (["workflow_run", "__oafWorkflowRuns"] as const) : (["providers&agent_trace", "__oafTraceRuns"] as const);
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${HARNESS}?screens&${flags}&at=${encodeURIComponent("/runs")}`);
  await page.waitForFunction((k) => k in window, key);
  const ids = await page.evaluate((k) => (window as unknown as Record<string, Record<string, string>>)[k], key);
  await page.goto(`${HARNESS}?screens&${flags}&lang=${lang}&theme=light&at=${encodeURIComponent(`/runs/${ids[which]}`)}`);
  await expect(page.getByTestId("run-heading")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("run-back-definition")).toBeVisible();
  await expect(page.getByTestId("run-io-rows")).toBeVisible({ timeout: 15_000 });
  if (which === "live" || which === "waiting") await expect(page.getByTestId("run-progress-slot").getByRole("progressbar")).toBeVisible({ timeout: 15_000 });
  await page.evaluate((value) => (document.documentElement.style.fontSize = value), size);
  // Two frames: the container query settles after the text grows.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

const runs = [
  { kind: "workflow", which: "past" },
  { kind: "workflow", which: "live" },
  { kind: "workflow", which: "waiting" },
  { kind: "agent", which: "parent" },
] as const;

for (const { kind, which } of runs) {
  for (const lang of ["en", "es"] as const) {
    test(`run page way back at 200% text, ${kind} run (${which}), ${lang}, 320 px: no sideways scroll, nothing cut, the row drops under the menu button`, async ({ page }) => {
      await open(page, 320, lang, kind, which, "200%");
      const report = await page.evaluate(() => {
        const root = document.documentElement;
        const header = document.querySelector("#main header")!;
        // Boxes of the header that reach past the screen's right edge.
        const past = [...header.querySelectorAll<HTMLElement>("*")]
          .filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).position !== "fixed")
          .map((e) => ({ id: e.dataset.testid ?? e.tagName.toLowerCase(), right: e.getBoundingClientRect().right }))
          .filter((e) => e.right > root.clientWidth + 0.5);
        // Text cut by the box that holds it.
        const cut = [...header.querySelectorAll<HTMLElement>("*")]
          .filter((e) => e.getClientRects().length > 0 && !e.classList.contains("sr-only") && (e.textContent ?? "").trim() !== "" && e.scrollWidth > e.clientWidth + 1 && ["hidden", "clip"].includes(getComputedStyle(e).overflowX) && getComputedStyle(e).textOverflow !== "ellipsis")
          .map((e) => `${e.dataset.testid ?? e.tagName.toLowerCase()}.${e.className} ${e.scrollWidth}>${e.clientWidth}`);
        // Text that leaves its control from the bottom or the top (a fixed-height button whose label wraps to more lines than it holds).
        const spill = [...header.querySelectorAll<HTMLElement>("a, button")]
          .filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== "inline" && e.scrollHeight > e.clientHeight + 1)
          .map((e) => `${e.dataset.testid ?? e.tagName.toLowerCase()} ${e.scrollHeight}>${e.clientHeight} "${(e.textContent ?? "").slice(0, 30)}"`);
        const crumbs = document.querySelector("[data-testid=run-crumbs]")!.getBoundingClientRect();
        const menu = [...document.querySelectorAll<HTMLElement>(".oaf-shell-float button")].find((e) => e.getClientRects().length > 0)?.getBoundingClientRect();
        return { scroll: [root.scrollWidth, root.clientWidth], past, cut, spill, crumbsTop: crumbs.top, crumbsLeft: crumbs.left, menuBottom: menu?.bottom ?? null };
      });
      expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
      expect(report.past, "nothing in the header reaches past the screen").toEqual([]);
      expect(report.cut, `nothing in the header is cut (${JSON.stringify(report.cut)})`).toEqual([]);
      expect(report.spill, `no control's words leave it (${JSON.stringify(report.spill)})`).toEqual([]);
      expect(report.menuBottom, "the menu button is on the page").not.toBeNull();
      expect(report.crumbsTop, "the way back is under the menu button, not beside it").toBeGreaterThanOrEqual(report.menuBottom! - 1);
      expect(report.crumbsLeft, "the way back starts at the page's edge (the gutter is 32 px at this size)").toBeLessThanOrEqual(40);
    });
  }
}

test("run page way back at 200% text, 320 px: a long name wraps inside the page", async ({ page }) => {
  await open(page, 320, "es", "workflow", "past", "200%");
  await page.evaluate(() => {
    document.querySelector("[data-testid=run-back-definition] .wrap-anywhere")!.textContent = "Customer onboarding and refund triage for production";
  });
  const report = await page.evaluate(() => {
    const root = document.documentElement;
    const nav = document.querySelector("[data-testid=run-crumbs]")!.getBoundingClientRect();
    return { scroll: [root.scrollWidth, root.clientWidth], right: nav.right };
  });
  expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
  expect(report.right, "the path stays inside the screen").toBeLessThanOrEqual(report.scroll[1]);
});

for (const lang of ["es", "en"] as const) {
  test(`run page header at the default text size, ${lang}: nothing moves, and the way back still sits beside the menu button`, async ({ page }) => {
    // Seven widths, two page loads each: about 33 s on the shared runner, over the 30 s default. Only the budget changes.
    test.setTimeout(90_000);
    for (const width of [320, 360, 390, 430, 599, 1024, 1440]) {
      await open(page, width, lang, "workflow", "past", "");
      const boxes = () =>
        page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#main header *")].slice(0, 150).map((e) => {
          const b = e.getBoundingClientRect();
          return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)].join(",");
        }));
      if (width < 1024) {
        const placed = await page.evaluate(() => {
          const menu = [...document.querySelectorAll<HTMLElement>(".oaf-shell-float button")].find((e) => e.getClientRects().length > 0)!.getBoundingClientRect();
          const crumbs = document.querySelector("[data-testid=run-crumbs]")!.getBoundingClientRect();
          return { menuRight: menu.right, crumbsLeft: crumbs.left, crumbsTop: crumbs.top, menuBottom: menu.bottom };
        });
        expect(placed.crumbsLeft, `${width} px: the way back is beside the menu button`).toBeGreaterThanOrEqual(placed.menuRight);
        expect(placed.crumbsTop, `${width} px: and on its line`).toBeLessThan(placed.menuBottom);
      }
      // The drop rule keys on the header's hook: without it the page is the same, box for box.
      const withRule = await boxes();
      await page.evaluate(() => document.querySelector("#main header")!.removeAttribute("data-menu-drop"));
      expect(await boxes(), `${width} px: no box moves`).toEqual(withRule);
    }
  });
}

for (const lang of ["es", "en"] as const) {
  test(`run page Continue at the default text size, ${lang}: one line, the control height it had`, async ({ page }) => {
    for (const width of [320, 390, 1440]) {
      await open(page, width, lang, "agent", "parent", "");
      const box = await page.getByTestId("run-continue").boundingBox();
      // The control height of the size (44 px on a phone, 36 px with a pointer): the button was never taller than it.
      const control = await page.evaluate(() => {
        const probe = document.createElement("div");
        probe.style.cssText = "position:absolute;visibility:hidden;height:var(--oaf-size-control-md)";
        document.body.append(probe);
        const height = probe.getBoundingClientRect().height;
        probe.remove();
        return height;
      });
      expect(box!.height, `${width} px: the button keeps the height it had`).toBe(control);
    }
  });
}
