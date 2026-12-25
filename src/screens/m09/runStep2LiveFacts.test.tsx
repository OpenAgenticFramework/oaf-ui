// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #285 P2-C: a workflow step's duration and tokens, from what the service really sends (runs step 2g).
 *
 * The step panel read both from `run.step.succeeded`'s `duration_ms` and `tokens`, which the service never sends, so
 * a live panel never showed them while every fake test did. Now:
 * - **Duration** is the step row's own timing (M09 `Step.started_at`, `Step.ended_at`); a row without it shows none.
 * - **Tokens** are the child agent run's usage (M07 `run.engine.finished` `usage`), and its **model** the one its engine
 *   started with (`run.engine.started` `model`). One place per component (the PO's decision): a step shows tokens only
 *   when it has exactly one linked agent run; with two or more they are not summed at step level, each item's agent run
 *   shows its own.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantLiveAgentStepRun } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { chooseStep } from "./runPage.testing";

const POLL = 5;
const WAIT = { timeout: 8000 };

async function openStep(fake: FakeApi, runId: string, step: string) {
  window.history.replaceState(null, "", `/runs/${runId}`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  return chooseStep(step);
}

test("a live-shaped agent step shows its row's duration and its agent run's tokens and model", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantLiveAgentStepRun(fake, { items: 1 });
  const panel = await openStep(fake, runId, "triage");
  await waitFor(() => expect(within(panel).getByTestId("step-place")).toHaveTextContent(/Done · 21 s$/), WAIT);
  await waitFor(() => expect(within(panel).getByTestId("node-tokens")).toHaveTextContent("120 tokens in, 30 out"), WAIT);
  expect(within(panel).getByTestId("node-model")).toHaveTextContent("model-1");
});

test("a step whose row has no timing shows no duration, even though its events have times", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantLiveAgentStepRun(fake, { items: 1, timing: false });
  const panel = await openStep(fake, runId, "triage");
  await waitFor(() => expect(within(panel).getByTestId("node-tokens")).toHaveTextContent("120 tokens in, 30 out"), WAIT);
  expect(within(panel).getByTestId("step-place")).toHaveTextContent(/Done$/);
  expect(within(panel).getByTestId("step-place")).not.toHaveTextContent("·");
});

test("a step over several items shows its duration but no step tokens: each item's agent run has its own", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId, children } = plantLiveAgentStepRun(fake, { items: 3 });
  expect(children).toHaveLength(3);
  const panel = await openStep(fake, runId, "triage");
  await waitFor(() => expect(within(panel).getByTestId("step-place")).toHaveTextContent(/Done · 21 s$/), WAIT);
  expect(within(panel).getByTestId("node-tokens")).toHaveTextContent("In each item's agent run");
  expect(within(panel).getByTestId("node-tokens")).not.toHaveTextContent(/\d/);
  expect(within(panel).queryByTestId("node-model")).toBeNull();
  // Not summed, and not read: no child run's events were asked for.
  for (const child of children) expect(fake.requestsTo(`/v1/runs/${child}/events`)).toHaveLength(0);
});

test("a step that is not an agent step says no model was called, and reads no agent run", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantLiveAgentStepRun(fake, { items: 1 });
  const panel = await openStep(fake, runId, "intake");
  await waitFor(() => expect(within(panel).getByTestId("step-place")).toHaveTextContent(/Done · 4 s$/), WAIT);
  expect(within(panel).getByTestId("node-tokens")).toHaveTextContent("No model was called");
  expect(within(panel).queryByTestId("node-model")).toBeNull();
});
