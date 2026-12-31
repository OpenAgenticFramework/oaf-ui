// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The diagram rule in a real browser (src/ds/LAYOUT.md, "Diagram edges"): every edge of every diagram (the
 * workflow canvas in each mode, and the agent diagram) is still at rest, with its calm dashes and an arrowhead at
 * the target. The dashes travel from the source to the target only while the person points at or focuses the
 * edge or one of its steps, or on a live run's edge into a working step (faster); a finished run is still. Under
 * `prefers-reduced-motion` nothing ever moves, and still dashes, the arrowhead and the mid-edge chevron keep the
 * direction. At 390 px the agent diagram's stacked stages keep one directed connector between each pair (DS-8).
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { dashTravel } from "./helpers";

interface Flow {
  name: string;
  iterations: string;
  dash: string;
  marker: string | null;
  /** The dash offset at the animation's first and last keyframes. */
  from: number | null;
  to: number | null;
  duration: number;
}

/** How each matched line is drawn: its animation, dashes, arrowhead and which way the dashes travel. */
async function flows(lines: Locator): Promise<Flow[]> {
  const drawn = await lines.evaluateAll((paths) =>
    paths.map((path) => {
      const style = getComputedStyle(path);
      return {
        name: style.animationName,
        iterations: style.animationIterationCount,
        dash: style.strokeDasharray,
        marker: path.getAttribute("marker-end"),
        duration: parseFloat(style.animationDuration) * (style.animationDuration.endsWith("ms") ? 1 : 1000),
      };
    }),
  );
  const travel = await dashTravel(lines);
  expect(travel.length, "the lines did not change between the two reads").toBe(drawn.length);
  return drawn.map((line, i) => ({ ...line, ...travel[i] }));
}

