// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A code step that raised (UX redesign): the failure says it in the catalogue's words, adds the exception
 * type only from the structured `error.details.exception_type` when it is a plain identifier, and links
 * "Show in timeline" to that step's rows in the run's timeline (no dialog, decision 20).
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantE1Run } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import { LiveRunCard } from "./LiveRun";
import RunPage from "./RunPage";
import { timelineHref } from "./stepReveal";

const POLL = 5;
const WAIT = { timeout: 8000 };
const TRACEBACK = 'Traceback (most recent call last):\n  File "<code node>", line 3, in run\nKeyError: \'city\'\n';

let scrolled: Element[] = [];
beforeEach(() => {
  scrolled = [];
  // jsdom has no layout: the scroll is recorded instead.
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
    scrolled.push(this);
  });
});
afterEach(() => window.history.replaceState(null, "", "/"));

/** A failed run of E1 whose `triage` step raised: a log with a traceback, then a `step.code_error` carrying `error`. */
function plantCodeFailure(error: Record<string, unknown> = { code: "step.code_error", message: "KeyError: 'city'" }) {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const runId = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    advance: true,
    script: [
      {
        status: "running",
        events: [
          { type: "run.step.started", payload: { step_id: "s1", node_id: "intake", attempt: 1 } },
          { type: "run.step.succeeded", payload: { step_id: "s1", node_id: "intake", attempt: 1, output: [{}] } },
          { type: "run.step.started", payload: { step_id: "s2", node_id: "triage", attempt: 1 } },
          { type: "run.log.appended", payload: { step_id: "s2", line: TRACEBACK } },
          { type: "run.step.failed", payload: { step_id: "s2", will_retry: false, error } },
        ],
      },
      { status: "failed", events: [{ type: "run.run.failed", payload: { reason: "step_failed" } }] },
    ],
  });
  return { fake, runId };
}

test("the banner says it in words, with no exception type when the event has no structured one, and links to the step", { timeout: 30_000 }, async () => {
  const { fake, runId } = plantCodeFailure();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const banner = await screen.findByTestId("run-failure", {}, WAIT);
  await waitFor(() => expect(within(banner).getByText("The code in this step raised an error.")).toBeVisible(), WAIT);
  // The traceback and the message (which name KeyError) are never parsed into the banner.
  expect(banner).not.toHaveTextContent("KeyError");
  expect(within(banner).queryByTestId("run-failure-exception")).toBeNull();
  const link = within(banner).getByRole("link", { name: "Show in timeline" });
  expect(link).toHaveAttribute("href", timelineHref(runId, "s2"));
});

test("a structured exception type is shown beside the words; an invalid one is dropped", { timeout: 30_000 }, async () => {
  const good = plantCodeFailure({ code: "step.code_error", message: "free text", details: { exception_type: "KeyError" } });
  const first = await renderSignedIn(good.fake, () => <RunPage runId={good.runId} pollMs={POLL} />);
  const banner = await screen.findByTestId("run-failure", {}, WAIT);
  await waitFor(() => expect(within(banner).getByTestId("run-failure-exception")).toHaveTextContent("Error type: KeyError"), WAIT);
  expect(banner).not.toHaveTextContent("free text");
  first.unmount();

  const bad = plantCodeFailure({ code: "step.code_error", details: { exception_type: "KeyError: 'city' <b>x</b>" } });
  await renderSignedIn(bad.fake, () => <RunPage runId={bad.runId} pollMs={POLL} />);
  const other = await screen.findByTestId("run-failure", {}, WAIT);
  await waitFor(() => expect(within(other).getByText("The code in this step raised an error.")).toBeVisible(), WAIT);
  expect(within(other).queryByTestId("run-failure-exception")).toBeNull();
  expect(other).not.toHaveTextContent("<b>");
});

