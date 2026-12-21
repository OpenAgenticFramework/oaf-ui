// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The diagram rule: every edge of every diagram always carries the flow from its source to its target,
 * keeps an arrowhead at the target, and stops moving under reduced motion. The browser check that the
 * animation really runs (and stops) is e2e/diagram-flow.spec.ts; this pins the classes and the CSS.
 */
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { edgeFlow } from "./Canvas";

// Read as text: the test run does not load stylesheets.
const canvasCss = readFileSync("src/ds/canvas/canvas.css", "utf8");
const agentCss = readFileSync("src/screens/m06/agentPage.css", "utf8");

/** The rules inside every `@media (prefers-reduced-motion: reduce)` block of a stylesheet. */
function reducedMotionRules(css: string): string {
  return css
    .split("@media (prefers-reduced-motion: reduce)")
    .slice(1)
    .map((rest) => {
      let depth = 0;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === "{") depth++;
        if (rest[i] === "}" && --depth === 0) return rest.slice(0, i);
      }
      return rest;
    })
    .join("\n");
}

test("test_every_edge_carries_the_flow_and_an_arrowhead_outside_a_run", () => {
  const look = edgeFlow(undefined, "a", "b");
  expect(look.className.split(" ")).toContain("oaf-edge-flow");
  expect(look.markerEnd.type).toBe("arrowclosed");
  expect(look.markerEnd.color).toBe("var(--oaf-diagram-link-color)");
});

test("test_run_states_stay_distinct_on_top_of_the_flow", () => {
  const passed = edgeFlow({ a: "done", b: "done" }, "a", "b");
  const running = edgeFlow({ a: "done", b: "running" }, "a", "b");
  const asking = edgeFlow({ a: "done", b: "waiting_for_person" }, "a", "b");
  const notYet = edgeFlow({ a: "running", b: "waiting" }, "a", "b");
  expect(passed.className.split(" ")).toEqual(["oaf-edge-flow", "oaf-edge-passed"]);
  expect(passed.markerEnd.color).toBe("var(--oaf-diagram-edge-color-passed)");
  expect(running.className.split(" ")).toEqual(["oaf-edge-flow", "oaf-edge-running"]);
  expect(running.markerEnd.color).toBe("var(--oaf-diagram-edge-color-active)");
  expect(asking.className).toBe(running.className);
  expect(notYet.className).toBe("oaf-edge-flow");
});

test("test_the_flow_runs_from_tokens_and_stops_under_reduced_motion", () => {
  for (const [css, line] of [
    [canvasCss, ".react-flow__edge.oaf-edge-flow .react-flow__edge-path"],
    [agentCss, ".oaf-ad__line"],
  ] as const) {
    expect(css).toMatch(/animation: oaf-[a-z-]+ var\(--oaf-diagram-edge-flow-calm-duration\) linear infinite/);
    expect(css).toContain("stroke-dasharray: var(--oaf-diagram-edge-flow-calm-dash) var(--oaf-diagram-edge-flow-calm-gap)");
    const reduced = reducedMotionRules(css);
    expect(reduced).toContain(line);
    // The dashes stay, still (no `stroke-dasharray: none`), and the mid-edge chevron shows.
    expect(reduced).toMatch(/animation: none;/);
    expect(reduced).not.toMatch(/stroke-dasharray: none/);
    expect(reduced).toMatch(/\.oaf-(edge-mid|ad__mid) \{\s*display: inline;/);
  }
});
