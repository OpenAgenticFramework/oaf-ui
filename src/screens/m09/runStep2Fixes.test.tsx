// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #279's open P2s on the run page's selection and history (runs step 2c): the Input | Output choice kept
 * after Back, one Back at a time, focus after the browser's Back and Forward, what the page says to a screen reader,
 * and "See them in the run summary" reaching the files while a step is open.
 */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, onTestFinished, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { E1_GRAPH, e1Script, e1StepRows, plantE1Run } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import { i18n } from "../../i18n";
import RunPage from "./RunPage";
import { chooseStep, openPanelTab } from "./runPage.testing";
import type { RunEvent } from "../../api/runs";
import { eventSteps } from "./AgentRunView";
import type { Milestone } from "./runSteps";

const POLL = 5;
const WAIT = { timeout: 8000 };
const params = () => new URLSearchParams(window.location.search);

/** The browser's Back, as the person presses it: the page hears popstate. */
async function browserBack() {
  await act(async () => {
    const popped = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
    window.history.back();
    await popped;
  });
}

async function openWorkflowRun() {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  // Reached from the runs list: an entry before the run page, where a second Back would land.
  window.history.replaceState(null, "", "/runs");
  window.history.pushState(null, "", `/runs/${runId}`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(document.querySelector('[data-node="notify"][data-state]')).not.toBeNull(), WAIT);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  return { fake, runId };
}

test("the Input | Output choice is kept after going back to the summary and opening another step", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const panel = await chooseStep("triage");
  fireEvent.mouseDown(within(panel).getByRole("tab", { name: "Input" }), { button: 0 });
  await waitFor(() => expect(params().get("io")).toBe("input"));
  fireEvent.click(within(panel).getByTestId("step-back"));
  await waitFor(() => expect(params().get("step")).toBeNull());
  const next = await chooseStep("intake");
  expect(within(next).getByRole("tab", { name: "Input" })).toHaveAttribute("aria-selected", "true");
  // And the address says it, so a reload keeps it.
  await waitFor(() => expect(params().get("io")).toBe("input"));
});

test("a second Back or Escape before the browser went back does not leave the run page", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const page = window.location.pathname;
  const panel = await chooseStep("triage");
  const back = within(panel).getByTestId("step-back");
  // jsdom stops at the first entry, so the page is never left here: count the backs asked for instead.
  const real = window.history.back.bind(window.history);
  let calls = 0;
  window.history.back = () => {
    calls++;
    real();
  };
  onTestFinished(() => {
    window.history.back = real;
  });
  await act(async () => {
    const popped = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
    fireEvent.click(back);
    fireEvent.click(back);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await popped;
    // Time for a second (wrong) back to land, if one was asked for.
    await new Promise((done) => setTimeout(done, 50));
  });
  expect(calls).toBe(1);
  expect(window.location.pathname).toBe(page);
  await waitFor(() => expect(screen.getByTestId("run-side")).toHaveTextContent("This run"));
});

test("after the browser's Back focus goes to the step's node, and after Forward to the step's heading", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  // Chosen on the drawing, with the keyboard.
  const node = await waitFor(() => {
    const el = document.querySelector<HTMLElement>('.react-flow__node[data-id="triage"]');
    expect(el).not.toBeNull();
    return el!;
  }, WAIT);
  act(() => node.focus());
  fireEvent.keyDown(node, { key: "Enter" });
  await waitFor(() => expect(params().get("step")).toBe("triage"));
  await browserBack();
  await waitFor(() => expect(params().get("step")).toBeNull());
  await waitFor(() => expect(document.querySelector('.react-flow__node[data-id="triage"]')).toHaveFocus());
  await act(async () => {
    const popped = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
    window.history.forward();
    await popped;
  });
  await waitFor(() => expect(params().get("step")).toBe("triage"));
  await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "triage" })).toHaveFocus());
});

test("after the browser's Back focus goes to what opened the step: a timeline row stays the timeline row", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  await openPanelTab("Timeline");
  const row = await waitFor(() => {
    const el = document.querySelector<HTMLElement>('[data-testid=timeline-row][data-node="triage"]');
    expect(el).not.toBeNull();
    return el!;
  }, WAIT);
  row.focus();
  fireEvent.click(row);
  await waitFor(() => expect(params().get("step")).toBe("triage"));
  await browserBack();
  await waitFor(() => expect(params().get("step")).toBeNull());
  // Back on the Timeline tab it was chosen from.
  expect(screen.getByRole("tab", { name: "Timeline" })).toHaveAttribute("aria-selected", "true");
  await waitFor(() => expect(document.querySelector('[data-testid=timeline-row][data-node="triage"]')).toHaveFocus());
});

