// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #280's open items on the run header's Input and Result rows (runs step 2d): a workflow run whose pinned
 * version cannot be read keeps its rows; the Result line never shows a raw run id; a last step that failed says so.
 */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { E1_GRAPH, e1Script, e1StepRows } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { oneLine } from "./RunIoRows";

const POLL = 5;
const WAIT = { timeout: 8000 };

type Script = ReturnType<typeof e1Script>;

/** E1 played to the end, its script changed by `edit`; `unreadable`: its pinned version cannot be read. */
async function openE1(edit: (script: Script) => Script = (s) => s, opts: { unreadable?: boolean } = {}) {
  const fake = new FakeApi();
  const workflowId = fake.workflows.draft("Support intake", E1_GRAPH).id;
  fake.workflows.publishAsSomebody(workflowId);
  if (opts.unreadable) fake.on("GET", `/v1/workflows/${workflowId}/versions/1`, () => errorResponse(404, "workflow.not_found"), 100);
  const runId = fake.plantWorkflowRun({ workflowId, version: 1, script: edit(e1Script("pact_links")), steps: e1StepRows(), advance: true });
  window.history.replaceState(null, "", `/runs/${runId}`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).not.toHaveTextContent(/Running|Queued/), WAIT);
  return { fake, runId };
}

test("a result line says an agent step's answer, never the id of the run that answered (review #280 P2-4)", () => {
  const item = { answer: "cold: I don't have enough to go on", data: { score: 2 }, files: [], run: "run_01a29f" };
  expect(oneLine(item)).toBe("cold: I don't have enough to go on");
  expect(oneLine({ main: [item] })).toBe("cold: I don't have enough to go on");
  // No answer: the other plain fields, still without the run's id.
  expect(oneLine({ status: "sent", files: [], run: "run_01a29f" })).toBe("sent");
  expect(oneLine({ status: "sent", id: "run_01a29f", count: 2 })).toBe("status sent · count 2");
  expect(oneLine({ files: [], run: "run_01a29f" })).toBeNull();
  expect(oneLine({ data: { score: 2 }, files: [], run: "run_01a29f" })).toBe('{"data":{"score":2}}');
  // Nor alone, in a list, as the value itself, or deeper in the JSON fallback.
  expect(oneLine({ run: "run_01a29f" })).toBeNull();
  expect(oneLine({ id: "run_01a29f" })).toBeNull();
  expect(oneLine([{ run: "run_01a29f" }])).toBeNull();
  expect(oneLine("run_01a29f")).toBeNull();
  expect(oneLine({ data: { score: 2, run: "run_01a29f", files: [] }, files: [], run: "run_01a29f" })).toBe('{"data":{"score":2}}');
  expect(oneLine({ note: "kept" })).toBe("kept");
});

test("a workflow run whose pinned version cannot be read keeps its Input and Result rows, without links (review #280 P2-1)", { timeout: 30_000 }, async () => {
  await openE1((s) => s, { unreadable: true });
  const input = await screen.findByTestId("run-io-input", {}, WAIT);
  expect(screen.getByTestId("run-io-input-value")).toHaveTextContent("Refund now");
  expect(screen.queryByTestId("run-io-input-link")).toBeNull();
  expect(input).toBeInTheDocument();
  // The run ended with an output: it is the result, with no step to link to.
  await waitFor(() => expect(screen.getByTestId("run-io-result-value")).toHaveTextContent("routed true"), WAIT);
  expect(screen.queryByTestId("run-io-result-link")).toBeNull();
});

test("a run whose last step failed says that step failed, not that the run ended before it (review #280 P3-1)", { timeout: 30_000 }, async () => {
  await openE1((script) => [
    ...script.slice(0, -1),
    {
      status: "failed",
      events: [
        { type: "run.step.failed", payload: { step_id: "stp_notify", error: { code: "step.timeout" }, will_retry: false } },
        { type: "run.run.failed", payload: { reason: "step_failed" } },
      ],
    },
  ]);
  await waitFor(() => expect(screen.getByTestId("run-io-result-wait")).toHaveTextContent("No result: notify failed"), WAIT);
});

test("after the browser's Back from a header link, focus is not lost and the address has no step or tab (review #280 P3-2)", { timeout: 30_000 }, async () => {
  await openE1();
  const link = await screen.findByTestId("run-io-result-link", {}, WAIT);
  link.focus();
  fireEvent.click(link);
  const query = () => new URLSearchParams(window.location.search);
  await waitFor(() => expect(query().get("step")).toBe("notify"));
  // The Output choice is part of the step's history entry (review #283 P3).
  expect(query().get("io")).toBe("output");
  await waitFor(() => expect(document.activeElement?.id).toBe("step-notify"));
  // The link of the step already chosen: the step's heading takes focus again and the page says so again, in a new
  // message (review #283 P3).
  const said = screen.getByTestId("run-announcer").firstElementChild;
  (document.activeElement as HTMLElement).blur();
  fireEvent.click(screen.getByTestId("run-io-result-link"));
  await waitFor(() => expect(document.activeElement?.id).toBe("step-notify"));
  await waitFor(() => expect(screen.getByTestId("run-announcer").firstElementChild).not.toBe(said));
  expect(screen.getByTestId("run-announcer")).toHaveTextContent(/^Step notify shown, \d+ of \d+\.$/);
  // Choosing it again adds no history entry: one Back leaves the step.
  const move = async (go: () => void) =>
    act(async () => {
      const popped = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
      go();
      await popped;
    });
  await move(() => window.history.back());
  await waitFor(() => expect(query().get("step")).toBeNull());
  expect(query().get("io")).toBeNull();
  await waitFor(() => expect(document.activeElement).not.toBe(document.body));
  // Forward comes back to the step on its Output tab.
  await move(() => window.history.forward());
  await waitFor(() => expect(query().get("step")).toBe("notify"));
  expect(query().get("io")).toBe("output");
  expect(within(await screen.findByTestId("node-run-panel")).getByRole("tab", { name: "Output" })).toHaveAttribute("aria-selected", "true");
});
