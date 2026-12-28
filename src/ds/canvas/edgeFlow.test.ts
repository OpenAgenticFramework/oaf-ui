// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The diagram rule (LAYOUT.md "Diagram edges"): every edge of every diagram is still at rest, with its
 * calm dashes and an arrowhead at the target; the dashes travel from the source to the target only on
 * hover or focus of the edge or its step, or on a live run's edge into a working step; under reduced
 * motion nothing moves and the mid-edge chevron shows. The browser check that the animation really runs
 * (and stops) is e2e/diagram-flow.spec.ts; this pins the classes and the CSS.
 */
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { edgeFlow } from "./Canvas";

// Read as text: the test run does not load stylesheets.
const canvasCss = readFileSync("src/ds/canvas/canvas.css", "utf8");
const agentCss = readFileSync("src/screens/m06/agentPage.css", "utf8");

/** The rules inside every `@media <query>` block of a stylesheet, and the stylesheet without them. */
function mediaBlocks(css: string, query: string): { inside: string; outside: string } {
  const [first, ...rest] = css.split(`@media ${query}`);
  const inside: string[] = [];
  const outside: string[] = [first];
  for (const part of rest) {
    let depth = 0;
    let end = part.length;
    for (let i = 0; i < part.length; i++) {
      if (part[i] === "{") depth++;
      if (part[i] === "}" && --depth === 0) {
        end = i;
        break;
      }
    }
    inside.push(part.slice(0, end));
    outside.push(part.slice(end + 1));
  }
  return { inside: inside.join("\n"), outside: outside.join("\n") };
}

/**
 * The declarations of the rules whose selector is or ends with this one, whitespace folded: the tests read what a rule sets,
 * not how it is laid out, so reformatting the stylesheet does not break them.
 */
function declarations(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  const fold = (s: string) => s.replace(/\s+/g, " ").trim();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    // Top-level commas only: `:is(a, b)` is one selector.
    if (!m[1].split(/,(?![^(]*\))/).map(fold).some((s) => s.endsWith(fold(selector)))) continue;
    for (const d of m[2].split(";")) {
      const at = d.indexOf(":");
      if (at > 0) out[fold(d.slice(0, at))] = fold(d.slice(at + 1));
    }
  }
  return out;
}

const reducedMotionRules = (css: string) => mediaBlocks(css, "(prefers-reduced-motion: reduce)").inside;
const motionAllowed = (css: string) => mediaBlocks(css, "(prefers-reduced-motion: no-preference)");

test("test_every_edge_is_still_with_an_arrowhead_outside_a_run", () => {
  const look = edgeFlow(undefined, "a", "b");
  expect(look.className.split(" ")).toEqual(["oaf-edge-flow"]);
  expect(look.markerEnd.type).toBe("arrowclosed");
  expect(look.markerEnd.color).toBe("var(--oaf-diagram-link-color)");
});

test("test_the_edges_of_the_step_pointed_at_or_focused_are_lit", () => {
  expect(edgeFlow(undefined, "a", "b", "a").className.split(" ")).toEqual(["oaf-edge-flow", "oaf-edge-lit"]);
  expect(edgeFlow(undefined, "a", "b", "b").className.split(" ")).toEqual(["oaf-edge-flow", "oaf-edge-lit"]);
  expect(edgeFlow(undefined, "a", "b", "c").className).toBe("oaf-edge-flow");
  expect(edgeFlow(undefined, "a", "b", null).className).toBe("oaf-edge-flow");
  // On top of a run's look, and with its arrowhead unchanged.
  const passed = edgeFlow({ a: "done", b: "done" }, "a", "b", "a");
  expect(passed.className.split(" ")).toEqual(["oaf-edge-flow", "oaf-edge-passed", "oaf-edge-lit"]);
  expect(passed.markerEnd.color).toBe("var(--oaf-diagram-edge-color-passed)");
});

