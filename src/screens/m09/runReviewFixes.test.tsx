// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The review of oaf-ui#264's P2s, folded into runs step 2: the heading waits for the name, the clock lives with the
 * steps, and a run's step is named with its state and time on a canvas that never says "press Delete".
 */
import { act, render, screen, waitFor } from "@testing-library/react";
import { Profiler, type ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantE1Run } from "../../api/fake.workflowRuns";
import { createI18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { clockTicks, RunStepsProvider, useStepWords } from "./runStepWords";
import type { WorkflowRunModel } from "./workflowRun";

const WAIT = { timeout: 8000 };

afterEach(() => {
  vi.useRealTimers();
});

test("the heading keeps its placeholder until the agent's name is known, never the untitled word first", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    "/v1/agents",
    async (req) => {
      await held;
      return fake.answerUnheld(req);
    },
    100,
  );
  const said: string[] = [];
  const observer = new MutationObserver(() => {
    const h1 = document.querySelector("[data-testid=run-heading]");
    if (h1) said.push(h1.textContent ?? "");
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={5} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toBeInTheDocument(), WAIT);
  // The run is read, its agent's name is not yet: no "Agent run".
  expect(screen.getByTestId("run-heading")).not.toHaveTextContent("Agent run");
  release();
  await waitFor(() => expect(screen.getByTestId("run-heading")).toHaveTextContent("Run: Support bot"), WAIT);
  observer.disconnect();
  expect(said.some((s) => s.includes("Agent run"))).toBe(false);
});

function Probe({ id }: { id: string }) {
  const words = useStepWords(id);
  return <span data-testid={`words-${id}`}>{words?.label}</span>;
}

test("the clock lives in the steps' provider: a tick redraws the working step, never what is around it", () => {
  vi.useFakeTimers();
  const start = new Date("2026-12-24T10:00:00Z");
  vi.setSystemTime(start);
  const i18n = createI18n("en");
  const model: WorkflowRunModel = {
    nodes: new Map([["fetch", { nodeId: "fetch", state: "running", attempts: [{ stepId: "s1", itemIndex: null, attempt: 1, state: "running", startedAt: start.toISOString(), endedAt: null, durationMs: null, tokens: null, errorCode: null, errorMessage: null, willRetry: false, input: undefined, output: undefined }], logs: [], skipReason: null }]]),
    nodeOfStep: new Map([["s1", "fetch"]]),
    waiting: null,
  } as unknown as WorkflowRunModel;
  const views = { fetch: { state: "running" as const, pendingActionId: null, progress: null } };
  const commits: string[] = [];
  const panel: ReactNode = (
    <Profiler id="panel" onRender={() => commits.push("panel")}>
      <p>A panel beside the steps</p>
    </Profiler>
  );
  render(
    <I18nextProvider i18n={i18n}>
      <RunStepsProvider source={{ views, over: false }} clock={{ model, ticking: true }}>
        {panel}
        <Probe id="fetch" />
      </RunStepsProvider>
    </I18nextProvider>,
  );
  const before = commits.length;
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.getByTestId("words-fetch")).toHaveTextContent(/3 s/);
  expect(commits.length).toBe(before);
});

test("the clock ticks while a step works, and keeps still while the run only waits on a person or is over", () => {
  const run = (state: string) => ({ nodes: new Map([["fetch", { nodeId: "fetch", state }], ["ask", { nodeId: "ask", state: "done" }]]) }) as unknown as WorkflowRunModel;
  expect(clockTicks(run("running"), false)).toBe(true);
  expect(clockTicks(run("waiting_for_person"), false)).toBe(false);
  expect(clockTicks(run("running"), true)).toBe(false);
  expect(clockTicks(run("done"), false)).toBe(false);
});

test("a run's step is named with its state and time, and the read-only canvas never says press Delete", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={5} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  await waitFor(() => expect(document.querySelector('.react-flow__node[data-id="triage"]')?.getAttribute("aria-label")).toMatch(/^Step triage, .+, Done · \d+(\.\d)? s$/), WAIT);
  expect(document.querySelector('.react-flow__node[data-id="reply"]')).toHaveAttribute("aria-label", expect.stringMatching(/, Skipped$/));
  // The keyboard instructions come first; the step's meta (its state and time here) follows them (oaf-ui#173).
  const describedBy = document.querySelector('.react-flow__node[data-id="triage"]')!.getAttribute("aria-describedby")!.split(" ");
  const description = document.getElementById(describedBy[0])!.textContent ?? "";
  expect(description).toBe("Press Enter or Space to open a step.");
  expect(document.body.textContent).not.toMatch(/Press Delete/);
});
