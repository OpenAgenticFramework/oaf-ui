// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page's workbench (runs step 2, mockup ph3; wave 2 C4b): one selection in the address, one Input | Output
 * box, the right panel "This run" with its tabs (Summary or Step, Timeline, Logs; Events for an agent run), its width
 * kept per person, no bottom panel, and each component in one place only.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantE1Run } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { chooseStep, openPanelTab, openTimeline } from "./runPage.testing";
import { ioFor } from "./runSelection";
import { RunWorkbench, SIDE_MAX, SIDE_MIN, SIDE_STEP, WORKBENCH_KEY } from "./RunWorkbench";
import { I18nextProvider } from "react-i18next";
import { createI18n } from "../../i18n";
import words from "../../i18n/lazy/runPage.json";

const POLL = 5;
const WAIT = { timeout: 8000 };

const params = () => new URLSearchParams(window.location.search);

async function openWorkflowRun(opts: Parameters<typeof plantE1Run>[1] = { advance: true }) {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, opts);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(document.querySelector('[data-node="notify"][data-state]')).not.toBeNull(), WAIT);
  return { fake, runId };
}

test("a workflow run opens on its run summary: Summary, Timeline and Logs are the right panel's tabs, no bottom panel", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  const side = screen.getByTestId("run-side");
  expect(within(side).getByRole("heading", { level: 2, name: "This run" })).toBeInTheDocument();
  // run-6: the panel's instruction is in the interface's text size, not a caption.
  expect(within(side).getByText(/^Nothing selected/)).toHaveClass("text-ui", "text-fg-muted");
  // The service sends no tokens on a step's events (review #285 P2-B): the total does not make one up.
  expect(within(side).getByTestId("run-totals")).toHaveTextContent("TokensNot reported");
  // Where the run's input and result are is said once, in the header's rows (runs step 2b), not in the summary.
  expect(within(side).queryByTestId("run-io-pointers")).toBeNull();
  expect(screen.queryByTestId("run-details")).toBeNull();
  expect(screen.queryByRole("tab", { name: /^Steps/ })).toBeNull();
  expect(screen.queryByTestId("run-dock")).toBeNull();
  const tabs = within(screen.getByRole("tablist", { name: "This run" })).getAllByRole("tab");
  expect(tabs.map((tab) => tab.textContent)).toEqual(["Summary", "Timeline", expect.stringMatching(/^Logs\d+$/)]);
  expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  // Nothing about a step is shown while none is chosen.
  expect(screen.queryByTestId("io-box")).toBeNull();
  expect(screen.queryByTestId("node-run-panel")).toBeNull();
});

test("choosing a step puts it in the address, marks it everywhere and opens its Output", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const panel = await chooseStep("triage");
  await waitFor(() => expect(params().get("step")).toBe("triage"));
  expect(within(panel).getByRole("heading", { level: 2, name: "triage" })).toHaveFocus();
  expect(within(panel).getByTestId("step-place")).toHaveTextContent(/^Step 2 of 6/);
  // The step opens in the panel's first tab, now named Step; Timeline and Logs stay one tap away.
  expect(within(panel).getByRole("tab", { name: "Step" })).toHaveAttribute("aria-selected", "true");
  expect(within(panel).getByRole("tab", { name: "Output" })).toHaveAttribute("aria-selected", "true");
  // The node on the drawing and the timeline row say it is the one shown.
  expect(document.querySelector('.react-flow__node[data-id="triage"]')).toHaveAttribute("aria-current", "true");
  expect(document.querySelector('[data-testid=timeline-row][data-node="triage"]')).toHaveAttribute("aria-current", "true");
  expect(document.querySelectorAll('[aria-current="true"]').length).toBeGreaterThanOrEqual(2);
  // And the log's step names.
  const log = await openTimeline();
  const names = within(log).getAllByRole("button", { name: "Open step triage" });
  expect(names.length).toBeGreaterThan(0);
  for (const n of names) expect(n).toHaveAttribute("aria-current", "true");
  for (const other of within(log).getAllByRole("button", { name: "Open step intake" })) expect(other).not.toHaveAttribute("aria-current");
});

test("the drawing marks the chosen step however it was chosen, and Enter on a node opens it", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const node = (id: string) => document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
  // Chosen from the timeline, not the drawing: its node shows the selected ring all the same.
  await openPanelTab("Timeline");
  fireEvent.click(document.querySelector<HTMLElement>('[data-testid=timeline-row][data-node="triage"]')!);
  await waitFor(() => expect(params().get("step")).toBe("triage"));
  await waitFor(() => expect(node("triage")).toHaveClass("selected"));
  // Enter on another node opens that step, as the node's help says.
  node("intake").focus();
  fireEvent.keyDown(node("intake"), { key: "Enter" });
  await waitFor(() => expect(params().get("step")).toBe("intake"));
  await waitFor(() => expect(node("intake")).toHaveClass("selected"));
  expect(node("triage")).not.toHaveClass("selected");
  // Back to the summary: no node stays marked.
  fireEvent.click(screen.getByTestId("step-back"));
  await waitFor(() => expect(params().get("step")).toBeNull());
  await waitFor(() => expect(node("intake")).not.toHaveClass("selected"));
});

