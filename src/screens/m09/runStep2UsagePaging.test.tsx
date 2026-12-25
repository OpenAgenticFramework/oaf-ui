// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #286 P2: a step's tokens, and a run tree's total, read every page of an agent run's events (runs step 2h).
 *
 * The service serves a run's events 50 at a time unless asked for more, and at most 200 (oaf-orchestrator
 * `list_run_events`). The step panel and the tree total read one page, so on an agent run longer than that its
 * `run.engine.finished` was never read: the panel showed the first page's model calls as the total, and kept it. Now
 * both read the whole run first (`readWholeRun`): until it is read, the panel shows "—"; if a page is refused, "Not
 * reported"; never a part of the run as its total.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantLiveAgentStepRun } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { chooseStep } from "./runPage.testing";
import { UsageTotals } from "./UsageTotals";

const POLL = 5;
const WAIT = { timeout: 8000 };

async function openStep(fake: FakeApi, runId: string, step: string) {
  window.history.replaceState(null, "", `/runs/${runId}`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  return chooseStep(step);
}

test("a step whose agent run is longer than one page shows the engine's total, not its first page's calls", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId, children } = plantLiveAgentStepRun(fake, { items: 1, calls: 80 });
  expect(fake.runs.get(children[0])!.events.length).toBeGreaterThan(200);
  const panel = await openStep(fake, runId, "triage");
  await waitFor(() => expect(within(panel).getByTestId("node-tokens")).toHaveTextContent("160 tokens in, 80 out"), WAIT);
  expect(within(panel).getByTestId("node-tokens")).not.toHaveTextContent("counted from its model calls");
});

test("while a later page is on its way the step shows no figure, and a refused page reads Not reported", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId, children } = plantLiveAgentStepRun(fake, { items: 1, calls: 80 });
  const path = `/v1/runs/${children[0]}/events`;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  // A first page answers; every later one is held, then refused.
  fake.on(
    "GET",
    path,
    async (req) => {
      if (req.query.get("after") === null) return fake.answerUnheld(req);
      await held;
      return new Response(JSON.stringify({ code: "service.unavailable" }), { status: 503, headers: { "content-type": "application/json" } });
    },
    100,
  );
  const panel = await openStep(fake, runId, "triage");
  await waitFor(() => expect(fake.requestsTo(path).some((r) => r.query.get("after") !== null)).toBe(true), WAIT);
  expect(within(panel).getByTestId("node-tokens")).toHaveTextContent(/^—$/);
  release();
  await waitFor(() => expect(within(panel).getByTestId("node-tokens")).toHaveTextContent("Not reported"), WAIT);
  expect(within(panel).getByTestId("node-tokens")).not.toHaveTextContent(/\d/);
});

test("the tree total reads every page of a child run longer than one", async () => {
  const fake = new FakeApi();
  const parent = fake.plantTraceRun({ steps: [{ type: "run.engine.finished", payload: { usage: { input_tokens: 1, output_tokens: 1 } } }] });
  const calls = Array.from({ length: 80 }, () => [
    { type: "run.tool_call.started", payload: { tool_id: "web.fetch", schema_version: 1, input: {}, untrusted: false } },
    { type: "run.tool_call.completed", payload: { tool_id: "web.fetch", schema_version: 1, output: {}, error: null, untrusted: false } },
    { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", latency_ms: 10, usage: { input_tokens: 2, output_tokens: 1 } } },
  ]).flat();
  fake.plantTraceRun({ parentRunId: parent, steps: [...calls, { type: "run.engine.finished", payload: { usage: { input_tokens: 500, output_tokens: 90 } } }] });
  await renderSignedIn(fake, () => <UsageTotals runId={parent} events={fake.runs.get(parent)!.events} over pollMs={POLL} />);
  expect(await screen.findByTestId("run-usage-tree")).toHaveTextContent("501 tokens in, 91 out");
});
