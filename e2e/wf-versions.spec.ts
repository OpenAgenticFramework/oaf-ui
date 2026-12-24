// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A version of a workflow opened to be read, in a browser over the gallery's FakeApi (test pass, WF-6):
 * Versions' "View" draws the version's graph on the canvas in place of the current one, under a banner with its
 * number, its date and the way back; the diagram rule holds (every edge flows from its source to its target, with
 * an arrowhead; still under reduced motion); nothing to edit; no dialog; and axe passes.
 *
 * `?workflow_run` plants "Support intake" with its runs: one published version, which is the live one.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { axe, failOnShapeRefusals, settled, WCAG } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const FIRST_PAINT_MS = 15_000;
const HARNESS = "/ds-gallery.html";
const NODES = 6;

async function openVersion(page: Page, theme: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&workflow_run&theme=${theme}&at=${encodeURIComponent("/workflows")}`);
  await page.locator("#main").getByRole("link", { name: "Support intake", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Support intake" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.getByRole("tab", { name: "Versions" }).click();
  await page.getByRole("button", { name: "View version 1" }).click();
  await expect(page.getByTestId("version-banner")).toBeVisible({ timeout: FIRST_PAINT_MS });
}

for (const theme of ["light", "dark"] as const) {
  test(`a version opens read-only on the page canvas, with its banner and the way back (${theme})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openVersion(page, theme);
    const banner = page.getByTestId("version-banner");
    await expect(banner).toContainText("Version 1");
    await expect(banner).toContainText(/Published .+ by /);
    await expect(banner).toContainText("Read-only");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get("version")).toBe("1");

    const canvas = page.getByTestId("version-canvas");
    await expect(canvas.locator(".react-flow__node")).toHaveCount(NODES, { timeout: FIRST_PAINT_MS });
    // Read-only: no Add step, and the graph's steps cannot be dragged or deleted.
    await expect(page.getByRole("button", { name: "Add step" })).toHaveCount(0);
    await expect(canvas.locator(".oaf-canvas")).toHaveAttribute("data-mode", "readonly");
    // The diagram rule: every edge flows source to target and carries an arrowhead.
    const lines = canvas.locator(".react-flow__edge .react-flow__edge-path");
    await expect(lines.first()).toBeAttached();
    const flows = await lines.evaluateAll((paths) => paths.map((p) => ({ animation: getComputedStyle(p).animationName, marker: p.getAttribute("marker-end") })));
    expect(flows.length).toBeGreaterThan(0);
    for (const f of flows) {
      expect(f.animation).not.toBe("none");
      expect(f.marker).toMatch(/^url\(/);
    }
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`version-${theme}.png`) });

    await banner.getByRole("button", { name: "Back to the current version" }).click();
    await expect(page.getByTestId("version-banner")).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has("version")).toBe(false);
  });
}

test("the pressed View keeps its words and its name, and axe passes on the versions list (WCAG 2.5.3)", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openVersion(page, "light");
  const view = page.getByTestId("version-view-1");
  await expect(view).toHaveAttribute("aria-pressed", "true");
  await expect(view).toHaveAccessibleName("View version 1");
  await expect(view).toHaveText("View");
  await settled(page);
  // Label in Name is experimental in axe, so the WCAG tags alone skip it: it is asked for by name too,
  // and the scan must show it ran on the pressed button.
  const result = await new AxeBuilder({ page })
    .include('[data-testid="workflow-versions"]')
    .withRules(["label-content-name-mismatch"])
    .analyze();
  expect(result.violations).toEqual([]);
  const ran = result.passes.find((rule) => rule.id === "label-content-name-mismatch");
  expect(ran?.nodes.some((node) => node.html.includes(`data-testid="version-view-1"`) && node.html.includes(`aria-pressed="true"`))).toBe(true);
  const wcag = await new AxeBuilder({ page }).include('[data-testid="workflow-versions"]').withTags(WCAG).analyze();
  expect(wcag.violations).toEqual([]);
  expect(await axe(page)).toEqual([]);
  await page.getByTestId("workflow-versions").screenshot({ path: test.info().outputPath("versions-pressed.png") });
});

test("under reduced motion the edges keep their arrowheads and stop moving", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openVersion(page, "light");
  const lines = page.getByTestId("version-canvas").locator(".react-flow__edge .react-flow__edge-path");
  await expect(lines.first()).toBeAttached({ timeout: FIRST_PAINT_MS });
  const flows = await lines.evaluateAll((paths) => paths.map((p) => ({ animation: getComputedStyle(p).animationName, marker: p.getAttribute("marker-end") })));
  expect(flows.length).toBeGreaterThan(0);
  for (const f of flows) {
    expect(f.animation).toBe("none");
    expect(f.marker).toMatch(/^url\(/);
  }
});

test("by keyboard alone: View opens the version, Back closes it and focus returns to that View", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent("/workflows")}`);
  await page.locator("#main").getByRole("link", { name: "Support intake", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Support intake" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.getByRole("tab", { name: "Versions" }).focus();
  await page.keyboard.press("Enter");
  const view = page.getByTestId("version-view-1");
  await view.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("version-banner")).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(view).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("version-back").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("version-banner")).toHaveCount(0);
  await expect(view).toBeFocused();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("a version opened from the address: the head and the banner fit, and Back leaves it", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent("/workflows")}`);
    const href = (await page.locator("#main").getByRole("link", { name: "Support intake", exact: true }).getAttribute("href"))!;
    await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent(`${href}?version=1`)}`);
    const banner = page.getByTestId("version-banner");
    await expect(banner).toBeVisible({ timeout: FIRST_PAINT_MS });
    const line = page.getByTestId("version-header-line");
    for (const part of [line, page.getByTestId("version-header-back"), page.getByTestId("version-back")]) {
      const box = (await part.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    // Nothing scrolls sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await page.getByTestId("version-back").click();
    await expect(banner).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has("version")).toBe(false);
  });
});
