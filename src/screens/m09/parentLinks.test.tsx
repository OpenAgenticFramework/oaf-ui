// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The links between a workflow's agent step and the agent run it started (runs step 2d, the user's decisions 2 and
 * 3 of 2026-12-24). The data, by the M08 contract (OpenAgenticFramework docs/architecture/contracts/M08-workflows.md,
 * `agent.published`): each output item of the step is `{answer, data, files, run}`, `run` the agent run it started;
 * the agent run's `parent_run_id` is the workflow run. Every branch where the link cannot be made shows none.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantE1Run } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { chooseStep } from "./runPage.testing";
import { childRunOf } from "./parentStep";

const POLL = 5;
const WAIT = { timeout: 8000 };

test("a step's output names its agent run only by a run id: in an item, a list of items or a port's items", () => {
  expect(childRunOf({ answer: "urgent", data: null, files: [], run: "run_7" })).toBe("run_7");
  expect(childRunOf([{ answer: "a", run: "run_01a29" }])).toBe("run_01a29");
  expect(childRunOf({ main: [{ answer: "a", run: "run_8" }] })).toBe("run_8");
  // A quick agent's or an old run's output: no run, an empty one, or a word that is not a run id.
  expect(childRunOf({ answer: "a", run: null })).toBeNull();
  expect(childRunOf({ answer: "a", run: "" })).toBeNull();
  expect(childRunOf({ answer: "a", run: "Triage helper" })).toBeNull();
  expect(childRunOf({ answer: "a" })).toBeNull();
  expect(childRunOf(null)).toBeNull();
  expect(childRunOf("run_9")).toBeNull();
});

/** E1 played to the end, and an agent run whose parent is it; `link` is what the triage step's output says. */
function plantLinked(link: (child: string) => unknown, opts: { parentIsAgent?: boolean; node?: string } = {}) {
  const fake = new FakeApi();
  const { runId: workflowRunId } = plantE1Run(fake, { advance: true });
  const parent = opts.parentIsAgent ? fake.plantRun({ outcome: "succeeded" }) : workflowRunId;
  const child = fake.plantTraceRun({ parentRunId: parent, awaited: true, steps: [{ type: "run.output.produced", payload: { answer: "urgent" } }] });
  for (const row of fake.runSteps.get(workflowRunId) ?? []) {
    if (row.node_id === (opts.node ?? "triage") && row.status === "succeeded") row.output = { ...(row.output as object), run: link(child) };
  }
  return { fake, workflowRunId, child };
}

async function openRun(fake: FakeApi, runId: string) {
  window.history.replaceState(null, "", `/runs/${runId}`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
}

test("an agent run started by a workflow step says \"Back to step <name> in <workflow run>\", and not \"Another run\"", { timeout: 30_000 }, async () => {
  const { fake, workflowRunId, child } = plantLinked((id) => id);
  await openRun(fake, child);
  const back = await screen.findByRole("link", { name: "Back to step triage in Support intake" }, WAIT);
  expect(back).toHaveAttribute("href", `/runs/${workflowRunId}?step=triage`);
  expect(screen.getByTestId("run-back-step")).toHaveTextContent("Back to step triage in Support intake");
  // The parent lives in one place: the meta line no longer says "Another run".
  expect(screen.queryByTestId("run-starter")).toBeNull();
  // The answer says where else it is: the step's Output.
  const other = await screen.findByTestId("run-answer-step-output", {}, WAIT);
  expect(within(other).getByRole("link")).toHaveAttribute("href", `/runs/${workflowRunId}?step=triage&io=output`);
});

for (const [label, link, opts] of [
  ["the step's output has no run (a quick agent, an old run)", () => null, {}],
  ["the step's output run is empty", () => "", {}],
  ["the step's output run is not a run id", () => "Triage helper", {}],
  ["no step of the parent names this run", () => "run_other", {}],
  ["the parent is not a workflow run", (id: string) => id, { parentIsAgent: true }],
] as const) {
  test(`no link to a step when ${label}: the meta keeps "Another run"`, { timeout: 30_000 }, async () => {
    const { fake, child } = plantLinked(link as (child: string) => unknown, opts);
    await openRun(fake, child);
    await waitFor(() => expect(screen.getByTestId("run-starter")).toHaveTextContent("Another run"), WAIT);
    // Time for the parent's reads to land, if any were to bring a link.
    await new Promise((done) => setTimeout(done, 100));
    expect(screen.queryByTestId("run-back-step")).toBeNull();
    expect(screen.queryByTestId("run-answer-step-output")).toBeNull();
  });
}

test("a workflow agent step links to the agent run it started, and its Output to that run's answer", { timeout: 30_000 }, async () => {
  const { fake, workflowRunId, child } = plantLinked((id) => id);
  await openRun(fake, workflowRunId);
  const panel = await chooseStep("triage");
  const open = await within(panel).findByRole("link", { name: "Open its agent run" }, WAIT);
  expect(open).toHaveAttribute("href", `/runs/${child}`);
  fireEvent.mouseDown(within(panel).getByRole("tab", { name: "Output" }), { button: 0 });
  const answer = await within(panel).findByTestId("step-output-agent-answer", {}, WAIT);
  expect(within(answer).getByRole("link")).toHaveAttribute("href", `/runs/${child}#run-answer-heading`);
});

test("a workflow agent step whose output names no run has no agent run link", { timeout: 30_000 }, async () => {
  const { fake, workflowRunId } = plantLinked(() => null);
  await openRun(fake, workflowRunId);
  const panel = await chooseStep("triage");
  await new Promise((done) => setTimeout(done, 100));
  expect(within(panel).queryByRole("link", { name: "Open its agent run" })).toBeNull();
  expect(within(panel).queryByTestId("step-output-agent-answer")).toBeNull();
});

test("arriving at a workflow run with ?step= (as \"Back to step\" does) chooses the step and focuses its heading", { timeout: 30_000 }, async () => {
  const { fake, workflowRunId } = plantLinked((id) => id);
  window.history.replaceState(null, "", `/runs/${workflowRunId}?step=triage`);
  await renderSignedIn(fake, () => <RunPage runId={workflowRunId} pollMs={POLL} />);
  await waitFor(() => expect(document.activeElement?.id).toBe("step-triage"), WAIT);
  expect(screen.getByTestId("run-announcer")).toHaveTextContent(/^Step triage shown, 2 of 6\.$/);
});

test("arriving at an agent run with #run-answer-heading (from a step's Output) focuses its answer's heading", { timeout: 30_000 }, async () => {
  const { fake, child } = plantLinked((id) => id);
  window.history.replaceState(null, "", `/runs/${child}#run-answer-heading`);
  await renderSignedIn(fake, () => <RunPage runId={child} pollMs={POLL} />);
  await waitFor(() => expect(document.activeElement?.id).toBe("run-answer-heading"), WAIT);
});