test("another kind of step failure has no link", { timeout: 30_000 }, async () => {
  const { fake, runId } = plantCodeFailure({ code: "step.timeout", message: "slow" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const banner = await screen.findByTestId("run-failure", {}, WAIT);
  await waitFor(() => expect(within(banner).getByText("The step took longer than its time limit.")).toBeVisible(), WAIT);
  expect(within(banner).queryByRole("link", { name: "Show in timeline" })).toBeNull();
});

test("pressing the link opens the step and its logs, marks the step's rows and scrolls to its failure, without a dialog", { timeout: 30_000 }, async () => {
  const { fake, runId } = plantCodeFailure();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const banner = await screen.findByTestId("run-failure", {}, WAIT);
  const user = userEvent.setup();
  const address = window.location.href;
  await user.click(await within(banner).findByRole("link", { name: "Show in timeline" }, WAIT));

  const timeline = await screen.findByTestId("workflow-timeline", {}, WAIT);
  expect(timeline).toBeVisible();
  // The step is chosen: its panel is open beside the diagram (runs step 2).
  await waitFor(() => expect(screen.getByTestId("node-run-panel")).toBeVisible(), WAIT);
  await waitFor(() => expect(timeline.querySelectorAll("[data-highlighted]").length).toBeGreaterThan(2)); // started, its log line and its failure
  const rows = [...timeline.querySelectorAll<HTMLElement>("[data-highlighted]")];
  expect(rows.every((row) => row.dataset.step === "s2")).toBe(true);
  // The other step's rows are not marked.
  expect(timeline.querySelectorAll("[data-step='s1'][data-highlighted]")).toHaveLength(0);
  // It went to the step's failure, which has focus; the traceback it logged is on the timeline.
  const failed = rows.find((row) => row.textContent?.includes("A step failed"))!;
  expect(scrolled).toEqual([failed]);
  expect(failed).toHaveFocus();
  // Only the row it went to is the current one; the step's other rows are marked to the eye.
  expect(rows.filter((row) => row.getAttribute("aria-current") === "true")).toEqual([failed]);
  expect(timeline).toHaveTextContent("KeyError: 'city'");
  expect(screen.queryByRole("dialog")).toBeNull();
  // In place: the address only gained the chosen step, so Back closes it.
  const now = new URL(window.location.href);
  expect(now.pathname).toBe(new URL(address).pathname);
  expect(now.searchParams.get("step")).toBe(screen.getByTestId("node-run-panel").dataset.node);
  // Pressing it again scrolls again.
  await user.click(within(banner).getByRole("link", { name: "Show in timeline" }));
  await waitFor(() => expect(scrolled).toEqual([failed, failed]));
});

test("a run page opened with ?step= shows that step", { timeout: 30_000 }, async () => {
  const { fake, runId } = plantCodeFailure();
  window.history.replaceState(null, "", `/runs/${runId}?step=s2`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const timeline = await screen.findByTestId("workflow-timeline", {}, WAIT);
  await waitFor(() => expect(scrolled.length).toBeGreaterThan(0), WAIT);
  // Always to the step's failure row, the one place (the page may draw the timeline again while it loads).
  for (const row of scrolled) {
    expect(row).toHaveAttribute("data-step", "s2");
    expect(row).toHaveAttribute("data-highlighted");
    expect(row).toHaveTextContent("A step failed");
  }
  expect(screen.getByTestId("node-run-panel")).toBeVisible();
  expect(timeline.querySelectorAll("[data-highlighted]").length).toBeGreaterThan(1);
});

test("a step the timeline does not have marks and scrolls to nothing", { timeout: 30_000 }, async () => {
  const { fake, runId } = plantCodeFailure();
  window.history.replaceState(null, "", `/runs/${runId}?step=nope`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const timeline = await screen.findByTestId("workflow-timeline", {}, WAIT);
  await within(await screen.findByTestId("run-failure", {}, WAIT)).findByRole("link", { name: "Show in timeline" }, WAIT);
  expect(timeline.querySelectorAll("[data-highlighted]")).toHaveLength(0);
  expect(scrolled).toEqual([]);
});

test("the live run card says it in words and links to the run page's timeline", { timeout: 30_000 }, async () => {
  const { fake, runId } = plantCodeFailure({ code: "step.code_error", details: { exception_type: "ValueError" } });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  const card = await screen.findByTestId("live-run", {}, WAIT);
  const cause = await within(card).findByTestId("run-failure-cause", {}, WAIT);
  expect(cause).toHaveTextContent("The code in this step raised an error.");
  expect(cause).toHaveTextContent("Error type: ValueError");
  expect(card).not.toHaveTextContent("KeyError");
  expect(within(card).getByRole("link", { name: "Show in timeline" })).toHaveAttribute("href", timelineHref(runId, "s2"));
});
