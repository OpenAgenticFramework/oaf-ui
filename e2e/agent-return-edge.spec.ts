// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A tool call and its result on the agent diagram**, over `FakeApi` (`?tool_moments`): runs planted at each
 * moment of a tool call (their events replayed as the service sends them) are opened on the diagram, and the
 * edge of each tool's pair that is the moment is the live one: the call out while the call is in flight, the
 * result back from when it returned until the agent's next step, neither once it moved on or the run is over.
 * The live edge flows in its own direction, the other edge of its pair is dim; under reduced motion the live
 * edge is still, dashed, with its chevron; axe in both themes.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const FIRST_PAINT_MS = 30_000;
type Moment = "call" | "result" | "next" | "parallel" | "failed" | "over";

/** Opens Research bot's diagram on the run held at `moment`. */
async function openAt(page: Page, moment: Moment, theme?: "light" | "dark") {
  await page.goto(`${HARNESS}?screens&tool_moments&at=${encodeURIComponent("/agents")}`);
  const href = await page.locator("#main").getByRole("link", { name: "Research bot", exact: true }).first().getAttribute("href", { timeout: FIRST_PAINT_MS });
  const runs = await page.evaluate(() => (window as unknown as { __oafToolMoments: Record<Moment, string> }).__oafToolMoments);
  const at = `/agents/${href!.split("/").pop()}?run=${runs[moment]}`;
  await page.goto(`${HARNESS}?screens&tool_moments${theme ? `&theme=${theme}` : ""}&at=${encodeURIComponent(at)}`);
  await expect(page.getByRole("heading", { level: 1, name: "Research bot" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(page.locator('[data-edge="agent>cap-tool-web.fetch"]')).toBeAttached({ timeout: FIRST_PAINT_MS });
}

const line = (page: Page, key: string) => page.locator(`[data-edge="${key}"] .oaf-ad__line`);
const flowOn = (page: Page, key: string) => page.locator(`[data-edge="${key}"] [data-testid="edge-flow"]`);
const CALL = "agent>cap-tool-web.fetch";
const RESULT = "cap-tool-web.fetch>agent";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("the_call_in_flight_is_the_live_edge_flowing_to_the_tool_and_its_result_edge_is_dim", async ({ page }) => {
  await openAt(page, "call");
  await expect(line(page, CALL)).toHaveAttribute("data-run", "live", { timeout: FIRST_PAINT_MS });
  await expect(flowOn(page, CALL)).toHaveCSS("animation-name", /oaf-ad-edge-flow/);
  await expect(line(page, RESULT)).toHaveAttribute("data-dim", "true");
  await expect(flowOn(page, RESULT)).toHaveCount(0);
  await expect(page.getByTestId("edge-flow")).toHaveCount(1);
});

test("the_result_back_is_the_live_edge_flowing_to_the_agent_and_the_call_is_dim", async ({ page }) => {
  await openAt(page, "result");
  await expect(line(page, RESULT)).toHaveAttribute("data-run", "live", { timeout: FIRST_PAINT_MS });
  await expect(line(page, CALL)).toHaveAttribute("data-dim", "true");
  await expect(page.getByTestId("edge-flow")).toHaveCount(1);
  // The flow runs along the result's own path, which ends at the agent: its dashes travel toward its end.
  const travel = await flowOn(page, RESULT).evaluate((path) => {
    const frames = ((path.getAnimations()[0] as CSSAnimation).effect as KeyframeEffect).getKeyframes();
    return [parseFloat(String(frames[0].strokeDashoffset)), parseFloat(String(frames[frames.length - 1].strokeDashoffset))];
  });
  expect(travel[0]).toBeGreaterThan(travel[1]);
  const ends = await line(page, RESULT).evaluate((path) => {
    const p = path as SVGPathElement;
    const end = p.getPointAtLength(p.getTotalLength());
    const agent = document.querySelector('[data-node-id="agent"]')!.getBoundingClientRect();
    const svg = p.ownerSVGElement!.getBoundingClientRect();
    return { endX: end.x + svg.left, agentRight: agent.right };
  });
  expect(Math.abs(ends.endX - ends.agentRight)).toBeLessThanOrEqual(2);
});

test("after_the_agents_next_step_both_edges_are_dim_and_the_edge_in_is_live", async ({ page }) => {
  await openAt(page, "next");
  await expect(line(page, "in-conversation>agent")).toHaveAttribute("data-run", "live", { timeout: FIRST_PAINT_MS });
  await expect(line(page, CALL)).toHaveAttribute("data-dim", "true");
  await expect(line(page, RESULT)).toHaveAttribute("data-dim", "true");
  await expect(page.locator("[data-moment]")).toHaveCount(0);
});

test("calls_side_by_side_one_result_back_one_call_in_flight", async ({ page }) => {
  await openAt(page, "parallel");
  await expect(line(page, RESULT)).toHaveAttribute("data-run", "live", { timeout: FIRST_PAINT_MS });
  await expect(line(page, "agent>cap-tool-files.read")).toHaveAttribute("data-run", "live");
  await expect(line(page, "cap-tool-files.read>agent")).toHaveAttribute("data-dim", "true");
  await expect(page.getByTestId("edge-flow")).toHaveCount(2);
});

test("a_failed_call_comes_back_red_and_flowing", async ({ page }) => {
  await openAt(page, "failed");
  const back = line(page, "cap-tool-files.read>agent");
  await expect(back).toHaveAttribute("data-run", "failed", { timeout: FIRST_PAINT_MS });
  await expect(back).toHaveAttribute("marker-end", /-head-failed\)$/);
  await expect(flowOn(page, "cap-tool-files.read>agent")).toHaveAttribute("data-run", "failed");
  await expect(line(page, "agent>cap-tool-files.read")).toHaveAttribute("data-dim", "true");
});

test("once_the_run_is_over_no_pair_is_the_moment", async ({ page }) => {
  await openAt(page, "over");
  await expect(page.locator(".oaf-ad__line[data-run='run']").first()).toBeAttached({ timeout: FIRST_PAINT_MS });
  await expect(page.getByTestId("edge-flow")).toHaveCount(0);
  await expect(line(page, CALL)).toHaveAttribute("data-dim", "true");
  await expect(line(page, RESULT)).toHaveAttribute("data-dim", "true");
});

test("the_pair_never_overlaps_its_lines_stay_apart_and_each_keeps_its_arrowhead", async ({ page }) => {
  await openAt(page, "result");
  const gap = await page.evaluate(([call, result]) => {
    const at = (key: string) => document.querySelector<SVGPathElement>(`[data-edge="${key}"] .oaf-ad__line`)!;
    const a = at(call);
    const b = at(result);
    // The nearest any point of one line comes to the other, sampled along both.
    let nearest = Infinity;
    for (let i = 0; i <= 60; i++) {
      const p = a.getPointAtLength((a.getTotalLength() * i) / 60);
      for (let j = 0; j <= 60; j++) {
        const q = b.getPointAtLength((b.getTotalLength() * j) / 60);
        nearest = Math.min(nearest, Math.hypot(p.x - q.x, p.y - q.y));
      }
    }
    return { nearest, markers: [a.getAttribute("marker-end"), b.getAttribute("marker-end")] };
  }, [CALL, RESULT]);
  expect(gap.nearest).toBeGreaterThanOrEqual(6);
  for (const m of gap.markers) expect(m).toMatch(/^url\(#.+-head/);
});

test("under_reduced_motion_the_live_result_is_still_dashed_with_its_chevron", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAt(page, "result");
  const back = line(page, RESULT);
  await expect(back).toHaveAttribute("data-run", "live", { timeout: FIRST_PAINT_MS });
  await expect(back).toHaveCSS("animation-name", "none");
  await expect(back).not.toHaveCSS("stroke-dasharray", "none");
  await expect(back).toHaveAttribute("marker-end", /-head-active\)$/);
  await expect(flowOn(page, RESULT)).toBeHidden();
  // The chevrons of both lines are drawn, the live one in the highlight, the other dim.
  await expect(page.locator(`[data-edge="${RESULT}"] [data-testid="edge-mid"]`)).toBeVisible();
  await expect(page.locator(`[data-edge="${RESULT}"] [data-testid="edge-mid"]`)).toHaveAttribute("data-run", "live");
  await expect(page.locator(`[data-edge="${CALL}"] [data-testid="edge-mid"]`)).toHaveAttribute("data-dim", "true");
});

for (const theme of ["light", "dark"] as const) {
  test(`axe_with_a_result_on_its_way_back_${theme}`, async ({ page }) => {
    await openAt(page, "result", theme);
    await inTheme(page, theme);
    await expect(line(page, RESULT)).toHaveAttribute("data-run", "live", { timeout: FIRST_PAINT_MS });
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}
