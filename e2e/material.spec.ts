// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The floating layer's material (src/ds/TOKENS.md "Shape, depth, layers"): the Menu button, the ribbons, the canvas
 * tools island and the bottom sheet's peek draw a translucent tint over a blurred backdrop; page surfaces and the
 * open panel stay flat; with more contrast asked for, the material is the solid surface it replaced. jsdom draws
 * no backdrop, so this is checked here, in the browser, against `FakeApi` through the development harness.
 */
import { expect, test, type Page } from "./fixtures";
import { axe } from "./helpers";

const HARNESS = "/ds-gallery.html";

type Look = { filter: string; alpha: number };

/** The computed backdrop filter and the background's alpha of the first element matching `selector`. */
async function look(page: Page, selector: string): Promise<Look> {
  return page.locator(selector).first().evaluate((el) => {
    const s = getComputedStyle(el) as CSSStyleDeclaration & { webkitBackdropFilter?: string };
    const bg = s.backgroundColor;
    const m = /rgba?\(([^)]+)\)/.exec(bg) ?? /color\(srgb ([^)]+)\)/.exec(bg);
    const parts = m ? m[1].split(/[\s,/]+/).filter(Boolean) : [];
    const alpha = parts.length === 4 ? Number(parts[3]) : 1;
    return { filter: s.backdropFilter || s.webkitBackdropFilter || "none", alpha };
  });
}

/** WebKit draws the solid fallback for now (tokens.css: its measured cost on a phone's canvas). */
function expectMaterial(l: Look, browserName: string, what: string) {
  if (browserName === "webkit") {
    expect(l.filter, what).toBe("none");
    expect(l.alpha, what).toBe(1);
    return;
  }
  expect(l.filter, what).toContain("blur(24px)");
  expect(l.filter, what).toContain("saturate(1.4)");
  expect(l.alpha, what).toBeCloseTo(0.92, 2);
}

async function agentPage(page: Page, theme: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents/agt_1")}&theme=${theme}&chat_agent`);
  await expect(page.locator(".oaf-ad__tools")).toBeVisible();
}

/** Closes the right panel (its × says Escape), so its ribbon comes back on the edge. */
async function closePanel(page: Page) {
  await page.locator(".oaf-rpanel button[aria-keyshortcuts='Escape']").click();
  await expect(page.locator(".oaf-ribbon[data-side='right']")).toBeVisible();
}

for (const theme of ["light", "dark"] as const)
  test(`the ribbons wear the material; the open panel and the diagram's tools row (in the flow) stay flat (${theme})`, async ({ page, browserName }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await agentPage(page, theme);
    const panel = await look(page, ".oaf-rpanel");
    expect(panel.filter).toBe("none");
    expect(panel.alpha).toBe(1);
    expect(await axe(page)).toEqual([]);
    await closePanel(page);
    expectMaterial(await look(page, ".oaf-ribbon[data-side='right']"), browserName, "panel ribbon");
    // The tools row sits in the page's flow above the diagram (agent-detail-2): nothing floats, so no material.
    expect((await look(page, ".oaf-ad__tools")).filter).toBe("none");
    expect(await axe(page)).toEqual([]);
  });

test("more contrast turns the material into the solid surface, on the ribbon and the workflow tools island", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await agentPage(page, "light");
  await closePanel(page);
  for (const selector of [".oaf-ribbon[data-side='right']"]) {
    const l = await look(page, selector);
    expect(l.filter, selector).toBe("none");
    expect(l.alpha, selector).toBe(1);
  }
  // The workflow page's floating tools island wears the same material: solid here too.
  await workflowPage(page, "light");
  const island = await look(page, ".oaf-wf-page__tools");
  expect(island.filter, "workflow tools").toBe("none");
  expect(island.alpha, "workflow tools").toBe(1);
});

test("on a phone the Menu button and the sheet's peek wear the material; the raised sheet and the page stay flat", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/workflows")}&theme=light&workflows`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible();
  expectMaterial(await look(page, ".oaf-shell-float > button"), browserName, "Menu button");
  expect((await look(page, "#main")).filter).toBe("none");

  await agentPage(page, "light");
  const sheet = page.locator(".oaf-bsheet");
  await expect(sheet).toHaveAttribute("data-state", "peek");
  expectMaterial(await look(page, ".oaf-bsheet"), browserName, "sheet peek");
  await page.locator(".oaf-bsheet__toggle button").first().click();
  await expect(sheet).toHaveAttribute("data-state", "expanded");
  const raised = await look(page, ".oaf-bsheet");
  expect(raised.filter).toBe("none");
  expect(raised.alpha).toBe(1);
});

/** Opens "Lead routing" (the gallery's `mapping` seed) from the workflows list. */
async function workflowPage(page: Page, theme: "light" | "dark" = "light") {
  await page.goto(`${HARNESS}?screens&mapping&theme=${theme}&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: 15_000 });
  await page.locator("#main").getByRole("link", { name: "Lead routing", exact: true }).click();
  await expect(page.locator(".oaf-wf-page__tools")).toBeVisible({ timeout: 15_000 });
}

test("the workflow page's tools island wears the material while it floats, and is flat in the phone's list flow", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workflowPage(page);
  expectMaterial(await look(page, ".oaf-wf-page__tools"), browserName, "workflow tools, floating");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await look(page, ".oaf-wf-page__tools")).filter).toBe("none");
  expect((await look(page, ".oaf-wf-page__tools")).alpha).toBe(1);
});

test("more contrast turns the material into the solid surface in dark too, the workflow tools island included", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await agentPage(page, "dark");
  await closePanel(page);
  for (const selector of [".oaf-ribbon[data-side='right']"]) {
    const l = await look(page, selector);
    expect(l.filter, selector).toBe("none");
    expect(l.alpha, selector).toBe(1);
  }
  // The workflow page's floating tools island wears the same material: solid here too.
  await workflowPage(page, "dark");
  const island = await look(page, ".oaf-wf-page__tools");
  expect(island.filter, "workflow tools").toBe("none");
  expect(island.alpha, "workflow tools").toBe(1);
});

test("reduced transparency turns the material into the solid surface, on the ribbon and the workflow tools island", async ({ page, browserName }) => {
  // Playwright has no option for this media feature; Chromium's DevTools protocol emulates it.
  test.skip(browserName !== "chromium", "emulated through the Chromium DevTools protocol");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  await page.setViewportSize({ width: 1440, height: 900 });
  await agentPage(page, "light");
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches)).toBe(true);
  await closePanel(page);
  for (const selector of [".oaf-ribbon[data-side='right']"]) {
    const l = await look(page, selector);
    expect(l.filter, selector).toBe("none");
    expect(l.alpha, selector).toBe(1);
  }
  // The workflow page's floating tools island wears the same material: solid here too.
  await workflowPage(page, "light");
  const island = await look(page, ".oaf-wf-page__tools");
  expect(island.filter, "workflow tools").toBe("none");
  expect(island.alpha, "workflow tools").toBe(1);
});
