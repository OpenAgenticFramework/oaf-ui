// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, fireEvent, render } from "@testing-library/react";
import { createRef } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { Canvas, DefaultNodeContent } from "./Canvas";
import { personMoved } from "./follow";
import { CATALOGUE_V1 } from "./fixtures";
import type { WorkflowGraph } from "./graph";
import type { CanvasHandle, CanvasNodeContentProps, CanvasProps } from "./types";

// The real follow rules, with `personMoved` watched: what the canvas reports as the person's move.
vi.mock("./follow", async (importOriginal) => {
  const real = await importOriginal<typeof import("./follow")>();
  return { ...real, personMoved: vi.fn(real.personMoved) };
});

const GRAPH: WorkflowGraph = {
  nodes: ["a", "b"].map((id, i) => ({ id, kind: { slug: "data.set", version: 1 }, settings: {}, position: { x: i * 300, y: 0 }, mode: "per_item" as const })),
  edges: [{ from_node: "a", from_port: "main", to_node: "b", to_port: "main" }],
};

/** A step with a control of its own inside (the workflow page's "+"). */
function WithButton(props: CanvasNodeContentProps) {
  return (
    <>
      <DefaultNodeContent {...props} />
      <button type="button">Add after {props.node.id}</button>
    </>
  );
}

const i18n = createI18n("en");
function draw(props: Partial<CanvasProps>) {
  return (
    <I18nextProvider i18n={i18n}>
      <div style={{ width: 800, height: 600 }}>
        <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="edit" label="Flow" nodeComponent={WithButton} {...props} />
      </div>
    </I18nextProvider>
  );
}
const node = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;

describe("Canvas one click and selection", () => {
  test("one click on a step calls onNodeClick in edit mode too, and not onOpen", async () => {
    const onNodeClick = vi.fn();
    const onOpen = vi.fn();
    const view = render(draw({ onNodeClick, onOpen }));
    await act(async () => {});
    fireEvent.click(node(view.container, "b"));
    expect(onNodeClick).toHaveBeenCalledWith("b");
    expect(onOpen).not.toHaveBeenCalled();
  });

  test("a click on a control inside the step is the control's, not the step's", async () => {
    const onNodeClick = vi.fn();
    const view = render(draw({ onNodeClick }));
    await act(async () => {});
    fireEvent.click(view.getByText("Add after a"));
    expect(onNodeClick).not.toHaveBeenCalled();
  });

  test("without onNodeClick, read-only still opens on one click and edit mode does not", async () => {
    const onOpen = vi.fn();
    const view = render(draw({ onOpen, mode: "readonly" }));
    await act(async () => {});
    fireEvent.click(node(view.container, "a"));
    expect(onOpen).toHaveBeenCalledWith({ type: "node", id: "a" });
    onOpen.mockClear();
    view.rerender(draw({ onOpen, mode: "edit" }));
    await act(async () => {});
    fireEvent.click(node(view.container, "a"));
    expect(onOpen).not.toHaveBeenCalled();
  });

  test("selected draws the host's step as selected, and a new value moves it", async () => {
    const view = render(draw({ selected: "a" }));
    await act(async () => {});
    expect(node(view.container, "a")).toHaveClass("selected");
    expect(node(view.container, "b")).not.toHaveClass("selected");
    view.rerender(draw({ selected: "b" }));
    await act(async () => {});
    expect(node(view.container, "a")).not.toHaveClass("selected");
    expect(node(view.container, "b")).toHaveClass("selected");
    view.rerender(draw({ selected: null }));
    await act(async () => {});
    expect(view.container.querySelectorAll(".react-flow__node.selected")).toHaveLength(0);
  });
});

describe("Canvas focusNode", () => {
  test("focuses a drawn step through the ref and returns it; null for a step not drawn", async () => {
    const ref = createRef<CanvasHandle>();
    const view = render(draw({ ref }));
    await act(async () => {});
    let el: HTMLElement | null = null;
    act(() => {
      el = ref.current!.focusNode("b");
    });
    expect(el).toBe(node(view.container, "b"));
    expect(document.activeElement).toBe(node(view.container, "b"));
    expect(ref.current!.focusNode("nope")).toBeNull();
  });
});

describe("Canvas a step picked by the person stops following the run", () => {
  const RUN = { attend: true, attendKey: "run-1", mode: "run" as const, states: { a: "done" as const, b: "running" as const } };
  beforeEach(() => vi.mocked(personMoved).mockClear());

  test("a click on a step counts as the person moving, while a run is attended", async () => {
    const onNodeClick = vi.fn();
    const view = render(draw({ ...RUN, onNodeClick }));
    await act(async () => {});
    vi.mocked(personMoved).mockClear();
    fireEvent.click(node(view.container, "a"));
    expect(onNodeClick).toHaveBeenCalledWith("a");
    expect(personMoved).toHaveBeenCalledTimes(1);
    expect(personMoved).toHaveBeenLastCalledWith(expect.anything(), true);
  });

  test("a click on a control inside the step counts too, and the control keeps the click", async () => {
    const onNodeClick = vi.fn();
    const view = render(draw({ ...RUN, onNodeClick }));
    await act(async () => {});
    vi.mocked(personMoved).mockClear();
    fireEvent.click(view.getByText("Add after a"));
    expect(onNodeClick).not.toHaveBeenCalled();
    expect(personMoved).toHaveBeenLastCalledWith(expect.anything(), true);
  });

  test("Enter or Space on a step (the keyboard's click) counts the same; other keys do not", async () => {
    const view = render(draw(RUN));
    await act(async () => {});
    vi.mocked(personMoved).mockClear();
    fireEvent.keyDown(node(view.container, "b"), { key: "ArrowDown" });
    fireEvent.keyDown(node(view.container, "b"), { key: "Escape" });
    expect(personMoved).not.toHaveBeenCalled();
    fireEvent.keyDown(node(view.container, "b"), { key: "Enter" });
    expect(personMoved).toHaveBeenLastCalledWith(expect.anything(), true);
    vi.mocked(personMoved).mockClear();
    fireEvent.keyDown(node(view.container, "a"), { key: " " });
    expect(personMoved).toHaveBeenLastCalledWith(expect.anything(), true);
  });

  test("with no run attended, a click is no run's move", async () => {
    const onNodeClick = vi.fn();
    const view = render(draw({ onNodeClick }));
    await act(async () => {});
    vi.mocked(personMoved).mockClear();
    fireEvent.click(node(view.container, "a"));
    expect(personMoved).toHaveBeenLastCalledWith(expect.anything(), false);
  });
});
