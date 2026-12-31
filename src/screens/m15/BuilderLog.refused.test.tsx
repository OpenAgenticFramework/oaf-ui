// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A step the platform refused says so** (oaf-ui#145, N1): on a second round the assistant's read of its
 * own test run came back `auth.forbidden`, and the panel still said "Last step: Read what happened in a
 * run" with a check, as if it had read it; Steps showed the label alone, the refusal only in the detail.
 * Events are in the shape the box writes: a completion whose `error` is `{ code }` when refused.
 */
import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import type { RunEvent } from "../../api/runs";
import { renderSignedIn } from "../harness";
import { BuilderLog, logLinesOf } from "./BuilderLog";
import { LastStep } from "./builderPanelParts";

let seq = 0;
const started = (tool: string, request: Record<string, unknown>): RunEvent =>
  ({ id: `ev_${++seq}`, seq, type: "run.tool_call.started", payload: { tool_id: tool, schema_version: 1, input: request, untrusted: false } }) as unknown as RunEvent;
const completed = (tool: string, output: unknown, error: { code: string } | null = null): RunEvent =>
  ({ id: `ev_${++seq}`, seq, type: "run.tool_call.completed", payload: { tool_id: tool, schema_version: 1, output, untrusted: false, error } }) as unknown as RunEvent;

const round = (readError: { code: string } | null) => [
  started("agents.request_test_run", { path: "/v1/agents/agt_1/test-runs", body: { approved_action_id: "pa_1" } }),
  completed("agents.request_test_run", { run_id: "run_1" }),
  started("runs.get", { path: "/v1/runs/run_1" }),
  completed("runs.get", readError ? null : { id: "run_1", status: "succeeded" }, readError),
  // As on the instance: the last step was the run's events (`listRunEvents`).
  started("runs.events", { path: "/v1/runs/run_1/events" }),
  completed("runs.events", readError ? null : { items: [] }, readError),
];

test("a last step that was refused shows a warning and its reason, never a check, and Steps says it beside the label", async () => {
  const lines = logLinesOf(round({ code: "auth.forbidden" }));
  await renderSignedIn(new FakeApi(), () => (
    <>
      <LastStep lines={lines} approvalRules={new Map()} onShow={() => undefined} />
      <BuilderLog lines={lines} changes={[]} onUndone={() => undefined} />
    </>
  ));
  const last = await screen.findByTestId("builder-last-step");
  expect(last).toHaveTextContent("Last step was refused: Read what happened in a run");
  expect(within(last).getByTestId("builder-last-step-reason")).toHaveTextContent("You do not have permission to do this.");
  expect(last).not.toHaveTextContent("Last step: ");

  const read = screen.getAllByTestId("builder-log-line").at(-1)!;
  expect(read).toHaveAttribute("data-refused", "auth.forbidden");
  expect(within(read).getByTestId("builder-log-refused")).toHaveTextContent("Refused: You do not have permission to do this.");
  // Each refused read says so; the test start worked and its line says nothing of a refusal.
  expect(screen.getAllByTestId("builder-log-refused")).toHaveLength(2);
  expect(within(screen.getAllByTestId("builder-log-line")[0]).queryByTestId("builder-log-refused")).toBeNull();
});

test("a last step that worked keeps its plain line", async () => {
  const lines = logLinesOf(round(null));
  await renderSignedIn(new FakeApi(), () => <LastStep lines={lines} approvalRules={new Map()} onShow={() => undefined} />);
  const last = await screen.findByTestId("builder-last-step");
  expect(last).toHaveTextContent("Last step: Read what happened in a run");
  expect(within(last).queryByTestId("builder-last-step-reason")).toBeNull();
  expect(screen.queryByTestId("builder-log-refused")).toBeNull();
});

// ---- While a turn is out (oaf-ui#170 part 1) ----

test("with no step yet, a turn out says the assistant is starting, never 'No steps yet'", async () => {
  await renderSignedIn(new FakeApi(), () => <LastStep lines={[]} approvalRules={new Map()} working onShow={() => undefined} />);
  const empty = await screen.findByTestId("builder-last-step-empty");
  expect(empty).toHaveTextContent("The assistant is starting…");
  expect(empty).not.toHaveTextContent(/No steps yet/);
});

test("with no step and no turn out, it still says the assistant starts with the first message", async () => {
  await renderSignedIn(new FakeApi(), () => <LastStep lines={[]} approvalRules={new Map()} onShow={() => undefined} />);
  expect(await screen.findByTestId("builder-last-step-empty")).toHaveTextContent("No steps yet: the assistant starts with your first message.");
});

test("a refusal the assistant is working past is softened: no warning tone, and it says the assistant goes on", async () => {
  const lines = logLinesOf(round({ code: "auth.forbidden" }));
  await renderSignedIn(new FakeApi(), () => <LastStep lines={lines} approvalRules={new Map()} working onShow={() => undefined} />);
  const last = await screen.findByTestId("builder-last-step");
  expect(last).toHaveTextContent("A step was refused, the assistant goes on: Read what happened in a run");
  expect(within(last).getByTestId("builder-last-step-reason")).toHaveTextContent("You do not have permission to do this.");
  const icon = last.querySelector("svg")!;
  expect(icon).toHaveAttribute("data-tone", "muted");
  expect(icon.getAttribute("class")).not.toMatch(/text-warning/);
});
