// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Cancel while a run starts (oaf-ui#99, option B): the starting card offers Cancel run once the start is
 * slow, says Cancelling after one press, asks for the cancel as soon as the id comes back, and says plainly
 * when there is no answer, with Check again sending the same request and the same key.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { useApi } from "../../api/react";
import { topLevelRun, type Run } from "../../api/runs";
import { renderScreen, renderSignedIn } from "../harness";
import { CancelNote, LiveRunCard, RunStarting } from "./LiveRun";
import { useStartCancel, type StartAnswer } from "./startCancel";

const KEY = "key-99";

/** One start of `agentId` with a fixed key, the starting card while it is out, and what it ended with. */
function Starter({ agentId, replay = true, answerWaitMs = 60_000 }: { agentId: string; replay?: boolean; answerWaitMs?: number }) {
  const client = useApi();
  const starting = useStartCancel({ answerWaitMs });
  const [out, setOut] = useState(false);
  const [ended, setEnded] = useState<StartAnswer<Run> | null>(null);
  const go = async () => {
    setOut(true);
    const answer = await starting.start(
      () =>
        client.POST("/v1/runs", {
          headers: { "Idempotency-Key": KEY },
          body: topLevelRun({ definition: { kind: "agent", id: agentId, version: 1 }, input: { message: "Hi" }, test: false }),
        }),
      (run) => run.id,
      { replay },
    );
    setEnded(answer);
    setOut(false);
  };
  return (
    <>
      <button type="button" onClick={() => void go()}>
        Go
      </button>
      {out && <RunStarting slowAfterMs={60} cancel={starting.view} />}
      {ended && <output data-testid="ended">{JSON.stringify({ id: ended.data?.id ?? null, cancelRequested: ended.cancelRequested, refused: ended.error !== undefined })}</output>}
    </>
  );
}

/** Holds every `POST /v1/runs` until `release()`; each held request is answered as the service would. */
function holdStarts(fake: FakeApi, times = 1) {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "POST",
    "/v1/runs",
    async (req) => {
      await held;
      return fake.answerUnheld(req);
    },
    times,
  );
  return () => release();
}

const ended = async () =>
  JSON.parse((await screen.findByTestId("ended", undefined, { timeout: 4000 })).textContent ?? "{}") as { id: string | null; cancelRequested: boolean; refused: boolean };

test("a_slow_start_offers_cancel_run_one_press_says_cancelling_and_the_cancel_goes_once_the_id_arrives", async () => {
  const fake = new FakeApi();
  fake.holdRuns = true;
  const agent = fake.publishAgent({ name: "Slow bot" });
  const release = holdStarts(fake);
  await renderSignedIn(fake, () => <Starter agentId={agent.id} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  const card = screen.getByTestId("run-starting");
  // Not before the start is slow: there is nothing to decide yet.
  expect(within(card).queryByRole("button", { name: "Cancel run" })).toBeNull();
  const cancel = await within(card).findByRole("button", { name: "Cancel run" });
  // Said once with the slow line, so a screen reader knows there is a way out.
  await waitFor(() => expect(within(card).getByTestId("run-announce")).toHaveTextContent("Starting is taking longer than usual. You can cancel it."));
  await user.click(cancel);

  // One press, no question: Cancelling, the line saying when it stops, and the focus on that line.
  expect(card).toHaveAttribute("data-phase", "cancelling");
  expect(within(card).getByTestId("run-working")).toHaveTextContent("Cancelling");
  const line = within(card).getByTestId("run-start-cancelling");
  expect(line).toHaveTextContent("It stops as soon as it starts. Keep this page open until then.");
  await waitFor(() => expect(line).toHaveFocus());
  expect(within(card).queryByRole("button", { name: "Cancel run" })).toBeNull();
  await waitFor(() => expect(within(card).getByTestId("run-announce")).toHaveTextContent("Cancelling. It stops as soon as it starts."));
  expect(card).toHaveClass("fb-sweep-ring");

  release();
  const result = await ended();
  expect(result.cancelRequested).toBe(true);
  expect(fake.requestsTo(`/v1/runs/${result.id}/cancel`, "POST")).toHaveLength(1);
});

test("without_a_press_nothing_changes_a_refusal_is_the_service_answer_and_nothing_is_cancelled", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Plain bot" });
  fake.failNext("POST", "/v1/runs", 409, "thread.busy");
  await renderSignedIn(fake, () => <Starter agentId={agent.id} />);
  await userEvent.click(screen.getByRole("button", { name: "Go" }));
  const result = await ended();
  expect(result).toEqual({ id: null, cancelRequested: false, refused: true });
  expect(fake.requests.filter((r) => r.path.endsWith("/cancel"))).toHaveLength(0);
});

