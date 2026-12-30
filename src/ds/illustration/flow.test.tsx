// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A card's flow drawing (`flow.tsx`, `Illustration` with `flow`): laid out from data, by one rule. */
import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { Illustration } from "./Illustration";
import { ANSWER, drawnSteps, MAX_DRAWN_STEPS, unitsOf, type Flow, type FlowStep } from "./flow";

const kinds = (steps: FlowStep[]) => unitsOf(steps).map((u) => (u.kind === "leader" ? "…" : u.step.kind));

function drawn(flow: Flow) {
  const { container } = render(<Illustration flow={flow} draw={false} />);
  return container.querySelector<HTMLElement>(".oaf-illustration")!;
}

const TRIO: Flow = { tint: "line", input: "manual", steps: [{ kind: "agent" }], output: "document" };

test("up to three steps are drawn as they are; more draw the first, a leader and the last", () => {
  expect(MAX_DRAWN_STEPS).toBe(3);
  expect(kinds([{ kind: "tool" }])).toEqual(["tool"]);
  expect(kinds([{ kind: "agent" }, { kind: "tool" }, { kind: "approval" }])).toEqual(["agent", "tool", "approval"]);
  expect(kinds([{ kind: "agent" }, { kind: "tool" }, { kind: "agent" }, { kind: "approval" }])).toEqual(["agent", "…", "approval"]);
  const twelve: FlowStep[] = Array.from({ length: 12 }, (_, i) => ({ kind: i % 2 ? "tool" : "transform" }));
  expect(kinds(twelve)).toEqual(["transform", "…", "tool"]);
});

test("repeats of one kind in a row draw once; a step that runs per item is not a repeat of one that does not", () => {
  expect(drawnSteps([{ kind: "tool" }, { kind: "tool" }, { kind: "tool" }])).toEqual([{ kind: "tool" }]);
  expect(kinds([{ kind: "agent" }, { kind: "tool" }, { kind: "tool" }])).toEqual(["agent", "tool"]);
  expect(kinds([{ kind: "agent", each: true }, { kind: "agent" }])).toEqual(["agent", "agent"]);
});

