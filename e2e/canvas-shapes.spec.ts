// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Node shapes and the legend** in a real browser (canvas design note, sections 1 and 2; src/ds/LAYOUT.md
 * "Canvas: node shapes and legend"): each node draws its role's outline on the workflow canvas and the agent
 * diagram, the legend opens inline and Esc gives focus back, keyboard focus draws its ring in the node's
 * shape (not the rectangle), and under reduced motion the edges keep their arrowheads.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

const FIRST_PAINT_MS = 15_000;

async function openCanvas(page: Page, variant: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?canvas=${variant}`);
  await expect(page.locator(".react-flow__node").first()).toBeVisible({ timeout: FIRST_PAINT_MS });
}

async function openWorkflow(page: Page, name: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?screens&mapping&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(page.locator(".react-flow__node").first()).toBeVisible({ timeout: FIRST_PAINT_MS });
}

async function openAgent(page: Page, name: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?screens&providers&profile&at=${encodeURIComponent("/agents")}`);
  await page.locator("#main").getByRole("link", { name }).click();
  await expect(page.getByRole("region", { name: "Agent diagram" })).toBeVisible({ timeout: FIRST_PAINT_MS });
}

const stepShape = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"] .oaf-shape`);
const agentShape = (page: Page, id: string) => page.locator(`.oaf-ad__node[data-node-id="${id}"] > .oaf-shape`);

/** The outline's drawn size: the SVG covers its node's box, so the shape is not a token on a corner. */
async function coversItsNode(shape: Locator) {
  const [svg, host] = await shape.evaluate((el) => [el.getBoundingClientRect(), el.parentElement!.getBoundingClientRect()].map((r) => [Math.round(r.width), Math.round(r.height)]));
  expect(svg).toEqual(host);
}

test("canvas_each_step_draws_its_roles_shape", async ({ page }) => {
  await openCanvas(page, "readonly");
  const expected = { webhook: "start", triage: "agent", urgent: "decision", approve: "human", reply: "end" };
  for (const [id, role] of Object.entries(expected)) {
    await expect(stepShape(page, id)).toHaveAttribute("data-shape", role);
    await expect(stepShape(page, id).locator(".oaf-shape__outline")).toHaveAttribute("d", /Z$/);
  }
  await coversItsNode(stepShape(page, "urgent"));
  // The rectangle draws no border of its own: only the shape does.
  const border = await page.locator('[data-node="urgent"]').evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(border).toBe("0px");
  // The name is still "name, kind": the shape is never the only cue.
  await expect(page.locator('.react-flow__node[data-id="urgent"]')).toHaveAttribute("aria-label", /urgent/);
  // The outline view shows the glyph beside the icon.
  await page.getByRole("button", { name: "Show steps as a list" }).click();
  await expect(page.locator('li[data-node="urgent"] svg.oaf-shape-glyph')).toHaveAttribute("data-shape", "decision");
});

test("workflow_page_steps_draw_their_shapes", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  const shapes = page.locator(".react-flow__node .oaf-shape");
  expect(await shapes.count()).toBeGreaterThan(1);
  const roles = await shapes.evaluateAll((els) => els.map((el) => el.getAttribute("data-shape")));
  expect(roles.every((r) => r && r !== "step")).toBe(true);
  expect(roles).toContain("start");
});

test("agent_page_nodes_draw_their_roles_shape", async ({ page }) => {
  await openAgent(page, "Triage bot");
  await expect(agentShape(page, "in-conversation")).toHaveAttribute("data-shape", "start");
  await expect(agentShape(page, "agent")).toHaveAttribute("data-shape", "agent");
  await expect(page.locator('.oaf-ad__node[data-node-id^="cap-tool-"] > .oaf-shape').first()).toHaveAttribute("data-shape", "tool");
  await expect(agentShape(page, "out-reply")).toHaveAttribute("data-shape", "end");
  await coversItsNode(agentShape(page, "agent"));
});