test("test_run_states_stay_distinct", () => {
  const passed = edgeFlow({ a: "done", b: "done" }, "a", "b");
  const running = edgeFlow({ a: "done", b: "running" }, "a", "b");
  const asking = edgeFlow({ a: "done", b: "waiting_for_person" }, "a", "b");
  const notYet = edgeFlow({ a: "running", b: "waiting" }, "a", "b");
  // A finished run: no step is working, so no edge is running (and none moves).
  const finished = edgeFlow({ a: "done", b: "failed" }, "a", "b");
  expect(passed.className.split(" ")).toEqual(["oaf-edge-flow", "oaf-edge-passed"]);
  expect(passed.markerEnd.color).toBe("var(--oaf-diagram-edge-color-passed)");
  expect(running.className.split(" ")).toEqual(["oaf-edge-flow", "oaf-edge-running"]);
  expect(running.markerEnd.color).toBe("var(--oaf-diagram-edge-color-active)");
  expect(asking.className).toBe(running.className);
  expect(notYet.className).toBe("oaf-edge-flow");
  expect(finished.className.split(" ")).not.toContain("oaf-edge-running");
});

test("test_the_canvas_flows_only_on_hover_focus_or_a_live_run", () => {
  const { outside: rest, inside: allowed } = motionAllowed(canvasCss);
  // At rest: the still calm dashes, and no animation outside the motion-allowed block.
  expect(rest).toContain("stroke-dasharray: var(--oaf-diagram-edge-flow-calm-dash) var(--oaf-diagram-edge-flow-calm-gap)");
  expect(rest).not.toMatch(/animation: oaf-canvas-edge-flow/);
  // The flow: on hover, keyboard focus, a lit step's edges and a live run's edge, faster on the last.
  expect(declarations(allowed, ".oaf-edge-flow:is(:hover, :focus-visible, .oaf-edge-lit, .oaf-edge-running) .react-flow__edge-path").animation).toBe(
    "oaf-canvas-edge-flow var(--oaf-diagram-edge-flow-calm-duration) linear infinite",
  );
  expect(declarations(allowed, ".oaf-edge-flow.oaf-edge-running .react-flow__edge-path")["animation-duration"]).toBe("var(--oaf-diagram-edge-flow-duration)");
});

test("test_the_agent_diagram_flows_only_on_a_lit_node_or_its_live_edge", () => {
  const { outside: rest, inside: allowed } = motionAllowed(agentCss);
  expect(rest).toContain("stroke-dasharray: var(--oaf-diagram-edge-flow-calm-dash) var(--oaf-diagram-edge-flow-calm-gap)");
  expect(rest).not.toMatch(/animation: oaf-ad-edge-calm/);
  expect(declarations(allowed, ".oaf-ad__line[data-active]").animation).toBe("oaf-ad-edge-calm var(--oaf-diagram-edge-flow-calm-duration) linear infinite");
  // The live edge's own flow stays, inside the motion-allowed block too (hidden under reduced motion, below).
  expect(rest).not.toMatch(/animation: oaf-ad-edge-flow/);
  expect(declarations(allowed, ".oaf-ad__flow").animation).toBe("oaf-ad-edge-flow var(--oaf-diagram-edge-flow-duration) linear infinite");
});

test("test_nothing_moves_under_reduced_motion_and_the_chevron_shows", () => {
  for (const [css, line] of [
    [canvasCss, ".react-flow__edge.oaf-edge-flow .react-flow__edge-path"],
    [agentCss, ".oaf-ad__line[data-active]"],
  ] as const) {
    const reduced = reducedMotionRules(css);
    expect(reduced).toContain(line);
    // The dashes stay, still (no `stroke-dasharray: none`), and the mid-edge chevron shows.
    expect(reduced).toMatch(/animation: none;/);
    expect(reduced).not.toMatch(/stroke-dasharray: none/);
    expect(reduced).toMatch(/\.oaf-(edge-mid|ad__mid) \{\s*display: inline;/);
  }
  expect(declarations(reducedMotionRules(agentCss), ".oaf-ad__flow").display).toBe("none");
});