function expectFlowing(all: Flow[]) {
  expect(all.length).toBeGreaterThan(0);
  for (const f of all) {
    expect(f.name).not.toBe("none");
    expect(f.iterations).toBe("infinite");
    expect(f.dash).not.toBe("none");
    expect(f.marker).toMatch(/^url\(/);
    // From the source to the target: the dashes' offset falls, so they travel towards the path's end.
    expect(f.from).toBeGreaterThan(f.to ?? Infinity);
    expect(f.duration).toBeGreaterThan(0);
  }
}

function expectStill(all: Flow[]) {
  expect(all.length).toBeGreaterThan(0);
  for (const f of all) {
    expect(f.name).toBe("none");
    // Still dashes and the arrowhead keep pointing the way.
    expect(f.dash).not.toBe("none");
    expect(f.marker).toMatch(/^url\(/);
  }
}

/**
 * The line's flow is running and moves towards the target: with the animation's own clock (`currentTime`) set to
 * two points a tenth of a cycle apart, the dash offset falls by a small step (modulo one dash plus gap, the
 * keyframes' span), as the dashes travel along the path towards its end. Reading the clock, not the wall time,
 * keeps the check true on a loaded machine where timers fire late.
 */
async function expectMovesTowardsTarget(line: Locator) {
  const span = (await dashTravel(line))[0]?.from ?? 0;
  const { running, first, second } = await line.evaluate((p) => {
    const animation = p.getAnimations().find((a): a is CSSAnimation => "animationName" in a);
    if (!animation) return { running: false, first: 0, second: 0 };
    const running = animation.playState === "running";
    const cycle = Number(animation.effect?.getTiming().duration ?? 0);
    const read = () => parseFloat(getComputedStyle(p).strokeDashoffset);
    const was = animation.currentTime;
    animation.pause();
    animation.currentTime = cycle * 0.2;
    const first = read();
    animation.currentTime = cycle * 0.3;
    const second = read();
    animation.currentTime = was;
    animation.play();
    return { running, first, second };
  });
  expect(running).toBe(true);
  expect(span).toBeGreaterThan(0);
  const fell = (((first - second) % span) + span) % span;
  expect(fell).toBeGreaterThan(0);
  expect(fell).toBeLessThan(span / 2);
}

/** The line's dash offset does not change over `ms`. */
async function expectStandsStill(line: Locator, ms = 300) {
  const read = () => line.evaluate((p) => getComputedStyle(p).strokeDashoffset);
  const first = await read();
  await line.page().waitForTimeout(ms);
  expect(await read()).toBe(first);
}

const canvasLines = (page: Page) => page.locator(".oaf-canvas .react-flow__edge .react-flow__edge-path");

async function openCanvas(page: Page, variant: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?canvas=${variant}`);
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await expect(page.locator(".react-flow__edge-path").first()).toBeAttached();
  // The pointer starts away from the diagram.
  await page.mouse.move(0, 0);
}

for (const variant of ["edit", "readonly"]) {
  test(`canvas_edges_are_still_at_rest_with_an_arrowhead_${variant}`, async ({ page }) => {
    await openCanvas(page, variant);
    expectStill(await flows(canvasLines(page)));
    await expectStandsStill(canvasLines(page).first());
  });

  test(`canvas_hover_on_a_step_runs_its_edges_source_to_target_${variant}`, async ({ page }) => {
    await openCanvas(page, variant);
    // A step with edges: hovering it lights the edges into and out of it, and only those.
    const lit = page.locator(".react-flow__edge.oaf-edge-lit .react-flow__edge-path");
    const nodes = page.locator(".react-flow__node");
    for (let i = 0; i < (await nodes.count()) && (await lit.count()) === 0; i++) await nodes.nth(i).hover();
    await expect(lit.first()).toBeAttached();
    expectFlowing(await flows(lit));
    await expectMovesTowardsTarget(lit.first());
    expectStill(await flows(page.locator(".react-flow__edge:not(.oaf-edge-lit) .react-flow__edge-path")));
    // The pointer leaves: still again.
    await page.mouse.move(0, 0);
    await expect(page.locator(".react-flow__edge.oaf-edge-lit")).toHaveCount(0);
    expectStill(await flows(canvasLines(page)));
  });
}

test("canvas_hover_on_an_edge_runs_that_edge", async ({ page }) => {
  await openCanvas(page, "readonly");
  const path = canvasLines(page).first();
  const at = await path.evaluate((p) => {
    const g = p as SVGGeometryElement;
    const mid = g.getPointAtLength(g.getTotalLength() / 2);
    const screen = new DOMPoint(mid.x, mid.y).matrixTransform(g.getScreenCTM() ?? undefined);
    return { x: screen.x, y: screen.y };
  });
  await page.mouse.move(at.x, at.y);
  expectFlowing(await flows(path));
  await expectMovesTowardsTarget(path);
});

test("canvas_keyboard_focus_on_a_step_runs_its_edges", async ({ page }) => {
  await openCanvas(page, "readonly");
  // Tab to the first step: focus by keyboard, `:focus-visible`.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.classList.contains("react-flow__node") ?? false)) break;
  }
  await expect(page.locator(".react-flow__node:focus-visible")).toHaveCount(1);
  const lit = page.locator(".react-flow__edge.oaf-edge-lit .react-flow__edge-path");
  await expect(lit.first()).toBeAttached();
  expectFlowing(await flows(lit));
  await expectMovesTowardsTarget(lit.first());
});

test("canvas_blur_clears_the_lit_edges", async ({ page }) => {
  await openCanvas(page, "readonly");
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.classList.contains("react-flow__node") ?? false)) break;
  }
  await expect(page.locator(".react-flow__edge.oaf-edge-lit").first()).toBeAttached();
  // Focus leaves the diagram: nothing stays lit, nothing moves.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(page.locator(".react-flow__edge.oaf-edge-lit")).toHaveCount(0);
  expectStill(await flows(canvasLines(page)));
});

test("canvas_a_focused_step_someone_else_deletes_lights_nothing_and_the_hovered_step_runs_its_edges", async ({ page }) => {
  // A viewer of a draft another person holds: the holder's save takes the focused step away from outside the
  // canvas, with no blur and no React Flow removal, so only the canvas' check that the step still exists stops the
  // stale focus outranking the hover (Canvas.tsx, "A step that is gone ... lights nothing").
  type Graph = { nodes: { id: string; kind: { slug: string; version: number }; settings: object; position: { x: number; y: number }; mode: string }[]; edges: { from_node: string; from_port: string; to_node: string; to_port: string }[] };
  const holderEdit = (edit: "add" | "remove") =>
    page.evaluate((edit) => {
      const w = window as unknown as { __oafWorkflowHolderEdit(fn: (g: Graph) => void): void };
      w.__oafWorkflowHolderEdit((g) => {
        if (edit === "add") {
          g.nodes.push({ id: "archive", kind: { slug: "output.write_file", version: 1 }, settings: {}, position: { x: 560, y: 0 }, mode: "per_item" });
          g.edges.push({ from_node: "notify", from_port: "main", to_node: "archive", to_port: "main" });
        } else {
          g.nodes = g.nodes.filter((n) => n.id !== "archive");
          g.edges = g.edges.filter((e) => e.to_node !== "archive" && e.from_node !== "archive");
        }
      });
    }, edit);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?screens&workflows&theme=light&at=${encodeURIComponent("/workflows")}`);
  await page.locator("#main").getByRole("link", { name: "Invoice review", exact: true }).click();
  await expect(page.getByTestId("workflow-lock")).toBeVisible({ timeout: 15_000 });
  await holderEdit("add");
  // The viewer re-reads every 2 to 3 s.
  await expect(page.locator(".react-flow__node")).toHaveCount(3, { timeout: 5_000 });
  await expect(page.locator(".react-flow__edge")).toHaveCount(2);
  await page.mouse.move(0, 0);
  // Tab to the new step: keyboard focus, `:focus-visible`.
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.id === "archive")) break;
  }
  await expect(page.locator('.react-flow__node[data-id="archive"]:focus-visible')).toHaveCount(1);
  // The pointer on the first step: the focus outranks it, so only the focused step's edge is lit.
  await page.locator('.react-flow__node[data-id="start"]').hover();
  const lit = page.locator(".react-flow__edge.oaf-edge-lit .react-flow__edge-path");
  await expect(lit).toHaveCount(1);
  await expect(page.locator('.react-flow__edge.oaf-edge-lit[data-id*="archive"], .react-flow__edge.oaf-edge-lit[data-testid*="archive"]')).toHaveCount(1);

  await holderEdit("remove");
  await expect(page.locator(".react-flow__node")).toHaveCount(2, { timeout: 5_000 });
  // The step under the pointer lights its own edge now, input to output.
  await expect(lit).toHaveCount(1);
  await expect(page.locator('.react-flow__edge.oaf-edge-lit[data-id*="archive"], .react-flow__edge.oaf-edge-lit[data-testid*="archive"]')).toHaveCount(0);
  expectFlowing(await flows(lit));
  await expectMovesTowardsTarget(lit.first());
});

