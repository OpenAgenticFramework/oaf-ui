// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #286 P2: a workflow run waiting on its agent step's run, as the service sends it (runs step 2h).
 *
 * While an agent step's agent run works, the service sends `run.run.waiting` (`wait_kind: "child"`) and the run is
 * `waiting` (it sends `run.run.resumed` once the child ended). The fakes kept the run `running`, so no test saw what the
 * page shows then. A run waiting on a step's run is not waiting on a person: the header says Working, not Needs you;
 * the agent step reads as running on the diagram; and the page carries on by itself to the end.
 */
import { screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { e1Script, e1StepRows, plantE1Run } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { openTimeline } from "./runPage.testing";

const POLL = 5;
const WAIT = { timeout: 8000 };

/** Each change of the header's status and the agent step's state on the diagram, in order. */
function watch(): { seen: string[]; stop(): void } {
  const seen: string[] = [];
  const record = () => {
    const holder = document.querySelector("[data-run-status]");
    const badge = holder?.querySelector("[data-state]");
    const triage = [...document.querySelectorAll("[data-node=triage][data-state]")].find((el) => !el.closest("[data-testid=node-run-panel]"));
    if (!holder || !badge) return;
    const entry = `${holder.getAttribute("data-run-status")}/${badge.textContent}/triage:${triage?.getAttribute("data-state") ?? "-"}`;
    if (seen.at(-1) !== entry) seen.push(entry);
  };
  const observer = new MutationObserver(record);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  return { seen, stop: () => observer.disconnect() };
}

test("a run waiting on its agent step's run reads Working with the step running, then carries on to the end", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  // E1 played to its approval. The approval's request is planted only once the run is there, as the service makes
  // it then: planted before, it would be open while the agent step works, and the run would rightly need the person.
  const actionId = "pact_agent_wait";
  const head = e1Script(actionId, "waiting");
  const runId = fake.plantWorkflowRun({ workflowId, version: 1, script: head.slice(0, -1), steps: e1StepRows() });
  const seen = watch();
  window.history.replaceState(null, "", `/runs/${runId}`);
  // Held until the diagram is drawn, so each state of the run is seen on it.
  fake.holdRuns = true;
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(document.querySelector("[data-node=triage][data-state]")).not.toBeNull(), WAIT);
  fake.holdRuns = false;
  await waitFor(() => expect(fake.runs.get(runId)!.position).toBe(head.length - 1), WAIT);
  fake.plantPendingAction({ id: actionId, kind: "workflow_approval", run_id: runId, step_id: "stp_sign_off", created_by_run: runId, subject: "Approve the urgent ticket" });
  fake.continueRun(runId, head.slice(-1));
  await waitFor(() => expect(seen.seen.at(-1)).toBe("waiting/Needs you/triage:done"), WAIT);
  fake.continueRun(runId, e1Script(actionId).slice(head.length));
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  seen.stop();
  // It was seen waiting on its agent step's run: Working, the step running; never Needs you then.
  const onChild = seen.seen.filter((s) => s.startsWith("waiting/") && s.endsWith("triage:running"));
  expect(onChild.length).toBeGreaterThan(0);
  for (const entry of onChild) expect(entry).toBe("waiting/Working/triage:running");
  // Then working again, and Needs you only at the approval; it carried on by itself to the end.
  expect(seen.seen.slice(seen.seen.indexOf(onChild.at(-1)!))).toContain("running/Working/triage:done");
  expect(seen.seen.at(-1)).toBe("succeeded/Done/triage:done");
  // The timeline says the run started another run and that it ended.
  const log = await openTimeline();
  expect(log).toHaveTextContent("Started another run");
  expect(log).toHaveTextContent("Another run it started ended");
});