test("legend_opens_inline_lists_what_is_drawn_and_esc_gives_focus_back", async ({ page }) => {
  await openCanvas(page, "run");
  const dock = page.locator(".react-flow__panel.oaf-legend-dock");
  const button = dock.getByRole("button", { name: "Legend" });
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const shapes = dock.getByRole("list", { name: "Shapes" });
  await expect(shapes).toBeVisible();
  await expect(shapes.getByRole("listitem")).toHaveText(["Start", "Agent", "Decision", "Person", "End"]);
  await expect(dock.getByRole("list", { name: "Run states" })).toBeVisible();
  await expect(dock.getByRole("list", { name: "Connections" })).toContainText("Passed");
  // Clear of the zoom controls.
  const controls = await page.locator(".react-flow__controls").boundingBox();
  const panel = await dock.locator(".oaf-legend__panel").boundingBox();
  expect(controls && panel && (panel.x >= controls.x + controls.width || panel.y + panel.height <= controls.y)).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(button).toBeFocused();
  await expect(dock.locator(".oaf-legend__panel")).toBeHidden();
});

test("legend_on_the_agent_page_in_the_tools_island", async ({ page }) => {
  await openAgent(page, "Triage bot");
  const tools = page.locator(".oaf-ad__tools");
  await tools.getByRole("button", { name: "Legend" }).click();
  await expect(tools.getByRole("list", { name: "Shapes" }).getByRole("listitem")).toHaveText(["Start", "Agent", "Tool or connection", "End"]);
  await page.keyboard.press("Escape");
  await expect(tools.getByRole("button", { name: "Legend" })).toBeFocused();
});

/** Whether the shape's focus path is drawn, and the host's rectangular outline is off. */
async function focusDrawn(shape: Locator, host: Locator) {
  const ring = await shape.locator(".oaf-shape__focus").evaluate((p) => getComputedStyle(p).visibility);
  const outline = await host.evaluate((el) => getComputedStyle(el).outlineStyle);
  return { ring, outline };
}

test("focus_ring_follows_the_shape_on_the_canvas_and_the_agent_diagram", async ({ page }) => {
  await openCanvas(page, "readonly");
  const step = page.locator('.react-flow__node[data-id="urgent"]');
  expect(await focusDrawn(stepShape(page, "urgent"), step)).toEqual({ ring: "hidden", outline: "none" });
  // From the keyboard, so the focus is visible.
  await page.keyboard.press("Tab");
  await step.focus();
  expect(await focusDrawn(stepShape(page, "urgent"), step)).toEqual({ ring: "visible", outline: "none" });
  // The ring is the hexagon, outside the outline.
  await expect(stepShape(page, "urgent").locator(".oaf-shape__focus")).toHaveAttribute("d", /^M13,-3 /);

  await openAgent(page, "Triage bot");
  const node = page.locator('.oaf-ad__node[data-node-id="in-conversation"]');
  await page.keyboard.press("Tab");
  await node.getByRole("button").first().focus();
  const ring = await agentShape(page, "in-conversation").locator(".oaf-shape__focus").evaluate((p) => getComputedStyle(p).visibility);
  expect(ring).toBe("visible");
  const after = await node.getByRole("button").first().evaluate((b) => getComputedStyle(b, "::after").outlineStyle);
  expect(after).toBe("none");
});

test("reduced_motion_keeps_the_arrowheads_and_stills_the_halo", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openCanvas(page, "run");
  const edges = page.locator(".react-flow__edge-path");
  expect(await edges.count()).toBeGreaterThan(0);
  for (const marker of await edges.evaluateAll((els) => els.map((el) => el.getAttribute("marker-end")))) expect(marker).toMatch(/^url\(/);
  await expect(edges.first()).toHaveCSS("animation-name", "none");
  const halo = page.locator('[data-node][data-state="running"] [data-testid="running-halo"]');
  await expect(halo).toHaveCount(1);
  await expect(halo).toHaveCSS("animation-name", "none");
  // The agent diagram's lines too.
  await openAgent(page, "Triage bot");
  const lines = page.locator(".oaf-ad__line");
  await expect(lines.first()).toBeAttached();
  for (const marker of await lines.evaluateAll((els) => els.map((el) => el.getAttribute("marker-end")))) expect(marker).toMatch(/^url\(/);
  await expect(lines.first()).toHaveCSS("animation-name", "none");
});