test("the Input | Output box is ARIA tabs: arrows move and choose, and the choice is kept from step to step", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const user = userEvent.setup();
  const panel = await chooseStep("triage");
  const tablist = within(panel).getByRole("tablist", { name: "Input and output" });
  const [input, output] = within(tablist).getAllByRole("tab");
  expect(output).toHaveAttribute("aria-selected", "true");
  // Roving tabindex: once the list is reached, the chosen tab is its one stop.
  act(() => output.focus());
  expect(output).toHaveAttribute("tabindex", "0");
  expect(input).toHaveAttribute("tabindex", "-1");
  await user.keyboard("{ArrowLeft}");
  expect(input).toHaveAttribute("aria-selected", "true");
  expect(input).toHaveFocus();
  expect(params().get("io")).toBe("input");
  expect(within(panel).getByRole("tabpanel", { name: "Input" })).toBeInTheDocument();
  await user.click(within(panel).getByRole("button", { name: "Next step" }));
  await waitFor(() => expect(params().get("step")).toBe("urgent"));
  const next = screen.getByTestId("node-run-panel");
  expect(within(next).getByRole("tab", { name: "Input" })).toHaveAttribute("aria-selected", "true");
  await user.keyboard("{End}");
});

test("Output by default, Input while a step works and has no output yet", () => {
  expect(ioFor(null, { working: false, hasOutput: true })).toBe("output");
  expect(ioFor(null, { working: true, hasOutput: false })).toBe("input");
  expect(ioFor(null, { working: true, hasOutput: true })).toBe("output");
  expect(ioFor("output", { working: true, hasOutput: false })).toBe("output");
  expect(ioFor("input", { working: false, hasOutput: true })).toBe("input");
});

test("Back and Escape go back to the run summary, and focus returns to what chose the step", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const user = userEvent.setup();
  await chooseStep("urgent");
  const row = document.querySelector<HTMLElement>('[data-testid=timeline-row][data-node="triage"]')!;
  // Chosen from the keyboard, Escape takes the person back to the same row.
  act(() => row.focus());
  await user.click(screen.getByTestId("step-back"));
  await waitFor(() => expect(params().get("step")).toBeNull());
  act(() => row.focus());
  await user.keyboard("{Enter}");
  await waitFor(() => expect(params().get("step")).toBe("triage"));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(params().get("step")).toBeNull());
  expect(within(screen.getByTestId("run-side")).getByRole("heading", { name: "This run" })).toBeInTheDocument();
  // Back to the tab the step was chosen from, and to its row.
  expect(screen.getByRole("tab", { name: "Timeline" })).toHaveAttribute("aria-selected", "true");
  await waitFor(() => expect(document.querySelector('[data-testid=timeline-row][data-node="triage"]')).toHaveFocus());
});

test("an older link's ?step=<step id> chooses the node the step belongs to", { timeout: 30_000 }, async () => {
  window.history.replaceState(null, "", "/runs/x?step=stp_triage");
  await openWorkflowRun();
  await waitFor(() => expect(screen.getByTestId("node-run-panel")).toHaveAttribute("data-node", "triage"), WAIT);
});

test("Show only these filters the log to the chosen step", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const panel = await chooseStep("triage");
  fireEvent.click(within(panel).getByTestId("node-show-log"));
  // It opens the Logs tab, filtered.
  await waitFor(() => expect(screen.getByRole("tab", { name: /^Logs/ })).toHaveAttribute("aria-selected", "true"));
  const log = await openTimeline();
  await waitFor(() => expect(screen.getByTestId("logs-only")).toHaveAttribute("aria-pressed", "true"));
  for (const name of within(log).getAllByRole("button")) expect(name).toHaveTextContent("triage");
  fireEvent.click(screen.getByTestId("logs-only"));
  await waitFor(() => expect(within(log).getAllByRole("button", { name: "Open step intake" }).length).toBeGreaterThan(0));
});

function bench(children?: { pushed?: boolean; onEscape?: () => void }) {
  const i18n = createI18n("en");
  i18n.addResourceBundle("en", "translation", words.en, true, false);
  return render(
    <I18nextProvider i18n={i18n}>
      <RunWorkbench main={<p>main</p>} side={<p>side</p>} pushed={children?.pushed ?? false} onEscape={children?.onEscape ?? (() => {})} />
    </I18nextProvider>,
  );
}