test("a_cancel_that_lands_after_the_run_ended_counts_as_asked_and_its_card_says_it_finished_first", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Quick bot" });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async (req) => {
    await held;
    const answer = await fake.answerUnheld(req);
    const run = (await answer.clone().json()) as Run;
    fake.failNext("POST", `/v1/runs/${run.id}/cancel`, 409, "run.not_cancellable");
    return answer;
  });
  await renderSignedIn(fake, () => <Starter agentId={agent.id} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  await user.click(await screen.findByRole("button", { name: "Cancel run" }));
  release();
  const result = await ended();
  expect(result).toMatchObject({ cancelRequested: true, refused: false });
  expect(result.id).not.toBeNull();
});

test("no_answer_after_the_press_is_unclear_and_check_again_sends_the_same_request_with_the_same_key", async () => {
  const fake = new FakeApi();
  fake.holdRuns = true;
  const agent = fake.publishAgent({ name: "Lost bot" });
  // The first start never answers; the second, sent by Check again, does.
  fake.on("POST", "/v1/runs", () => new Promise<Response>(() => {}));
  await renderSignedIn(fake, () => <Starter agentId={agent.id} answerWaitMs={150} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  const card = screen.getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }));

  // Honest: no answer, so whether it started is not known; what Check again does; and the way to Runs.
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  expect(card).not.toHaveClass("fb-sweep-ring");
  expect(within(card).getByText("No answer")).toBeVisible();
  expect(within(card).getByTestId("run-start-unknown")).toHaveTextContent("No answer from the service, so it is unclear whether the run started.");
  expect(card).toHaveTextContent("Check again sends the same request once more: if the run exists it is cancelled, and no second run starts.");
  expect(within(card).getByRole("link", { name: "Open Runs" })).toHaveAttribute("href", "/runs");
  await waitFor(() => expect(within(card).getByTestId("run-announce")).toHaveTextContent("No answer from the service. It is unclear whether the run started."));

  await user.click(within(card).getByRole("button", { name: "Check again" }));
  const result = await ended();
  const starts = fake.requestsTo("/v1/runs", "POST");
  expect(starts).toHaveLength(2);
  expect(starts.map((r) => r.headers.get("Idempotency-Key"))).toEqual([KEY, KEY]);
  expect(result.cancelRequested).toBe(true);
  expect(fake.requestsTo(`/v1/runs/${result.id}/cancel`, "POST")).toHaveLength(1);
});

test("a_start_that_fails_without_the_service_answer_after_the_press_is_unclear_at_once", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Gateway bot" });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async () => {
    await held;
    return new Response("Bad gateway", { status: 502 });
  });
  await renderSignedIn(fake, () => <Starter agentId={agent.id} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  const card = screen.getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }));
  release();
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  expect(screen.queryByTestId("ended")).toBeNull();
});

test("a_start_with_no_key_is_never_sent_again_and_points_to_runs", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Draft bot" });
  fake.on("POST", "/v1/runs", () => new Promise<Response>(() => {}));
  await renderSignedIn(fake, () => <Starter agentId={agent.id} replay={false} answerWaitMs={100} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  const card = screen.getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }));
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  expect(within(card).queryByRole("button", { name: "Check again" })).toBeNull();
  expect(card).toHaveTextContent("Look in Runs to see whether it started.");
  expect(within(card).getByRole("link", { name: "Open Runs" })).toBeVisible();
});

test("the_starting_card_with_no_cancel_wiring_never_offers_cancel", async () => {
  renderScreen(new FakeApi(), () => <RunStarting slowAfterMs={20} />);
  expect(await screen.findByTestId("run-slow-start")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull();
});

const run = (status: Run["status"]): Run => ({ id: "run_1", status }) as Run;

test("the_cancel_note_says_it_stops_as_soon_as_it_starts_that_it_stopped_or_that_it_finished_first", () => {
  const first = renderScreen(new FakeApi(), () => <CancelNote run={run("starting")} />);
  expect(screen.getByTestId("run-cancel-note")).toHaveTextContent("It stops as soon as it starts.");
  // Nothing else had the focus (the starting card that held it is gone): the note takes it.
  expect(screen.getByTestId("run-cancel-note")).toHaveFocus();
  first.unmount();
  const second = renderScreen(new FakeApi(), () => <CancelNote run={run("cancelled")} />);
  expect(screen.getByTestId("run-cancel-note")).toHaveTextContent("It stopped as soon as it started. Nothing else will run.");
  second.unmount();
  renderScreen(new FakeApi(), () => <CancelNote run={run("succeeded")} />);
  expect(screen.getByTestId("run-cancel-note")).toHaveTextContent("It finished before it could be cancelled.");
});

test("a_live_card_whose_cancel_was_asked_while_it_started_says_cancelling_until_it_is_over", async () => {
  const fake = new FakeApi();
  fake.holdRuns = true;
  const runId = fake.plantRun();
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} cancelRequested />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(within(card).getByTestId("run-working")).toHaveTextContent("Cancelling"));
  expect(within(card).getByTestId("run-cancel-note")).toHaveTextContent("It stops as soon as it starts.");
});