test("canvas_keyboard_focus_on_an_edge_runs_that_edge", async ({ page }) => {
  await openCanvas(page, "readonly");
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.classList.contains("react-flow__edge") ?? false)) break;
  }
  const edge = page.locator(".react-flow__edge:focus-visible");
  await expect(edge).toHaveCount(1);
  const path = edge.locator(".react-flow__edge-path");
  expectFlowing(await flows(path));
  await expectMovesTowardsTarget(path);
});

test("canvas_live_run_flows_on_the_running_edge_only_and_faster", async ({ page }) => {
  await openCanvas(page, "run");
  const running = page.locator(".react-flow__edge.oaf-edge-running .react-flow__edge-path");
  await expect(running.first()).toBeAttached();
  const [live] = await flows(running);
  expectFlowing([live]);
  await expectMovesTowardsTarget(running.first());
  // The other edges of the run (passed, not reached) are still, each in its own colour and arrowhead.
  const [idle] = await flows(page.locator(".react-flow__edge:not(.oaf-edge-passed):not(.oaf-edge-running) .react-flow__edge-path"));
  const [passed] = await flows(page.locator(".react-flow__edge.oaf-edge-passed .react-flow__edge-path"));
  expectStill([idle, passed]);
  const stroke = (cls: string) => page.locator(`.react-flow__edge.${cls} .react-flow__edge-path`).first().evaluate((p) => getComputedStyle(p).stroke);
  const strokes = new Set([await stroke("oaf-edge-flow:not(.oaf-edge-passed):not(.oaf-edge-running)"), await stroke("oaf-edge-passed"), await stroke("oaf-edge-running")]);
  expect(strokes.size).toBe(3);
  expect(new Set([idle.marker, passed.marker, live.marker]).size).toBe(3);
  // Faster than the calm flow a hover shows.
  const calmLines = page.locator(".react-flow__edge.oaf-edge-lit:not(.oaf-edge-running) .react-flow__edge-path");
  const nodes = page.locator(".react-flow__node");
  for (let i = 0; i < (await nodes.count()) && (await calmLines.count()) === 0; i++) await nodes.nth(i).hover();
  const [calm] = await flows(calmLines);
  expect(calm).toBeTruthy();
  expectFlowing([calm]);
  expect(live.duration).toBeLessThan(calm.duration);
});

