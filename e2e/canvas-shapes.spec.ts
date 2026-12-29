// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Node shapes and the legend** in a real browser (canvas design note, sections 1 and 2; src/ds/LAYOUT.md
 * "Canvas: node shapes and legend"): each node draws its role's outline on the workflow canvas and the agent
 * diagram, the legend opens inline and Esc gives focus back, keyboard focus draws its ring in the node's
 * shape (not the rectangle), and under reduced motion the edges keep their arrowheads.
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { startAgentBuild, visitNewAgent } from "./builder-helpers";
import { axe, inTheme, settled } from "./helpers";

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
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("region", { name: "Agent diagram" })).toBeVisible({ timeout: FIRST_PAINT_MS });
}

const stepShape = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"] .oaf-shape`);
const agentShape = (page: Page, id: string) => page.locator(`.oaf-ad__node[data-node-id="${id}"] > .oaf-shape`);

/**
 * The outline's drawn size: the SVG covers its node's box, so the shape is not a token on a corner.
 * It polls, because the outline follows its box a moment after the box's own size changes: in WebKit it was
 * still the earlier size for 0.1 to 0.5 s after the diagram showed.
 */
async function coversItsNode(shape: Locator) {
  await expect(async () => {
    const [svg, host] = await shape.evaluate((el) => [el.getBoundingClientRect(), el.parentElement!.getBoundingClientRect()].map((r) => [Math.round(r.width), Math.round(r.height)]));
    expect(svg).toEqual(host);
  }).toPass({ timeout: 5_000 });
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

/** Whether two boxes overlap. */
const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test("legend_on_the_workflow_page_opens_down_from_the_top_right_clear_of_the_controls", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  const dock = page.locator(".react-flow__panel.oaf-legend-dock");
  await expect(dock).toHaveClass(/top/);
  await dock.getByRole("button", { name: "Legend" }).click();
  const panel = (await dock.locator(".oaf-legend__panel").boundingBox())!;
  const controls = (await page.locator(".react-flow__controls").boundingBox())!;
  const button = (await dock.getByRole("button", { name: "Legend" }).boundingBox())!;
  expect(overlap(panel, controls)).toBe(false);
  // Below its button.
  expect(panel.y).toBeGreaterThanOrEqual(button.y + button.height);
});

test("on_a_phone_the_list_view_has_the_legend_too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/ds-gallery.html?canvas=run`);
  const outline = page.locator("section[data-mode]").filter({ has: page.getByRole("heading", { name: /^Outline of / }) });
  const legend = outline.locator(".oaf-legend");
  await legend.getByRole("button", { name: "Legend" }).click();
  await expect(legend.getByRole("list", { name: "Shapes" })).toBeVisible();
  await expect(legend.getByRole("list", { name: "Run states" })).toBeVisible();
});

test("a_port_label_on_a_slanted_side_stays_inside_the_outline", async ({ page }) => {
  await openCanvas(page, "readonly");
  // The person's trapezoid narrows towards the bottom, where "rejected" sits.
  const node = page.locator('[data-node="approve"]');
  const label = (await node.locator('[data-port-label="rejected"]').boundingBox())!;
  const box = (await node.boundingBox())!;
  const zoom = box.width / 224;
  // The outline's right edge at the label's height, in screen pixels: 12 px in at the bottom, scaled.
  const share = (label.y + label.height / 2 - box.y) / box.height;
  const edge = box.x + box.width - 12 * share * zoom;
  expect(label.x + label.width).toBeLessThan(edge - 4 * zoom);
});

test("legend_on_the_agent_page_at_the_end_of_the_tools_row", async ({ page }) => {
  await openAgent(page, "Triage bot");
  const tools = page.getByRole("group", { name: "Diagram tools" });
  await tools.getByRole("button", { name: "Legend" }).click();
  await expect(tools.getByRole("list", { name: "Shapes" }).getByRole("listitem")).toHaveText(["Start", "Agent", "Tool or connection", "End"]);
  await page.keyboard.press("Escape");
  await expect(tools.getByRole("button", { name: "Legend" })).toBeFocused();
});