test("the drawing is the Illustration component's: decorative, the strip size, the flow's tint, two layers and the light", () => {
  const panel = drawn(TRIO);
  expect(panel).toHaveAttribute("aria-hidden", "true");
  expect(panel).toHaveAttribute("data-illustration", "flow");
  expect(panel).toHaveAttribute("data-size", "strip");
  expect(panel).toHaveAttribute("data-tint", "line");
  // 200 by 48 drawn at 1.25x.
  const svg = panel.querySelector("svg")!;
  expect(svg).toHaveAttribute("viewBox", "0 0 200 48");
  expect(svg).toHaveAttribute("width", "250");
  expect(svg).toHaveAttribute("height", "60");
  // Still at rest: no draw-in; the trace, the dots and the light that runs only on the card's hover or focus.
  expect(panel.querySelector("[data-draw]")).toBeNull();
  expect([...svg.querySelectorAll(":scope > g > use, :scope > use")].map((u) => u.getAttribute("class"))).toEqual([
    "oaf-illustration__trace",
    "oaf-illustration__dots",
    "oaf-illustration__sweep",
  ]);
  expect(svg.querySelector(".oaf-illustration__sweep")!.getAttribute("mask")).toMatch(/^url\(#oaf-ill-.+-sweep\)$/);
  expect(drawn({ ...TRIO, tint: "blue" })).toHaveAttribute("data-tint", "blue");
});

test("a named drawing has no light: only a card's flow moves on hover", () => {
  const { container } = render(<Illustration name="empty" />);
  expect(container.querySelector(".oaf-illustration__sweep")).toBeNull();
  expect(container.querySelector(".oaf-illustration")).toHaveAttribute("data-size", "panel");
});

test("each step draws its kind; a long flow draws a leader; per item and fed-past steps carry their marks", () => {
  const panel = drawn({
    tint: "line",
    input: "schedule",
    steps: [{ kind: "agent", each: true, around: true }, { kind: "decision" }, { kind: "tool" }, { kind: "approval" }],
    output: "notify",
  });
  const steps = [...panel.querySelectorAll("[data-flow-step]")];
  expect(steps.map((g) => g.getAttribute("data-flow-step"))).toEqual(["agent", "approval"]);
  expect(panel.querySelectorAll("[data-flow-leader] circle")).toHaveLength(3);
  // The agent: its box, a box behind it (per item), the line over it (fed past), eyes and antenna.
  expect(steps[0].querySelectorAll("rect")).toHaveLength(1);
  expect(steps[0].querySelectorAll("path").length).toBeGreaterThanOrEqual(3);
  expect(steps[0].querySelectorAll("circle.nd")).toHaveLength(3);
  // The approval: a person's check under its box.
  expect(steps[1].querySelectorAll("circle:not(.nd)")).toHaveLength(1);
  // The two edges next to the leader end open (no chevron): the steps it stands for are not drawn.
  const shapes = drawn({ tint: "line", input: "manual", steps: [{ kind: "decision" }], output: "handoff" });
  expect(shapes.querySelector('[data-flow-step="decision"] path')!.getAttribute("d")).toMatch(/z$/);
});

test("an agent template's middle is its own robot, from its seed; an agent that answers in the chat ends in a bubble", () => {
  const panel = drawn({ tint: "blue", input: "chat", steps: [{ kind: "robot", robotSeed: "answers-from-documents" }], output: ANSWER });
  const robot = panel.querySelector("[data-flow-robot]")!;
  expect(robot).toHaveAttribute("data-flow-robot", "answers-from-documents");
  expect(robot.querySelectorAll("path, circle, rect").length).toBeGreaterThan(3);
  expect(panel.querySelector('path[d="M4 5h16v11h-5l-5 4v-4H4z"]')).not.toBeNull();
  // Another seed, another robot.
  const other = drawn({ tint: "blue", input: "chat", steps: [{ kind: "robot", robotSeed: "seo-check" }], output: "document" });
  expect(other.querySelector("[data-flow-robot]")!.innerHTML).not.toBe(robot.innerHTML);
});

test("an incomplete draft draws what is not built yet dim, the input and output under construction", () => {
  const panel = drawn({ tint: "line", input: "unclassified", steps: [{ kind: "unclassified" }], output: "unclassified", incomplete: true });
  expect(panel.querySelectorAll('g[opacity="0.4"]')).toHaveLength(3);
  expect(panel.querySelectorAll('circle[stroke-dasharray="3 3"]')).toHaveLength(2);
  // The same slots, published (old data): the generic symbol, not dim.
  const old = drawn({ tint: "line", input: "unclassified", steps: [{ kind: "unclassified" }], output: "unclassified" });
  expect(old.querySelectorAll('[opacity="0.4"]')).toHaveLength(0);
  expect(old.querySelectorAll('circle[stroke-dasharray="3 3"]')).toHaveLength(0);
});

test("every drawing keeps inside its view box: one size whatever the flow", () => {
  const flows: Flow[] = [
    TRIO,
    { tint: "line", input: "feed", steps: [{ kind: "loop" }, { kind: "wait" }, { kind: "transform" }], output: "report" },
    { tint: "line", input: "email", steps: Array.from({ length: 9 }, () => ({ kind: "decision" as const })), output: "external" },
    { tint: "blue", input: "chat", steps: [{ kind: "robot", robotSeed: "seo-check" }], output: "document" },
  ];
  for (const flow of flows) {
    const panel = drawn(flow);
    for (const path of panel.querySelectorAll("defs path")) {
      for (const n of (path.getAttribute("d") ?? "").matchAll(/M(-?[\d.]+) (-?[\d.]+)/g)) {
        expect(Number(n[1])).toBeGreaterThanOrEqual(0);
        expect(Number(n[1])).toBeLessThanOrEqual(200);
        expect(Number(n[2])).toBeLessThanOrEqual(48);
      }
    }
  }
});