test("canvas_edges_never_move_under_reduced_motion_and_keep_arrowheads_and_chevrons", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openCanvas(page, "run");
  expectStill(await flows(canvasLines(page)));
  // Not on the live run's edge, not on hover.
  await page.locator(".react-flow__node").first().hover();
  expectStill(await flows(canvasLines(page)));
  await expectStandsStill(page.locator(".react-flow__edge.oaf-edge-running .react-flow__edge-path").first());
  const edges = await page.locator(".react-flow__edge").count();
  await expect(page.getByTestId("edge-mid")).toHaveCount(edges);
  await expect(page.getByTestId("edge-mid").first()).toBeVisible();
});

test("canvas_chevrons_are_not_drawn_while_motion_is_allowed", async ({ page }) => {
  await openCanvas(page, "run");
  await expect(page.getByTestId("edge-mid")).toHaveCount(0);
});

const agentNode = (page: Page) => page.locator('.oaf-ad__graph [data-node-id="agent"]').first();

async function openAgentDiagram(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?screens&providers&profile&at=${encodeURIComponent("/agents")}`);
  await page.locator("#main").getByRole("link", { name: "Triage bot", exact: true }).click();
  await expect(page.getByRole("region", { name: "Agent diagram" })).toBeVisible();
  await expect(page.locator(".oaf-ad__line").first()).toBeAttached();
  await page.mouse.move(0, 0);
}

test("agent_diagram_lines_are_still_at_rest_with_an_arrowhead", async ({ page }) => {
  await openAgentDiagram(page);
  expectStill(await flows(page.locator(".oaf-ad__line")));
  await expectStandsStill(page.locator(".oaf-ad__line").first());
});

test("agent_diagram_hover_on_a_node_runs_its_lines_source_to_target", async ({ page }) => {
  await openAgentDiagram(page);
  await agentNode(page).hover();
  const lit = page.locator(".oaf-ad__line[data-active]");
  await expect(lit.first()).toBeAttached();
  expectFlowing(await flows(lit));
  await expectMovesTowardsTarget(lit.first());
  expectStill(await flows(page.locator(".oaf-ad__line:not([data-active])")));
});

test("agent_diagram_keyboard_focus_lights_a_node_and_keeps_it_when_the_pointer_leaves", async ({ page }) => {
  await openAgentDiagram(page);
  const lit = page.locator(".oaf-ad__line[data-active]");
  await expect(lit).toHaveCount(0);
  // Tab to the agent node's button: keyboard focus, `:focus-visible`.
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.closest('.oaf-ad__graph [data-node-id="agent"]') != null)) break;
  }
  await expect(page.locator('.oaf-ad__graph [data-node-id="agent"] :focus-visible')).toHaveCount(1);
  await expect(lit.first()).toBeAttached();
  // The pointer comes and goes: the keyboard highlight stays.
  await page.locator('.oaf-ad__graph [data-node-id]').last().hover();
  await page.mouse.move(0, 0);
  await expect(lit.first()).toBeAttached();
  // Focus leaves the diagram: nothing stays lit.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(lit).toHaveCount(0);
});

test("agent_diagram_a_click_focus_lights_nothing_once_the_pointer_leaves", async ({ page }) => {
  await openAgentDiagram(page);
  const lit = page.locator(".oaf-ad__line[data-active]");
  // The pointer presses the node's button (focus by pointer, no :focus-visible) and is let go away from it, so nothing
  // opens and the focus stays: the light follows the pointer only, unlike keyboard focus.
  await agentNode(page).locator("button").first().hover();
  await page.mouse.down();
  await page.mouse.move(0, 0);
  await page.mouse.up();
  expect(await page.evaluate(() => document.activeElement?.closest('.oaf-ad__graph [data-node-id="agent"]') != null)).toBe(true);
  await expect(page.locator('.oaf-ad__graph [data-node-id="agent"] :focus-visible')).toHaveCount(0);
  await expect(lit).toHaveCount(0);
  expectStill(await flows(page.locator(".oaf-ad__line")));
});

test("agent_diagram_live_edge_flows_while_live_then_the_diagram_is_still", async ({ page }) => {
  await openAgentDiagram(page);
  const form = page.getByRole("form", { name: "Message Triage bot" });
  await form.getByLabel("Your message").fill("Where is my order?");
  await form.getByRole("button", { name: "Send" }).click();
  await page.mouse.move(0, 0);
  const flow = page.getByTestId("edge-flow");
  await expect(flow).toHaveCount(1, { timeout: 5000 });
  await expect(flow).toHaveCSS("animation-name", /oaf-ad-edge-flow/);
  // The run is over: nothing moves.
  await expect(flow).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(async () => (await flows(page.locator(".oaf-ad__line"))).every((f) => f.name === "none")).toBe(true);
});

test("agent_diagram_lines_never_move_under_reduced_motion_and_keep_arrowheads_and_chevrons", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAgentDiagram(page);
  expectStill(await flows(page.locator(".oaf-ad__line")));
  await agentNode(page).hover();
  expectStill(await flows(page.locator(".oaf-ad__line")));
  expect(await page.getByTestId("edge-mid").count()).toBeGreaterThan(0);
  await expect(page.getByTestId("edge-mid").first()).toBeVisible();
});

/** The agent page at 390 px, as a phone opens it: the stages stacked, the sheet at its peek. */
async function openAgentDiagramOnPhone(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/ds-gallery.html?screens&providers&profile&at=${encodeURIComponent("/agents")}`);
  await page.locator("#main").getByRole("link", { name: "Triage bot", exact: true }).click();
  await expect(page.getByRole("region", { name: "Agent diagram" })).toHaveAttribute("data-view", "diagram");
  await page.mouse.move(0, 0);
}