test("on_a_phone_the_agent_tools_row_sits_beside_the_menu_and_the_legend_opens_from_more", async ({ page }) => {
  // Opened at phone size, as a phone does: the panel is the bottom sheet, the tools are in the top bar.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/ds-gallery.html?screens&providers&profile&at=${encodeURIComponent("/agents")}`);
  await page.locator("#main").getByRole("link", { name: "Triage bot", exact: true }).click();
  await expect(page.getByRole("region", { name: "Agent diagram" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  const tools = page.getByRole("group", { name: "Diagram tools" });
  await expect(tools.getByRole("radiogroup", { name: "Show the agent as" })).toBeVisible();
  // One line, on the Menu button's line and after it, inside the screen; nothing over the diagram.
  const menu = await page.getByRole("button", { name: "Menu", exact: true }).boundingBox();
  const row = await tools.boundingBox();
  expect(row!.x).toBeGreaterThanOrEqual(menu!.x + menu!.width);
  expect(Math.abs(row!.y + row!.height / 2 - (menu!.y + menu!.height / 2))).toBeLessThanOrEqual(2);
  expect(row!.x + row!.width).toBeLessThanOrEqual(390);
  const diagram = await page.locator(".oaf-ad__scroll").boundingBox();
  expect(diagram!.y).toBeGreaterThanOrEqual(row!.y + row!.height);
  await expect(tools.getByRole("button", { name: "Legend" })).toHaveCount(0);
  // The Legend is the first item of More; it opens across the screen and closes back on More.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Legend" }).click();
  const legend = page.getByRole("group", { name: "What the diagram shows" });
  await expect(legend).toBeFocused();
  const box = await legend.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await legend.getByRole("button", { name: "Close the legend" }).click();
  await expect(legend).toBeHidden();
  await expect(page.getByRole("button", { name: "More actions" })).toBeFocused();
});

/**
 * Opens "Triage bot" (`agt_3` in `?profile`) at a width, the root text scaled (`scale` %, as a browser's text size
 * does). Straight to its address: a click on the list's link can land before the harness takes over and leave it.
 */
async function openAgentAt(page: Page, width: number, scale = 100, stageMayBeCovered = false) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto(`/ds-gallery.html?screens&providers&profile&at=${encodeURIComponent("/agents/agt_3")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Triage bot" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  // Where the open panel covers the stage (review 313c P2-1) the diagram is drawn but hidden under it.
  const diagram = page.getByRole("region", { name: "Agent diagram", includeHidden: stageMayBeCovered });
  if (stageMayBeCovered) await expect(diagram.getByTestId("run-picker-trigger")).toBeAttached({ timeout: FIRST_PAINT_MS });
  else await expect(diagram).toBeVisible({ timeout: FIRST_PAINT_MS });
  if (scale !== 100) await page.evaluate((s) => (document.documentElement.style.fontSize = `${s}%`), scale);
}

/** Whether a press at the middle of `target` lands on it (nothing, a ribbon say, sits over it). */
const pressable = (target: Locator) =>
  target.evaluate((el) => {
    const b = el.getBoundingClientRect();
    const at = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return !!at && el.contains(at);
  });

for (const width of [600, 768, 834]) {
  test(`at ${width} px the agent tools row is clear of both ribbons, the panel closed (review 313 P1-1)`, async ({ page }) => {
    // At 600 px the open panel covers the stage until it is closed (review 313c P2-1).
    await openAgentAt(page, width, 100, true);
    // Below 960 px the open panel lies over the stage; closed, its ribbon floats at the stage's end.
    await page.getByRole("button", { name: "Close panel" }).click();
    const region = page.getByRole("region", { name: "Agent panel", includeHidden: true });
    await expect(region).toHaveAttribute("data-state", "closed");
    // Once it has slid out (its exit motion), and its ribbon has come in.
    await expect(region).toBeHidden();
    await expect(page.getByRole("button", { name: "Chat", exact: true })).toBeVisible();
    const tools = page.getByRole("group", { name: "Diagram tools" });
    const menu = (await page.getByRole("button", { name: "Menu", exact: true }).boundingBox())!;
    const row = (await tools.boundingBox())!;
    expect(row.x).toBeGreaterThanOrEqual(menu.x + menu.width);
    for (const control of [tools.getByTestId("run-picker-trigger"), tools.getByRole("button", { name: "Legend" })]) {
      await expect.poll(() => pressable(control)).toBe(true);
    }
  });
}

for (const width of [768, 900]) {
  test(`at ${width} px with the panel open the tools row is clear of it, and its Legend opens from More over the diagram (review 313b P1-1)`, async ({ page }) => {
    await openAgentAt(page, width);
    await expect(page.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "open");
    const tools = page.getByRole("group", { name: "Diagram tools" });
    // The segments' labels are what is pressed (each radio sits under its label, segmented.css).
    for (const control of [tools.getByTestId("run-picker-trigger"), tools.locator(".oaf-segmented__item").first(), tools.locator(".oaf-segmented__item").last()]) {
      await expect.poll(() => pressable(control)).toBe(true);
    }
    // No Legend button under the panel: it is the first item of the panel's More.
    await expect(tools.getByRole("button", { name: "Legend" })).toHaveCount(0);
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Legend" }).click();
    const legend = page.getByRole("group", { name: "What the diagram shows" });
    await expect(legend).toBeFocused();
    // The panel closed to show it: nothing is over it.
    await expect(page.getByRole("region", { name: "Agent panel", includeHidden: true })).toHaveAttribute("data-state", "closed");
    await expect.poll(() => pressable(legend.getByRole("button", { name: "Close the legend" }))).toBe(true);
    // Closed, focus goes to the row's Legend button (More went with the panel).
    await legend.getByRole("button", { name: "Close the legend" }).click();
    await expect(tools.getByRole("button", { name: "Legend" })).toBeFocused();
  });
}

for (const [width, scale] of [[600, 100], [639, 100], [700, 200], [768, 200]]) {
  test(`at ${width} px and ${scale} % text with the panel open, no control of the tools row is under the panel (review 313c P2-1)`, async ({ page }) => {
    await openAgentAt(page, width, scale, true);
    const panel = page.getByRole("region", { name: "Agent panel" });
    await expect(panel).toHaveAttribute("data-state", "open");
    const tools = page.getByRole("group", { name: "Diagram tools", includeHidden: true });
    const controls = [tools.getByTestId("run-picker-trigger"), tools.getByTestId("run-picker-all"), tools.locator(".oaf-segmented__item").first(), tools.locator(".oaf-segmented__item").last()];
    // Each control is either pressable where it is drawn, or not shown at all (the panel covers the stage then).
    for (const control of controls) {
      await expect
        .poll(async () => (!(await control.isVisible()) ? "not shown" : (await pressable(control)) ? "pressable" : "under something"), { message: `${await control.getAttribute("data-testid") ?? await control.textContent()}` })
        .not.toBe("under something");
    }
    // The panel's own controls and the Menu button stay pressable.
    await expect.poll(() => pressable(page.getByRole("button", { name: "Close panel" }))).toBe(true);
    await expect.poll(() => pressable(page.getByRole("button", { name: "Menu", exact: true }))).toBe(true);
  });
}

test("in the builder at 768 px with its panel open, the Legend button stays in its row, clear of the panel (review 313b P1-1)", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 844 });
  await visitNewAgent(page);
  await startAgentBuild(page, "Answer questions about our refund policy.");
  const tools = page.getByRole("group", { name: "Diagram tools" });
  await expect.poll(() => pressable(tools.getByRole("button", { name: "Legend" }))).toBe(true);
});

test("at 768 px and 150 % text, closing the panel leaves the page where it is: the run picker is clear of Menu (review 313b P2-1)", async ({ page }) => {
  await openAgentAt(page, 768, 150);
  await page.getByRole("button", { name: "Close panel" }).click();
  const region = page.getByRole("region", { name: "Agent panel", includeHidden: true });
  await expect(region).toHaveAttribute("data-state", "closed");
  await expect(region).toBeHidden();
  expect(await page.locator(".oaf-agent-page").evaluate((el) => el.scrollLeft)).toBe(0);
  const menu = (await page.getByRole("button", { name: "Menu", exact: true }).boundingBox())!;
  const picker = page.getByRole("group", { name: "Diagram tools" }).getByTestId("run-picker-trigger");
  expect((await picker.boundingBox())!.x).toBeGreaterThanOrEqual(menu.x + menu.width);
  await expect.poll(() => pressable(picker)).toBe(true);
});

for (const scale of [150, 200]) {
  test(`on a phone at ${scale} % text the tools row wraps and keeps every control on screen, More too (review 313 P1-3)`, async ({ page }) => {
    await openAgentAt(page, 390, scale);
    const tools = page.getByRole("group", { name: "Diagram tools" });
    const picker = tools.getByTestId("run-picker-trigger");
    // The picker's value reads whole: never cut to a letter or two.
    expect(await picker.locator("> span").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    for (const control of [picker, tools.getByRole("radio", { name: "Diagram" }), tools.getByRole("radio", { name: "View as list" }), page.getByRole("button", { name: "More actions" })]) {
      const box = (await control.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    await expect.poll(() => pressable(page.getByRole("button", { name: "More actions" }))).toBe(true);
    // The Legend is still reached by touch.
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Legend" }).click();
    await expect(page.getByRole("group", { name: "What the diagram shows" })).toBeFocused();
  });
}

test("at 320 px the run picker still reads its value (review 313 P2-5)", async ({ page }) => {
  await openAgentAt(page, 320);
  const picker = page.getByRole("group", { name: "Diagram tools" }).getByTestId("run-picker-trigger");
  const text = picker.locator("> span");
  expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("on a phone, the Legend opened from More with the sheet open folds the sheet and shows over the diagram (review 313 P1-2)", async ({ page }) => {
  await openAgentAt(page, 390);
  await page.getByRole("button", { name: "Open Chat" }).click();
  await expect(page.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "expanded");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Legend" }).click();
  const legend = page.getByRole("group", { name: "What the diagram shows" });
  await expect(legend).toBeFocused();
  await expect(page.getByRole("region", { name: "Agent panel" })).toHaveAttribute("data-state", "peek");
  // Once the sheet has folded (its motion), nothing is over the Legend.
  await expect.poll(() => pressable(legend.getByRole("button", { name: "Close the legend" }))).toBe(true);
});

test("in the builder at 390 px the Legend button stays in its row, over no part of the diagram (review 313 P1-4)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visitNewAgent(page);
  await startAgentBuild(page, "Answer questions about our refund policy.");
  const tools = page.getByRole("group", { name: "Diagram tools" });
  const legend = (await tools.getByRole("button", { name: "Legend" }).boundingBox())!;
  const row = (await tools.boundingBox())!;
  expect(legend.y + legend.height).toBeLessThanOrEqual(row.y + row.height + 1);
  const diagram = (await page.locator(".oaf-ad__scroll").boundingBox())!;
  expect(diagram.y).toBeGreaterThanOrEqual(legend.y + legend.height);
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
  // Selected, focus is a second ring outside the selected one: tabbing onto it still shows a change.
  await step.click();
  await expect(stepShape(page, "urgent").locator(".oaf-shape__ring")).toHaveAttribute("d", /^M13,-3 /);
  await expect(stepShape(page, "urgent").locator(".oaf-shape__focus")).toHaveAttribute("d", /^M9,-7 /);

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

for (const theme of ["light", "dark"] as const) {
  test(`axe: the canvas in a run with its legend open, ${theme}`, async ({ page }) => {
    await openCanvas(page, "run");
    await inTheme(page, theme);
    const dock = page.locator(".react-flow__panel.oaf-legend-dock");
    await dock.getByRole("button", { name: "Legend" }).click();
    await expect(dock.getByRole("list", { name: "Run states" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test("high_contrast_mode_shows_the_focus_outline_in_the_system_highlight", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openCanvas(page, "readonly");
  const step = page.locator('.react-flow__node[data-id="urgent"]');
  await page.keyboard.press("Tab");
  await step.focus();
  // The outline forced colours always show comes back beside the shaped ring.
  expect(await focusDrawn(stepShape(page, "urgent"), step)).toEqual({ ring: "visible", outline: "solid" });

  await openAgent(page, "Triage bot");
  const node = page.locator('.oaf-ad__node[data-node-id="in-conversation"]');
  await page.keyboard.press("Tab");
  await node.getByRole("button").first().focus();
  const after = await node.getByRole("button").first().evaluate((b) => getComputedStyle(b, "::after").outlineStyle);
  expect(after).toBe("solid");
});

/** WCAG 2.2 SC 1.4.11 Non-text Contrast: "Visual information required to identify user interface components and states" needs at least 3:1 against adjacent colours. */
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const rgbOf = (colour: string) => colour.match(/[\d.]+/g)!.slice(0, 3).map(Number);

for (const theme of ["light", "dark"] as const) {
  test(`unused_step_outline_reaches_3_to_1_on_the_canvas_and_stays_dashed_in_${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/ds-gallery.html");
    await inTheme(page, theme);
    const tones = page.getByTestId("node-shape-tones");
    await expect(tones.locator('.oaf-shape[data-tone="unused"]')).toBeVisible({ timeout: FIRST_PAINT_MS });
    const m = await page.evaluate(() => {
      const outline = (sel: string) => getComputedStyle(document.querySelector(sel)!.querySelector(".oaf-shape__outline")!);
      const unused = outline('[data-testid="node-shape-tones"] .oaf-shape[data-tone="unused"]');
      const idle = outline('[data-testid="node-shapes"] .oaf-shape[data-tone="idle"]');
      const probe = document.createElement("div");
      probe.style.backgroundColor = "var(--oaf-color-bg-canvas)";
      document.body.append(probe);
      const canvas = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return { stroke: unused.stroke, fill: unused.fill, dash: unused.strokeDasharray, idleStroke: idle.stroke, idleDash: idle.strokeDasharray, canvas };
    });
    expect(ratio(rgbOf(m.stroke), rgbOf(m.canvas))).toBeGreaterThanOrEqual(3);
    expect(ratio(rgbOf(m.stroke), rgbOf(m.fill))).toBeGreaterThanOrEqual(3);
    // Same ink as an idle step; the dashes are what tell them apart.
    expect(m.stroke).toBe(m.idleStroke);
    expect(m.idleDash).toBe("none");
    expect(m.dash).not.toBe("none");
  });
}
