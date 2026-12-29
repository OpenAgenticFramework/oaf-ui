// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The diagram legend (canvas design note, section 2): only what is shown, a disclosure, Esc returns focus. */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { Canvas } from "./Canvas";
import { CanvasLegend } from "./CanvasLegend";
import { CanvasOutline } from "./CanvasOutline";
import { CATALOGUE_V1, sampleDraft } from "./fixtures";

const inEnglish = (ui: React.ReactNode) => render(<I18nextProvider i18n={createI18n("en")}>{ui}</I18nextProvider>);

describe("CanvasLegend", () => {
  test("lists_only_the_roles_present_once_each_in_reading_order", async () => {
    inEnglish(<CanvasLegend roles={["end", "start", "data", "start"]} />);
    await userEvent.click(screen.getByRole("button", { name: "Legend" }));
    const shapes = screen.getByRole("list", { name: "Shapes" });
    expect(within(shapes).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Start", "Data", "End"]);
    for (const li of within(shapes).getAllByRole("listitem")) expect(li.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    // Not a run: no states, no edge marks.
    expect(screen.queryByRole("list", { name: "Run states" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Connections" })).toBeNull();
  });

  test("in_a_run_the_states_and_edge_marks_shown", async () => {
    inEnglish(<CanvasLegend roles={["agent"]} states={["failed", "done", "done"]} edges={["running", "passed"]} />);
    await userEvent.click(screen.getByRole("button", { name: "Legend" }));
    const states = screen.getByRole("list", { name: "Run states" });
    expect(within(states).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Done", "Failed"]);
    expect(states.querySelectorAll("[data-state]")).toHaveLength(2);
    const edges = screen.getByRole("list", { name: "Connections" });
    expect(within(edges).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Passed", "Working now"]);
  });

  test("opened_from_elsewhere_it_has_no_button_takes_focus_and_its_close_returns_focus_to_the_opener", async () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" id="opener" onClick={() => setOpen(true)}>
            More
          </button>
          <CanvasLegend roles={["tool"]} toggle={false} open={open} onOpenChange={setOpen} returnFocus={() => document.getElementById("opener")} />
        </>
      );
    }
    inEnglish(<Host />);
    expect(screen.queryByRole("button", { name: "Legend" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    const panel = screen.getByRole("group", { name: "What the diagram shows" });
    expect(panel).toHaveFocus();
    await userEvent.click(within(panel).getByRole("button", { name: "Close the legend" }));
    expect(screen.queryByRole("group", { name: "What the diagram shows" })).toBeNull();
    expect(screen.getByRole("button", { name: "More" })).toHaveFocus();
    // Esc closes it the same way.
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "What the diagram shows" })).toBeNull();
    expect(screen.getByRole("button", { name: "More" })).toHaveFocus();
  });

  test("a_disclosure_not_a_dialog_and_esc_closes_it_back_on_the_button", async () => {
    inEnglish(<CanvasLegend roles={["tool"]} />);
    const button = screen.getByRole("button", { name: "Legend" });
    const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(panel).not.toBeVisible();
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(panel).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    // Focus stays where it was: nothing is trapped.
    expect(button).toHaveFocus();
    panel.focus();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
    expect(panel).not.toBeVisible();
  });
});

describe("on the canvas", () => {
  test("on_by_default_with_the_roles_of_the_steps_drawn", async () => {
    const view = inEnglish(
      <div style={{ width: 900, height: 500 }}>
        <Canvas graph={sampleDraft()} kinds={CATALOGUE_V1} mode="run" states={{ webhook: "done", triage: "running" }} label="Flow" />
      </div>,
    );
    await act(async () => {});
    const dock = view.container.querySelector(".react-flow__panel.oaf-legend-dock")!;
    // Top right, opening downward: clear of the zoom controls and any bottom tools island.
    expect(dock).toHaveClass("top", "right");
    expect(dock.querySelector(".oaf-legend")).toHaveAttribute("data-placement", "down");
    await userEvent.click(within(dock as HTMLElement).getByRole("button", { name: "Legend" }));
    expect(within(dock as HTMLElement).getByRole("list", { name: "Shapes" }).querySelectorAll("li").length).toBeGreaterThan(1);
    expect(within(dock as HTMLElement).getByRole("list", { name: "Run states" })).toHaveTextContent(/Done/);
    expect(within(dock as HTMLElement).getByRole("list", { name: "Run states" }).querySelector('[data-state="running"]')).not.toBeNull();
    expect(within(dock as HTMLElement).getByRole("list", { name: "Connections" })).toHaveTextContent("Working now");
  });

  test("the_outline_has_the_same_legend_at_its_top_in_its_flow", async () => {
    const view = inEnglish(<CanvasOutline graph={sampleDraft()} kinds={CATALOGUE_V1} mode="run" states={{ webhook: "done" }} label="Flow" />);
    const legend = view.container.querySelector<HTMLElement>(".oaf-legend")!;
    expect(legend).toHaveAttribute("data-placement", "inline");
    // Before the steps.
    expect(legend.compareDocumentPosition(screen.getByRole("list", { name: "Steps" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(within(legend).getByRole("button", { name: "Legend" }));
    expect(within(legend).getByRole("list", { name: "Shapes" }).querySelectorAll("li")).toHaveLength(5);
    expect(within(legend).getByRole("list", { name: "Run states" })).toHaveTextContent("Done");
    view.rerender(
      <I18nextProvider i18n={createI18n("en")}>
        <CanvasOutline graph={sampleDraft()} kinds={CATALOGUE_V1} mode="readonly" label="Flow" legend={false} />
      </I18nextProvider>,
    );
    expect(view.container.querySelector(".oaf-legend")).toBeNull();
  });

  test("the_panel_comes_after_its_button", () => {
    const { container } = inEnglish(<CanvasLegend roles={["data"]} />);
    const [first, second] = container.querySelector(".oaf-legend")!.children;
    expect(first).toHaveClass("oaf-legend__toggle");
    expect(second).toHaveClass("oaf-legend__panel");
  });

  test("legend_false_leaves_it_out", async () => {
    const view = inEnglish(
      <div style={{ width: 900, height: 500 }}>
        <Canvas graph={sampleDraft()} kinds={CATALOGUE_V1} mode="readonly" label="Flow" legend={false} />
      </div>,
    );
    await act(async () => {});
    expect(view.container.querySelector(".oaf-legend")).toBeNull();
  });

  test("in_a_run_the_new_state_looks_are_shown_still", async () => {
    const i18n = createI18n("en");
    render(
      <I18nextProvider i18n={i18n}>
        <CanvasLegend roles={["agent"]} states={["running", "waiting_for_person"]} stateLabels={{ waiting_for_person: "Needs you" }} looks={["timed_out", "queued"]} />
      </I18nextProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Legend" }));
    const states = screen.getByRole("list", { name: "Run states" });
    expect(within(states).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Running", "Needs you", "Queued", "Timed out"]);
    const [working, needsYou, queued, timedOut] = [...states.querySelectorAll("[data-state]")];
    expect(working).toHaveClass("bg-status-running-bg");
    expect(working.querySelector("svg")).not.toHaveClass("fb-spin");
    expect(needsYou).toHaveClass("bg-needs-you", "text-fg-on-needs-you");
    expect(needsYou).not.toHaveClass("fb-ring-attention");
    expect(queued).toHaveAttribute("data-look", "queued");
    expect(timedOut).toHaveClass("bg-run-timed-out-bg");
  });
});
