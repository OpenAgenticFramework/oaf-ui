// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import type { CanvasNodeContentProps } from "../../ds/canvas";
import { createI18n } from "../../i18n";
import { RunStepMeta, RunStepsProvider } from "./runStepWords";
import { resolveNodes, stepRowOf, workflowRunModel } from "./workflowRun";

function events(entries: { type: string; payload: Record<string, unknown> }[]): RunEvent[] {
  return entries.map((e, n) => {
    const seq = n + 1;
    return { id: `evt_${seq}`, run_id: "run_1", seq, epoch: 1, type: e.type, time: new Date(Date.UTC(2026, 10, 19, 9, 0, seq)).toISOString(), actor: { kind: "system", id: "m09" }, tenant_id: null, scope: "tenant", payload: e.payload, schema_version: 1 } as RunEvent;
  });
}

/** The meta of the step `triage`, as the run's canvas draws it, from the run's events and the rows the server listed. */
function triageMeta(end: string, listed: Record<string, unknown>[]) {
  const model = workflowRunModel(
    events([
      // Item 1 of 3 finished, then the run ended; the server lists items 2 and 3, which never started.
      { type: "run.step.started", payload: { step_id: "s_t", node_id: "triage", item_index: 0, attempt: 1 } },
      { type: "run.step.succeeded", payload: { step_id: "s_t", node_id: "triage", attempt: 1, output: [{}] } },
      { type: end, payload: {} },
    ]),
  );
  const views = resolveNodes(model, { nodeIds: ["triage"], edges: [], steps: listed.map(stepRowOf), runSucceeded: false, actionStepId: null });
  const node = { id: "triage" } as CanvasNodeContentProps["node"];
  render(
    <I18nextProvider i18n={createI18n("en")}>
      <RunStepsProvider source={{ views, over: true }}>
        <RunStepMeta node={node} {...({} as Omit<CanvasNodeContentProps, "node">)} />
      </RunStepsProvider>
    </I18nextProvider>,
  );
  return screen.getByTestId("run-step");
}

const NEVER_RAN = [
  { id: "s_t2", node_id: "triage", item_index: 1, status: "queued" },
  { id: "s_t3", node_id: "triage", item_index: 2, status: "queued" },
];

test.each([
  ["run.run.cancelled", "skipped"],
  ["run.run.failed", "failed"],
])("a per-item step a run left with items never run says n of m on its badge once the run is %s, not only while it works", (end, state) => {
  const meta = triageMeta(end, NEVER_RAN);
  expect(meta).toHaveAttribute("data-state", state);
  expect(screen.getByTestId("node-items")).toHaveTextContent("1 of 3 items");
});

test("a per-item step whose every known item is done says no n of m once the run stopped", () => {
  const meta = triageMeta("run.run.cancelled", []);
  expect(meta).toHaveAttribute("data-state", "done");
  expect(screen.queryByTestId("node-items")).toBeNull();
});