const stacked = (page: Page) => page.locator("[data-stacked] .oaf-ad__line");

test("agent_diagram_at_390px_draws_one_directed_connector_between_stacked_stages_still_at_rest", async ({ page }) => {
  await openAgentDiagramOnPhone(page);
  // Inputs -> Agent -> Capabilities -> Output: three connectors, and no line of the wide layout.
  await expect(stacked(page)).toHaveCount(3);
  await expect(page.locator("g[data-edge]:not([data-stacked])")).toHaveCount(0);
  // Each runs straight down from the end of a stage to the heading of the next.
  const ends = await stacked(page).evaluateAll((paths) =>
    paths.map((p) => {
      const r = p.getBoundingClientRect();
      const d = p.getAttribute("d") ?? "";
      const [, y1, y2] = /^M[\d.]+,([\d.]+) V([\d.]+)$/.exec(d) ?? [];
      return { down: Number(y2) > Number(y1), top: r.top, bottom: r.bottom };
    }),
  );
  for (const end of ends) expect(end.down).toBe(true);
  const titles = await page.locator(".oaf-ad__graph .oaf-ad__stage-title").evaluateAll((hs) => hs.map((h) => h.getBoundingClientRect().top));
  for (const [i, end] of ends.entries()) {
    expect(end.bottom).toBeLessThanOrEqual(titles[i + 1]);
    expect(end.top).toBeGreaterThan(titles[i]);
  }
  expectStill(await flows(stacked(page)));
  await expectStandsStill(stacked(page).first());
  // Nothing of the page runs sideways off the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("agent_diagram_at_390px_pointing_at_the_agent_runs_its_two_connectors_downwards", async ({ page }) => {
  await openAgentDiagramOnPhone(page);
  await agentNode(page).hover();
  const lit = page.locator("[data-stacked] .oaf-ad__line[data-active]");
  await expect(lit).toHaveCount(2);
  expectFlowing(await flows(lit));
  await expectMovesTowardsTarget(lit.first());
  expectStill(await flows(page.locator("[data-stacked] .oaf-ad__line:not([data-active])")));
});

test("agent_diagram_at_390px_under_reduced_motion_is_still_with_a_chevron_pointing_down", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAgentDiagramOnPhone(page);
  await expect(stacked(page)).toHaveCount(3);
  expectStill(await flows(stacked(page)));
  const chevrons = page.locator("[data-stacked] [data-testid='edge-mid']");
  await expect(chevrons).toHaveCount(3);
  for (const transform of await chevrons.evaluateAll((cs) => cs.map((c) => c.getAttribute("transform") ?? ""))) expect(transform).toMatch(/rotate\(90\)$/);
  await expect(chevrons.first()).toBeVisible();
});

test("agent_diagram_at_390px_a_live_run_flows_on_its_connector_then_stands_still", async ({ page }) => {
  await openAgentDiagramOnPhone(page);
  await page.getByRole("button", { name: "Open Chat" }).click();
  const form = page.getByRole("form", { name: "Message Triage bot" });
  await form.getByLabel("Your message").fill("Where is my order?");
  await form.getByRole("button", { name: "Send" }).click();
  const flow = page.locator("[data-stacked] [data-testid='edge-flow']");
  await expect(flow).toHaveCount(1, { timeout: 5000 });
  await expect(flow).toHaveCSS("animation-name", /oaf-ad-edge-flow/);
  await expect(flow).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(async () => (await flows(stacked(page))).every((f) => f.name === "none")).toBe(true);
});

