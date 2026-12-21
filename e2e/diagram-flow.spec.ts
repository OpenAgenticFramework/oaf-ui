// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The diagram rule in a real browser: every edge of every diagram (the workflow canvas in each mode, and
 * the agent diagram) always carries a flow animation that runs from its source to its target, with an
 * arrowhead at the target; a run's states stay distinct on top of it; and under `prefers-reduced-motion`
 * the motion stops while still dashes and the arrowhead keep the direction (src/ds/LAYOUT.md, "Diagram edges").
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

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
  return lines.evaluateAll((paths) =>
    paths.map((path) => {
      const style = getComputedStyle(path);
      const animation = path.getAnimations()[0] as CSSAnimation | undefined;
      const frames = (animation?.effect as KeyframeEffect | null | undefined)?.getKeyframes() ?? [];
      const offset = (i: number) => (frames[i] ? parseFloat(String(frames[i].strokeDashoffset)) : null);
      return {
        name: style.animationName,
        iterations: style.animationIterationCount,
        dash: style.strokeDasharray,
        marker: path.getAttribute("marker-end"),
        from: offset(0),
        to: offset(frames.length - 1),
        duration: parseFloat(style.animationDuration) * (style.animationDuration.endsWith("ms") ? 1 : 1000),
      };
    }),
  );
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
    // Still dashes (and a mid-edge chevron) keep pointing the way: LAYOUT.md "Diagram edges".
    expect(f.dash).not.toBe("none");
    expect(f.marker).toMatch(/^url\(/);
  }
}

const canvasLines = (page: Page) => page.locator(".oaf-canvas .react-flow__edge .react-flow__edge-path");

async function openCanvas(page: Page, variant: string) {
  await page.goto(`/ds-gallery.html?canvas=${variant}`);
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await expect(page.locator(".react-flow__edge-path").first()).toBeAttached();
}

for (const variant of ["edit", "readonly", "run"]) {
  test(`canvas_edges_always_flow_source_to_target_${variant}`, async ({ page }) => {
    await openCanvas(page, variant);
    expectFlowing(await flows(canvasLines(page)));
  });
}

test("canvas_run_states_stay_distinct_on_the_flow", async ({ page }) => {
  await openCanvas(page, "run");
  const [idle] = await flows(page.locator(".react-flow__edge:not(.oaf-edge-passed):not(.oaf-edge-running) .react-flow__edge-path"));
  const [passed] = await flows(page.locator(".react-flow__edge.oaf-edge-passed .react-flow__edge-path"));
  const [running] = await flows(page.locator(".react-flow__edge.oaf-edge-running .react-flow__edge-path"));
  expect(idle && passed && running).toBeTruthy();
  // Each in its own colour (and arrowhead), the one feeding a working step faster than the calm flow.
  const stroke = (cls: string) => page.locator(`.react-flow__edge.${cls} .react-flow__edge-path`).first().evaluate((p) => getComputedStyle(p).stroke);
  const strokes = new Set([await stroke("oaf-edge-flow:not(.oaf-edge-passed):not(.oaf-edge-running)"), await stroke("oaf-edge-passed"), await stroke("oaf-edge-running")]);
  expect(strokes.size).toBe(3);
  expect(new Set([idle.marker, passed.marker, running.marker]).size).toBe(3);
  expect(running.duration).toBeLessThan(passed.duration);
  expect(passed.duration).toBe(idle.duration);
});

test("canvas_edges_stop_under_reduced_motion_and_keep_their_arrowheads", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openCanvas(page, "run");
  expectStill(await flows(canvasLines(page)));
});

async function openAgentDiagram(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ds-gallery.html?screens&providers&profile&at=${encodeURIComponent("/agents")}`);
  await page.locator("#main").getByRole("link", { name: "Triage bot" }).click();
  await expect(page.getByRole("region", { name: "Agent diagram" })).toBeVisible();
  await expect(page.locator(".oaf-ad__line").first()).toBeAttached();
}

test("agent_diagram_lines_always_flow_source_to_target", async ({ page }) => {
  await openAgentDiagram(page);
  expectFlowing(await flows(page.locator(".oaf-ad__line")));
});

test("agent_diagram_lines_stop_under_reduced_motion_and_keep_their_arrowheads", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAgentDiagram(page);
  expectStill(await flows(page.locator(".oaf-ad__line")));
});