test("the right panel's width moves with the arrow keys, Home and End, and is kept for the person", () => {
  bench();
  const handle = screen.getByRole("separator", { name: /Resize the right panel/ });
  expect(handle).toHaveAttribute("aria-orientation", "vertical");
  expect(handle).toHaveAttribute("aria-valuenow", "440");
  expect(handle).toHaveAttribute("aria-valuemin", String(SIDE_MIN));
  fireEvent.keyDown(handle, { key: "ArrowLeft" });
  expect(handle).toHaveAttribute("aria-valuenow", String(440 + SIDE_STEP));
  expect(handle).toHaveAttribute("aria-valuetext", `${440 + SIDE_STEP} pixels, kept for you`);
  expect(JSON.parse(localStorage.getItem(WORKBENCH_KEY)!)).toEqual({ side: 440 + SIDE_STEP });
  fireEvent.keyDown(handle, { key: "Home" });
  expect(handle).toHaveAttribute("aria-valuenow", String(SIDE_MIN));
  fireEvent.keyDown(handle, { key: "End" });
  expect(handle).toHaveAttribute("aria-valuenow", String(SIDE_MAX));
  // Double click: back to the default.
  fireEvent.doubleClick(handle);
  expect(handle).toHaveAttribute("aria-valuenow", "440");
});

test("two panes and one handle: the right panel's width is read back, an older record's bottom panel is dropped", () => {
  localStorage.setItem(WORKBENCH_KEY, JSON.stringify({ dock: 300, folded: true, side: 500 }));
  bench();
  expect(screen.getAllByRole("separator")).toHaveLength(1);
  expect(screen.queryByTestId("run-dock")).toBeNull();
  const side = screen.getByRole("separator", { name: /right panel/ });
  expect(side).toHaveAttribute("aria-valuenow", "500");
  expect(screen.getByTestId("run-workbench").style.getPropertyValue("--oaf-bench-dock")).toBe("");
  fireEvent.keyDown(side, { key: "ArrowRight" });
  // What is kept from now on is the width only.
  expect(JSON.parse(localStorage.getItem(WORKBENCH_KEY)!)).toEqual({ side: 500 - SIDE_STEP });
});

test("Escape on the workbench goes back, but not on a handle; a chosen step is a view pushed in the page", () => {
  let back = 0;
  bench({ pushed: true, onEscape: () => (back += 1) });
  expect(screen.getByTestId("run-workbench")).toHaveAttribute("data-pushed");
  fireEvent.keyDown(screen.getByText("side"), { key: "Escape" });
  expect(back).toBe(1);
  fireEvent.keyDown(screen.getByRole("separator", { name: /right panel/ }), { key: "Escape" });
  expect(back).toBe(1);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("an agent run: the answer once at the top, a trace step chosen shows the same box, the right panel has Summary and Events", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  expect(screen.getAllByRole("heading", { name: "Answer" })).toHaveLength(1);
  const tabs = within(screen.getByRole("tablist", { name: "This run" })).getAllByRole("tab");
  expect(tabs.map((tab) => tab.textContent)).toEqual(["Summary", expect.stringMatching(/^Events\d+$/)]);
  // run-9: the trace's pane is as tall as what it holds.
  expect(screen.getByTestId("run-workbench")).toHaveAttribute("data-fit");
  const steps = await screen.findByTestId("run-steps");
  const tool = within(steps).getAllByRole("button").find((b) => b.textContent?.startsWith("Used"))!;
  fireEvent.click(tool);
  const panel = await screen.findByTestId("agent-step-panel");
  expect(tool).toHaveAttribute("aria-current", "true");
  expect(within(panel).getByRole("tab", { name: "Output" })).toHaveAttribute("aria-selected", "true");
  fireEvent.mouseDown(within(panel).getByRole("tab", { name: "Input" }), { button: 0 });
  expect(within(panel).getByTestId("io-input").textContent ?? "").not.toBe("");
  // The tool call's data is in the box only: the trace row no longer folds it.
  expect(within(steps).queryByText("Input")).toBeNull();
  // The events of that step name it, and are marked; only the first of its rows names it (run-9).
  const events = await openTimeline();
  const marked = within(events).getAllByTestId("event-step").filter((b) => b.getAttribute("aria-current") === "true");
  expect(marked).toHaveLength(1);
  // The answer step's Output points at the answer, never repeats it (Input was chosen above and is kept: back to Output).
  fireEvent.click(within(steps).getAllByRole("button").find((b) => b.textContent === "Answered")!);
  await waitFor(() => expect(screen.getByTestId("agent-step-panel")).toHaveAttribute("data-step", "end"));
  fireEvent.mouseDown(within(screen.getByTestId("agent-step-panel")).getByRole("tab", { name: "Output" }), { button: 0 });
  await waitFor(() => expect(screen.getByTestId("agent-step-panel")).toHaveTextContent("The answer is shown once"));
  fireEvent.click(screen.getByTestId("io-go-answer"));
  // jsdom lays nothing out, so the answer reads as hidden behind the chosen step (as under 960 px): the step is
  // let go first, then the answer's heading takes focus.
  await waitFor(() => expect(screen.getByRole("heading", { name: "Answer" })).toHaveFocus());
});