test("the page says a step chosen, the summary shown and the log filtered, in its status region", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const said = () => screen.getByTestId("run-announcer").textContent;
  expect(screen.getByTestId("run-announcer")).toHaveAttribute("role", "status");
  const panel = await chooseStep("triage");
  await waitFor(() => expect(said()).toMatch(/^Step triage shown, 2 of 6\.$/));
  fireEvent.click(within(panel).getByTestId("node-show-log"));
  await waitFor(() => expect(said()).toMatch(/^The log shows only step triage: \d+ lines?\.$/));
  fireEvent.click(within(screen.getByTestId("node-run-panel")).getByTestId("step-back"));
  await waitFor(() => expect(said()).toBe("Run summary shown."));
});

test("\"See them in the run summary\" reaches the files while a step is open", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  fake.plantRunFile(runId, { name: "report.md", size: 2048 });
  window.history.replaceState(null, "", `/runs/${runId}`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  const steps = await screen.findByTestId("run-steps");
  fireEvent.click(within(steps).getAllByRole("button").find((b) => b.textContent === "Answered")!);
  await screen.findByTestId("agent-step-panel");
  fireEvent.click(await screen.findByTestId("run-answer-files-more", {}, WAIT));
  await waitFor(() => expect(within(screen.getByTestId("run-side")).getByRole("heading", { name: "Files" })).toHaveFocus(), WAIT);
});

test("an agent's events belong to the step they start: a model call's start is Thinking's, not the step before", () => {
  const ev = (id: string, type: string) => ({ id, type, time: "2026-12-24T10:00:00Z", payload: {} }) as unknown as RunEvent;
  const events = [ev("e1", "run.run.started"), ev("e2", "run.llm_call.started"), ev("e3", "run.llm_call.completed"), ev("e4", "run.tool_call.started"), ev("e5", "run.tool_call.completed"), ev("e6", "run.llm_call.started"), ev("e7", "run.llm_call.completed")];
  const step = (id: string, kind: string) => ({ id, kind }) as unknown as Milestone;
  const owners = eventSteps([step("preparing", "preparing"), step("e3", "thinking"), step("e4", "tool"), step("e7", "thinking")], events);
  expect(Object.fromEntries(owners)).toEqual({ e1: "preparing", e2: "e3", e3: "e3", e4: "e4", e5: "e4", e6: "e7", e7: "e7" });
});

test("the exact start time is said once, in the run summary; the header says how long ago", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const meta = screen.getByTestId("run-meta");
  const when = meta.querySelector("time")!;
  expect(when).toHaveAttribute("datetime");
  expect(when).not.toHaveAttribute("title");
  expect(within(screen.getByTestId("run-side")).getByText("Started")).toBeInTheDocument();
});

test("an agent step whose tokens were not counted says they were not reported, not that no model was called", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const workflowId = fake.workflows.draft("Support intake", E1_GRAPH).id;
  fake.workflows.publishAsSomebody(workflowId);
  // As a workflow agent step reports it on the live instance: its child agent run counts the tokens, the step does not.
  const script = e1Script("pact_untokened").map((entry) => ({
    ...entry,
    events: entry.events.map((e) => (e.type === "run.step.succeeded" ? { ...e, payload: { ...e.payload, tokens: undefined } } : e)),
  }));
  const runId = fake.plantWorkflowRun({ workflowId, version: 1, script, steps: e1StepRows(), advance: true });
  window.history.replaceState(null, "", `/runs/${runId}`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  expect(await screen.findByTestId("run-total-tokens", {}, WAIT)).toHaveTextContent("Not reported");
  const agent = await chooseStep("triage");
  expect(within(agent).getByTestId("node-tokens")).toHaveTextContent("Not reported");
  // A step that calls no model still says so.
  fireEvent.click(within(agent).getByTestId("step-back"));
  await waitFor(() => expect(params().get("step")).toBeNull());
  const trigger = await chooseStep("intake");
  expect(within(trigger).getByTestId("node-tokens")).toHaveTextContent("No model was called");
});

test("in Spanish, an agent step's events are shown with \"Mostrar solo estos\" (events are masculine)", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  window.history.replaceState(null, "", `/runs/${runId}`);
  await i18n.changeLanguage("es");
  onTestFinished(async () => {
    await i18n.changeLanguage("en");
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const steps = await screen.findByTestId("run-steps", {}, WAIT);
  const buttons = within(steps).getAllByRole("button");
  fireEvent.click(buttons[buttons.length - 1]);
  const count = await screen.findByTestId("step-event-count", {}, WAIT);
  expect(within(count).getByRole("button")).toHaveTextContent(/^Mostrar solo estos$/);
});

test("a finished workflow run's totals are its totals, not \"so far\"", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  expect(await screen.findByRole("heading", { name: "Totals" }, WAIT)).toBeInTheDocument();
  expect(screen.queryByText("Totals so far")).toBeNull();
});
