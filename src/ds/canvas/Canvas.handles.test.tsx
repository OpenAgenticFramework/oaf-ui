// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Edges stay drawn when the browser measures a node between a render and React Flow taking that render's nodes
 * (oaf-ui#341). WebKit can: a node's inputs change before its size is known, so the canvas hands React Flow a
 * new node object without `measured`; the browser measures the node (handles included) in the same frame, before
 * React Flow's effect takes the new object; taking it drops the handle places, and the node's size never changes
 * again, so they were never read again and no edge met the node.
 *
 * jsdom has no layout, so this test gives the nodes a size and a ResizeObserver it fires itself, at the moment the
 * browser would: in the commit, after the DOM is written and before the passive effects run.
 */
import { act, render, waitFor } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import type { RunNodeState } from "../patterns/StatusBadge";
import { Canvas } from "./Canvas";
import { CATALOGUE_V1 } from "./fixtures";
import type { WorkflowGraph } from "./graph";

const GRAPH: WorkflowGraph = {
  nodes: [
    { id: "a", kind: { slug: "data.set", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "per_item" },
    { id: "b", kind: { slug: "data.set", version: 1 }, settings: {}, position: { x: 300, y: 0 }, mode: "per_item" },
  ],
  edges: [{ from_node: "a", from_port: "main", to_node: "b", to_port: "main" }],
};

/** Every observer made, with what it watches; `deliver` reports each watched node once, as a first observation. */
const observers = new Set<{ callback: ResizeObserverCallback; targets: Set<Element>; self: ResizeObserver }>();
function deliver() {
  for (const o of observers) {
    const entries = [...o.targets].filter((t) => t.classList.contains("react-flow__node")).map((target) => ({ target }) as unknown as ResizeObserverEntry);
    if (entries.length) o.callback(entries, o.self);
  }
}

/** Fires the observers in the commit, before passive effects, when `fire` is set (a layout effect runs then). */
function MeasureInCommit({ fire }: { fire: boolean }) {
  useLayoutEffect(() => {
    if (fire) deliver();
  }, [fire]);
  return null;
}

beforeEach(() => {
  observers.clear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private entry: { callback: ResizeObserverCallback; targets: Set<Element>; self: ResizeObserver };
      constructor(callback: ResizeObserverCallback) {
        this.entry = { callback, targets: new Set(), self: this as unknown as ResizeObserver };
        observers.add(this.entry);
      }
      observe(el: Element) {
        this.entry.targets.add(el);
      }
      unobserve(el: Element) {
        this.entry.targets.delete(el);
      }
      disconnect() {
        this.entry.targets.clear();
      }
    },
  );
  // React Flow reads the zoom from the viewport's transform; jsdom has no DOMMatrix.
  vi.stubGlobal(
    "DOMMatrixReadOnly",
    class {
      m22 = 1;
    },
  );
  // A node's laid-out size, which React Flow needs before it reads the handles.
  const size = (dim: number) =>
    function (this: HTMLElement) {
      return this.classList.contains("react-flow__node") ? dim : 0;
    };
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(size(224));
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(size(96));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("an edge is drawn when its nodes were measured between a render and React Flow taking its nodes (oaf-ui#341)", async () => {
  const i18n = createI18n("en");
  const draw = (states: Record<string, RunNodeState>, fire: boolean) => (
    <I18nextProvider i18n={i18n}>
      <div style={{ width: 800, height: 600 }}>
        <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="run" states={states} label="Run" />
      </div>
      <MeasureInCommit fire={fire} />
    </I18nextProvider>
  );
  // Drawn, not measured yet: no edge.
  const view = render(draw({ a: "waiting", b: "waiting" }, false));
  await act(async () => {});
  expect(view.container.querySelectorAll(".react-flow__edge")).toHaveLength(0);

  // Both nodes change (new objects, still without a size) and the browser measures them in that same commit.
  view.rerender(draw({ a: "running", b: "running" }, true));
  await act(async () => {});

  // The size came back through `onNodesChange`, and the edge is drawn.
  await waitFor(() => expect(view.container.querySelectorAll(".react-flow__edge")).toHaveLength(1));
});

test("an edge is drawn when its nodes are measured the usual way, after React Flow took them", async () => {
  const i18n = createI18n("en");
  const view = render(
    <I18nextProvider i18n={i18n}>
      <div style={{ width: 800, height: 600 }}>
        <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="run" states={{ a: "waiting", b: "waiting" }} label="Run" />
      </div>
    </I18nextProvider>,
  );
  await act(async () => {});
  await act(async () => deliver());
  await waitFor(() => expect(view.container.querySelectorAll(".react-flow__edge")).toHaveLength(1));
});
