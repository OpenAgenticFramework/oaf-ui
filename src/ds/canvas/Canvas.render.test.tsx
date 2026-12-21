// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import type { RunNodeState } from "../patterns/StatusBadge";
import { Canvas, DefaultNodeContent } from "./Canvas";
import { CATALOGUE_V1 } from "./fixtures";
import type { WorkflowGraph } from "./graph";
import type { CanvasNodeContentProps } from "./types";

/** How many times each node's inside was drawn, by node id. */
const renders = new Map<string, number>();
function CountingContent(props: CanvasNodeContentProps) {
  renders.set(props.node.id, (renders.get(props.node.id) ?? 0) + 1);
  return <DefaultNodeContent {...props} />;
}

const GRAPH: WorkflowGraph = {
  nodes: Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, kind: { slug: "data.set", version: 1 }, settings: {}, position: { x: i * 300, y: 0 }, mode: "per_item" as const })),
  edges: Array.from({ length: 11 }, (_, i) => ({ from_node: `n${i}`, from_port: "main", to_node: `n${i + 1}`, to_port: "main" })),
};

function allWaiting(): Record<string, RunNodeState> {
  return Object.fromEntries(GRAPH.nodes.map((n) => [n.id, "waiting" as const]));
}

test("test_only_changed_nodes_rerender", async () => {
  const i18n = createI18n("en");
  const draw = (states: Record<string, RunNodeState>) => (
    <I18nextProvider i18n={i18n}>
      <div style={{ width: 800, height: 600 }}>
        <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="run" states={states} label="Run" nodeComponent={CountingContent} />
      </div>
    </I18nextProvider>
  );
  const view = render(draw(allWaiting()));
  await act(async () => {});
  expect([...renders.keys()].sort()).toEqual(GRAPH.nodes.map((n) => n.id).sort());

  // A new states object, as each poll makes, where only n3 moved: only n3 is drawn again.
  const before = new Map(renders);
  view.rerender(draw({ ...allWaiting(), n3: "running" }));
  await act(async () => {});
  const redrawn = GRAPH.nodes.map((n) => n.id).filter((id) => renders.get(id) !== before.get(id));
  expect(redrawn).toEqual(["n3"]);

  // The same states again, in yet another object: nothing is drawn.
  const settled = new Map(renders);
  view.rerender(draw({ ...allWaiting(), n3: "running" }));
  await act(async () => {});
  expect(GRAPH.nodes.map((n) => n.id).filter((id) => renders.get(id) !== settled.get(id))).toEqual([]);
});

test("a step in `unused` is drawn in the dashed, muted frame with its meta under its content; a run's state wins (oaf-ui#134)", async () => {
  const i18n = createI18n("en");
  const meta = ({ node }: CanvasNodeContentProps) => (node.id === "n0" ? <span>Paused</span> : null);
  const draw = (states?: Record<string, RunNodeState>) => (
    <I18nextProvider i18n={i18n}>
      <div style={{ width: 800, height: 600 }}>
        <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode={states ? "run" : "readonly"} states={states} label="Flow" nodeMeta={meta} unused={new Set(["n0"])} />
      </div>
    </I18nextProvider>
  );
  const view = render(draw());
  await act(async () => {});
  const frame = (id: string) => view.container.querySelector<HTMLElement>(`[data-node="${id}"]`)!;
  expect(frame("n0")).toHaveAttribute("data-status", "unused");
  expect(frame("n0").querySelector(".oaf-shape")).toHaveAttribute("data-tone", "unused");
  expect(frame("n0").querySelector('[data-testid="node-meta"]')).toHaveTextContent("Paused");
  expect(frame("n1")).not.toHaveAttribute("data-status");
  expect(frame("n1").querySelector('[data-testid="node-meta"]')).toBeEmptyDOMElement();

  view.rerender(draw({ n0: "running" }));
  await act(async () => {});
  expect(frame("n0")).not.toHaveAttribute("data-status");
  expect(frame("n0").querySelector(".oaf-shape")).toHaveAttribute("data-tone", "running");
});

test("a running step is never faded: only its ring pulses, its words stay at full strength (oaf-ui#142, A11)", async () => {
  const i18n = createI18n("en");
  const view = render(
    <I18nextProvider i18n={i18n}>
      <div style={{ width: 800, height: 600 }}>
        <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="run" states={{ ...allWaiting(), n1: "running" }} label="Flow" />
      </div>
    </I18nextProvider>,
  );
  await act(async () => {});
  const frame = view.container.querySelector<HTMLElement>('[data-node="n1"]')!;
  expect(frame).toHaveAttribute("data-state", "running");
  // `animate-pulse` is an opacity animation: on the frame it faded the step's name and badge to half.
  expect(frame.className).not.toMatch(/animate-pulse/);
  const halo = frame.querySelector<HTMLElement>('[data-testid="running-halo"]')!;
  expect(halo).toHaveAttribute("aria-hidden");
  // The shaped sweep ring: a track and a head that travels round it (shape.css), never the whole node.
  expect(halo).toHaveAttribute("data-ring", "sweep");
  expect(halo.querySelector(".oaf-shape__sweep-head")).toHaveAttribute("pathLength", "1");
  expect(view.container.querySelector('[data-node="n0"] [data-testid="running-halo"]')).toBeNull();
});

test("`startReadable` adds the control back to the reading size next to Fit, and only then (WF-5)", async () => {
  const i18n = createI18n("en");
  const draw = (startReadable?: boolean) => (
    <I18nextProvider i18n={i18n}>
      <div style={{ width: 800, height: 600 }}>
        <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="readonly" label="Flow" startReadable={startReadable} />
      </div>
    </I18nextProvider>
  );
  const view = render(draw(true));
  await act(async () => {});
  const back = view.getByRole("button", { name: "Back to the reading size" });
  expect(view.getByRole("button", { name: "Fit the workflow on screen" })).toBeTruthy();
  await act(async () => back.click());
  view.unmount();

  const plain = render(draw());
  await act(async () => {});
  expect(plain.queryByRole("button", { name: "Back to the reading size" })).toBeNull();
});

test("`attend` draws a run as usual and never takes keyboard focus (the view is moved by `ViewportStart`, which needs layout)", async () => {
  const i18n = createI18n("en");
  const states = { ...allWaiting(), n0: "done" as const, n1: "done" as const, n2: "failed" as const };
  const draw = (attend: boolean) => (
    <I18nextProvider i18n={i18n}>
      <button type="button">Elsewhere</button>
      <div style={{ width: 800, height: 600 }}>
        <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="run" states={states} label="Run" startReadable attend={attend} />
      </div>
    </I18nextProvider>
  );
  const view = render(draw(true));
  const elsewhere = view.getByRole("button", { name: "Elsewhere" });
  elsewhere.focus();
  await act(async () => {});
  expect(view.container.querySelector('[data-node="n2"]')).toHaveAttribute("data-state", "failed");
  expect(elsewhere).toHaveFocus();
  // A new poll with the step moved on changes nothing about focus either.
  view.rerender(draw(true));
  await act(async () => {});
  expect(elsewhere).toHaveFocus();
});
