// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The outline of a node in its role's shape, its tones and rings, and the glyph (canvas design note §1). */
import { act, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { describe, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { Canvas } from "./Canvas";
import { CanvasOutline } from "./CanvasOutline";
import { CATALOGUE_V1 } from "./fixtures";
import type { WorkflowGraph } from "./graph";
import { NodeShape, ShapeGlyph, toneOf } from "./NodeShape";
import { shapePath } from "./shapes";

describe("NodeShape", () => {
  test("draws_its_role_behind_the_content_hidden_from_assistive_technology", () => {
    const { container } = render(
      <div style={{ position: "relative" }}>
        <NodeShape role="decision" />
        <span>words</span>
      </div>,
    );
    const svg = container.querySelector("svg.oaf-shape")!;
    expect(svg).toHaveAttribute("data-shape", "decision");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("data-tone", "idle");
    // Not laid out here: drawn at the least node size, the outline inside the box by half its stroke.
    expect(svg.querySelector(".oaf-shape__outline")).toHaveAttribute("d", shapePath("decision", 224, 96, 1));
  });

  test("a_focus_path_outside_the_outline_in_the_same_shape", () => {
    const { container } = render(<NodeShape role="data" />);
    const focus = container.querySelector('[data-testid="shape-focus"]')!;
    expect(focus).toHaveClass("oaf-shape__focus");
    // Outside by the focus offset (2 px) plus half the ring.
    expect(focus).toHaveAttribute("d", shapePath("data", 224, 96, -3));
  });

  test("selected_adds_the_accent_ring_as_a_second_path", () => {
    const { container, rerender } = render(<NodeShape role="tool" />);
    expect(container.querySelector('[data-testid="shape-selected"]')).toBeNull();
    rerender(<NodeShape role="tool" selected />);
    expect(container.querySelector('[data-testid="shape-selected"]')).toHaveClass("oaf-shape__ring");
    expect(container.querySelector(".oaf-shape")).toHaveAttribute("data-selected", "true");
  });

  test("focus_on_a_selected_node_is_a_second_ring_outside_the_selected_one", () => {
    const { container } = render(<NodeShape role="tool" selected />);
    expect(container.querySelector('[data-testid="shape-selected"]')).toHaveAttribute("d", shapePath("tool", 224, 96, -3));
    // One more offset and ring out: focus shows a change on the selected step (WCAG 2.4.7).
    expect(container.querySelector('[data-testid="shape-focus"]')).toHaveAttribute("d", shapePath("tool", 224, 96, -7));
  });

  test("selection_keeps_a_problems_red_outline", () => {
    const { container } = render(<NodeShape role="data" problem state="failed" selected />);
    expect(container.querySelector(".oaf-shape")).toHaveAttribute("data-tone", "problem");
    expect(container.querySelector('[data-testid="shape-selected"]')).not.toBeNull();
  });

  test("the_tone_a_problem_then_a_run_state_then_unused", () => {
    expect(toneOf({})).toBe("idle");
    expect(toneOf({ unused: true })).toBe("unused");
    expect(toneOf({ unused: true, state: "done" })).toBe("done");
    expect(toneOf({ state: "running", problem: true })).toBe("problem");
  });

  test("only_a_running_node_without_problems_has_the_sweeping_ring", () => {
    const { container, rerender } = render(<NodeShape role="agent" state="running" />);
    const halo = container.querySelector('[data-testid="running-halo"]')!;
    expect(halo).toHaveAttribute("aria-hidden");
    expect(halo).toHaveAttribute("data-ring", "sweep");
    expect(halo).toHaveClass("oaf-shape__sweep");
    // The track and the head on the same path, outside the outline by the ring offset plus half the ring.
    const [track, head] = halo.querySelectorAll("path");
    expect(track).toHaveClass("oaf-shape__sweep-track");
    expect(head).toHaveClass("oaf-shape__sweep-head");
    expect(head).toHaveAttribute("pathLength", "1");
    expect(head).toHaveAttribute("d", shapePath("agent", 224, 96, -3));
    rerender(<NodeShape role="agent" state="running" problem />);
    expect(container.querySelector('[data-testid="running-halo"]')).toBeNull();
    rerender(<NodeShape role="agent" state="done" />);
    expect(container.querySelector('[data-testid="running-halo"]')).toBeNull();
  });

  test("the_agent_draws_its_inner_frame_and_the_tool_its_bars", () => {
    const { container, rerender } = render(<NodeShape role="agent" />);
    expect(container.querySelector(".oaf-shape__detail")).not.toBeNull();
    rerender(<NodeShape role="start" />);
    expect(container.querySelector(".oaf-shape__detail")).toBeNull();
    rerender(<NodeShape role="tool" />);
    expect(container.querySelector(".oaf-shape__detail")).not.toBeNull();
  });

  test("a_size_from_the_host_is_drawn_without_an_observer_of_its_own", () => {
    const observed: Element[] = [];
    class Counting {
      observe(el: Element) {
        observed.push(el);
      }
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", Counting);
    try {
      const given = render(<NodeShape role="end" size={{ width: 300, height: 120 }} />);
      const svg = given.container.querySelector("svg")!;
      expect(svg).toHaveAttribute("width", "300");
      expect(svg).toHaveAttribute("height", "120");
      expect(observed).toHaveLength(0);
      given.unmount();
      // Without a size it measures its host itself.
      render(<NodeShape role="end" />);
      expect(observed).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("a_look_of_timed_out_draws_the_warning_outline", () => {
    expect(toneOf({ state: "failed", look: "timed_out" })).toBe("timed_out");
    expect(toneOf({ state: "failed", look: "timed_out", problem: true })).toBe("problem");
    const { container } = render(<NodeShape role="step" state="failed" look="timed_out" />);
    expect(container.querySelector(".oaf-shape")).toHaveAttribute("data-tone", "timed_out");
  });

  test("needs_you_rings_the_shape_until_the_step_was_seen", () => {
    const { container } = render(
      <div data-testid="host" style={{ position: "relative" }}>
        <NodeShape role="human" state="waiting_for_person" />
      </div>,
    );
    const ring = container.querySelector('[data-testid="attention-ring"]')!;
    expect(ring).toHaveAttribute("aria-hidden");
    expect(ring).toHaveClass("oaf-shape__attention");
    expect(ring).not.toHaveAttribute("data-seen");
    // The pointer on the step (the host) is seeing it: the loop stops, a quiet ring stays (shape.css).
    act(() => {
      container.querySelector('[data-testid="host"]')!.dispatchEvent(new Event("pointerenter"));
    });
    expect(container.querySelector('[data-testid="attention-ring"]')).toHaveAttribute("data-seen");
    expect(container.querySelector('[data-testid="host"]')).toHaveAttribute("data-seen");
  });

  test("a_new_ask_after_an_answer_is_unseen_again", () => {
    const view = render(
      <div data-testid="host" style={{ position: "relative" }}>
        <NodeShape role="human" state="waiting_for_person" />
      </div>,
    );
    const host = view.getByTestId("host");
    act(() => {
      host.dispatchEvent(new Event("pointerenter"));
    });
    view.rerender(
      <div data-testid="host" style={{ position: "relative" }}>
        <NodeShape role="human" state="running" />
      </div>,
    );
    expect(host).not.toHaveAttribute("data-seen");
    expect(view.container.querySelector('[data-testid="attention-ring"]')).toBeNull();
    view.rerender(
      <div data-testid="host" style={{ position: "relative" }}>
        <NodeShape role="human" state="waiting_for_person" />
      </div>,
    );
    expect(view.container.querySelector('[data-testid="attention-ring"]')).not.toHaveAttribute("data-seen");
  });

  test("the_run_ring_sits_outside_the_selected_ring_and_focus_outside_both", () => {
    const { container } = render(<NodeShape role="step" state="waiting_for_person" selected />);
    expect(container.querySelector('[data-testid="shape-selected"]')).toHaveAttribute("d", shapePath("step", 224, 96, -3));
    expect(container.querySelector('[data-testid="attention-ring"] path')).toHaveAttribute("d", shapePath("step", 224, 96, -7));
    expect(container.querySelector('[data-testid="shape-focus"]')).toHaveAttribute("d", shapePath("step", 224, 96, -11));
  });

  test("an_outcome_rings_once_as_it_lands_not_when_a_finished_node_is_drawn", () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<NodeShape role="step" state="done" />);
      expect(container.querySelector('[data-testid="outcome-ring"]')).toBeNull();
      rerender(<NodeShape role="step" state="running" />);
      rerender(<NodeShape role="step" state="failed" />);
      const ring = container.querySelector('[data-testid="outcome-ring"]')!;
      expect(ring).toHaveAttribute("data-tone", "failed");
      expect(ring).toHaveClass("oaf-shape__once");
      // Under reduced motion it is the static ring while drawn: gone after 4 s.
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(container.querySelector('[data-testid="outcome-ring"]')).toBeNull();
      // A limit is a warning, not an outcome ring.
      rerender(<NodeShape role="step" state="failed" look="timed_out" />);
      expect(container.querySelector('[data-testid="outcome-ring"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test("the_glyph_is_decorative", () => {
    const { container } = render(<ShapeGlyph role="human" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("data-shape", "human");
    expect(svg).toHaveAttribute("width", "16");
  });
});

const GRAPH: WorkflowGraph = {
  nodes: [
    { id: "hook", kind: { slug: "trigger.webhook", version: 1 }, mode: "all_items", settings: {}, position: { x: 0, y: 0 }, on_error: "stop" },
    { id: "check", kind: { slug: "logic.if", version: 1 }, mode: "per_item", settings: { condition: "x" }, position: { x: 300, y: 0 }, on_error: "stop" },
    { id: "gone", kind: { slug: "nope.kind", version: 9 }, mode: "per_item", settings: {}, position: { x: 600, y: 0 }, on_error: "stop" },
  ],
  edges: [],
} as unknown as WorkflowGraph;

describe("on the canvas and its outline", () => {
  test("each_step_draws_its_kinds_shape_and_keeps_name_and_kind_as_its_name", async () => {
    const i18n = createI18n("en");
    const view = render(
      <I18nextProvider i18n={i18n}>
        <div style={{ width: 900, height: 400 }}>
          <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="readonly" label="Flow" />
        </div>
      </I18nextProvider>,
    );
    await act(async () => {});
    const shape = (id: string) => view.container.querySelector(`[data-node="${id}"] > .oaf-shape`);
    expect(shape("hook")).toHaveAttribute("data-shape", "start");
    expect(shape("check")).toHaveAttribute("data-shape", "decision");
    expect(shape("gone")).toHaveAttribute("data-shape", "step");
    const wrapper = view.container.querySelector<HTMLElement>('.react-flow__node[data-id="check"]')!;
    // The focus ring is the shape's: the wrapper is the focus host.
    expect(wrapper).toHaveClass("oaf-shape-focus");
    expect(wrapper).toHaveAttribute("aria-label", expect.stringMatching(/check/));
    // The pointed sides get their room: 16 px plus the decision's 16.
    expect(view.container.querySelector<HTMLElement>('[data-node="check"]')!.style.paddingInlineStart).toBe("32px");
  });

  test("ports_sit_on_a_slanted_side_and_their_labels_clear_it", async () => {
    const graph = {
      nodes: [{ id: "ok", kind: { slug: "human.approval", version: 1 }, mode: "all_items", settings: { subject: "x" }, position: { x: 0, y: 0 }, on_error: "stop" }],
      edges: [],
    } as unknown as WorkflowGraph;
    const view = render(
      <I18nextProvider i18n={createI18n("en")}>
        <div style={{ width: 900, height: 400 }}>
          <Canvas graph={graph} kinds={CATALOGUE_V1} mode="readonly" label="Flow" />
        </div>
      </I18nextProvider>,
    );
    await act(async () => {});
    // A person is a trapezoid, 12 px narrower each side at the bottom: "rejected" is two thirds down a 96 px node.
    const label = view.container.querySelector<HTMLElement>('[data-node="ok"] [data-port-label="rejected"]')!;
    expect(label.style.right).toBe("16px");
    const handle = view.container.querySelector<HTMLElement>('[data-node="ok"] .react-flow__handle[data-handleid="rejected"]')!;
    expect(handle.style.right).toBe("8px");
  });

  test("needs_you_on_a_node_says_so_in_two_words_on_one_line_and_rings_the_node_not_the_badge", async () => {
    const view = render(
      <I18nextProvider i18n={createI18n("en")}>
        <div style={{ width: 900, height: 400 }}>
          <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="run" states={{ hook: "done", check: "waiting_for_person" }} label="Flow" />
        </div>
      </I18nextProvider>,
    );
    await act(async () => {});
    const badge = view.container.querySelector<HTMLElement>('[data-node="check"] span[data-state="waiting_for_person"]')!;
    expect(badge).toHaveTextContent("Needs you");
    expect(badge).toHaveClass("whitespace-nowrap");
    expect(badge).not.toHaveClass("fb-ring-attention");
    expect(view.container.querySelector('[data-node="check"] [data-testid="attention-ring"]')).not.toBeNull();
  });

  test("a_look_draws_the_node_and_its_badge_and_is_listed_by_the_legend", async () => {
    const user = userEvent.setup();
    const view = render(
      <I18nextProvider i18n={createI18n("en")}>
        <div style={{ width: 900, height: 400 }}>
          <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode="run" states={{ hook: "done", check: "failed" }} looks={{ check: "timed_out", gone: "queued" }} label="Flow" />
        </div>
      </I18nextProvider>,
    );
    await act(async () => {});
    expect(view.container.querySelector('[data-node="check"] > .oaf-shape')).toHaveAttribute("data-tone", "timed_out");
    expect(view.container.querySelector('[data-node="check"] span[data-look="timed_out"]')).toHaveTextContent("Timed out");
    // A look without a state is not drawn.
    expect(view.container.querySelector('[data-node="gone"] span[data-look]')).toBeNull();
    await user.click(view.getByRole("button", { name: "Legend" }));
    const states = view.getByTestId("legend-states");
    expect(states.querySelector('[data-look="timed_out"]')).not.toBeNull();
    expect(states.querySelector('span[data-state="failed"]:not([data-look])')).toBeNull();
    expect(states).toHaveTextContent("Done");
  });

  test("the_outline_shows_the_glyph_beside_the_icon", () => {
    const i18n = createI18n("en");
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <CanvasOutline graph={GRAPH} kinds={CATALOGUE_V1} mode="readonly" label="Flow" />
      </I18nextProvider>,
    );
    expect(container.querySelector('li[data-node="hook"] svg.oaf-shape-glyph')).toHaveAttribute("data-shape", "start");
    expect(container.querySelector('li[data-node="check"] svg.oaf-shape-glyph')).toHaveAttribute("aria-hidden", "true");
  });
});
