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
import { useStartCancel, type LateRun, type StartAnswer } from "./startCancel";

const KEY = "key-99";

/**
 * One send of `agentId` with a fixed key, as the screens do it: `begin()`, the files (held by `upload` when given,
 * and failing when it answers false), the start, `end()`. The starting card shows while the send is out and while
 * its start is unclear; what it ended with, and a run found late, are written out.
 */
function Starter({
  agentId,
  replay = true,
  answerWaitMs = 60_000,
  upload,
}: {
  agentId: string;
  replay?: boolean;
  answerWaitMs?: number;
  upload?: () => Promise<boolean>;
}) {
  const client = useApi();
  const starting = useStartCancel({ answerWaitMs });
  const [out, setOut] = useState(false);
  const [ended, setEnded] = useState<StartAnswer<Run> | null>(null);
  const [late, setLate] = useState<LateRun<Run> | null>(null);
  const [refusedLate, setRefusedLate] = useState(false);
  const [sends, setSends] = useState(0);
  const go = async () => {
    starting.begin();
    setOut(true);
    setEnded(null);
    try {
      if (upload && !(await upload())) return;
      const answer = await starting.start(
        () =>
          client.POST("/v1/runs", {
            headers: { "Idempotency-Key": KEY },
            body: topLevelRun({ definition: { kind: "agent", id: agentId, version: 1 }, input: { message: "Hi" }, test: false }),
          }),
        (run) => run.id,
        { replay, key: replay ? KEY : undefined, onLate: setLate, onRefused: () => setRefusedLate(true) },
      );
      setEnded(answer);
    } finally {
      starting.end();
      setOut(false);
      setSends((n) => n + 1);
    }
  };
  return (
    <>
      <button type="button" onClick={() => void go()}>
        Go
      </button>
      <output data-testid="sends">{sends}</output>
      {(out || starting.unclear) && <RunStarting slowAfterMs={60} cancel={starting.view} />}
      {ended && (
        <output data-testid="ended">
          {JSON.stringify({ id: ended.data?.id ?? null, cancelRequested: ended.cancelRequested, refused: ended.error !== undefined })}
        </output>
      )}
      {ended && <output data-testid="ended-extra">{JSON.stringify({ unclear: ended.unclear ?? false, skipped: ended.skipped ?? false, cancelFailed: ended.cancelFailed })}</output>}
      {refusedLate && <output data-testid="refused-late">refused</output>}
      {late && <output data-testid="late">{JSON.stringify({ id: late.data.id, cancelRequested: late.cancelRequested })}</output>}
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
  expect(within(card).getByTestId("run-start-unknown")).toHaveTextContent("No answer from the service after 1 min, so it is unclear whether the run started.");
  expect(card).toHaveTextContent("Check again sends the same request once more: if the run exists it is cancelled, and no second run starts.");
  expect(within(card).getByRole("link", { name: "Open Runs" })).toHaveAttribute("href", "/runs");
  await waitFor(() => expect(within(card).getByTestId("run-announce")).toHaveTextContent("No answer from the service. It is unclear whether the run started."));
  // The send is over (the box or the dialog is free again), with nothing started as far as it knows.
  expect(await ended()).toEqual({ id: null, cancelRequested: true, refused: false });
  expect(JSON.parse(screen.getByTestId("ended-extra").textContent ?? "{}")).toMatchObject({ unclear: true });

  await user.click(within(card).getByRole("button", { name: "Check again" }));
  // Found by Check again: handed to the screen, and cancelled.
  const late = JSON.parse((await screen.findByTestId("late")).textContent ?? "{}") as { id: string; cancelRequested: boolean };
  const starts = fake.requestsTo("/v1/runs", "POST");
  expect(starts).toHaveLength(2);
  expect(starts.map((r) => r.headers.get("Idempotency-Key"))).toEqual([KEY, KEY]);
  expect(late.cancelRequested).toBe(true);
  expect(fake.requestsTo(`/v1/runs/${late.id}/cancel`, "POST")).toHaveLength(1);
});

test("check_again_has_the_same_limit_and_goes_back_to_no_answer", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Hung bot" });
  fake.on("POST", "/v1/runs", () => new Promise<Response>(() => {}), 2);
  await renderSignedIn(fake, () => <Starter agentId={agent.id} answerWaitMs={120} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  const card = screen.getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }));
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  await user.click(within(card).getByRole("button", { name: "Check again" }));
  expect(card).toHaveAttribute("data-phase", "checking");
  expect(within(card).getByRole("button", { name: "Checking" })).toBeVisible();
  // Not busy for ever: the second request is given the same minute (here 120 ms).
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  expect(within(card).getByRole("button", { name: "Check again" })).toBeEnabled();
});

test("a_press_that_never_reached_a_start_ends_with_its_send_and_the_next_message_goes", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Upload bot" });
  // The first send's files fail after Cancel run was pressed; the second send has none to upload.
  let fail: () => void = () => {};
  let uploads = 0;
  const upload = () => (++uploads === 1 ? new Promise<boolean>((resolve) => (fail = () => resolve(false))) : Promise.resolve(true));
  await renderSignedIn(fake, () => <Starter agentId={agent.id} upload={upload} answerWaitMs={100} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  await user.click(await within(screen.getByTestId("run-starting")).findByRole("button", { name: "Cancel run" }));
  fail();
  await waitFor(() => expect(screen.getByTestId("sends")).toHaveTextContent("1"));
  // Past the wait the press would have turned into No answer: it went with its send instead.
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(screen.queryByTestId("run-starting")).toBeNull();
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);

  await user.click(screen.getByRole("button", { name: "Go" }));
  const result = await ended();
  expect(result).toEqual({ id: expect.any(String), cancelRequested: false, refused: false });
  expect(JSON.parse(screen.getByTestId("ended-extra").textContent ?? "{}")).toMatchObject({ skipped: false });
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
});

test("the_focus_on_the_cancelling_line_moves_to_the_no_answer_line_that_replaces_it", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Focus bot" });
  fake.on("POST", "/v1/runs", () => new Promise<Response>(() => {}));
  await renderSignedIn(fake, () => <Starter agentId={agent.id} answerWaitMs={150} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  const card = screen.getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }));
  await waitFor(() => expect(within(card).getByTestId("run-start-cancelling")).toHaveFocus());
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  await waitFor(() => expect(within(card).getByTestId("run-start-unknown")).toHaveFocus());
});

test("a_screen_left_before_the_id_still_sends_the_cancel_when_the_id_arrives", async () => {
  const fake = new FakeApi();
  fake.holdRuns = true;
  const agent = fake.publishAgent({ name: "Gone bot" });
  const release = holdStarts(fake);
  const { unmount } = await renderSignedIn(fake, () => <Starter agentId={agent.id} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  await user.click(await within(screen.getByTestId("run-starting")).findByRole("button", { name: "Cancel run" }));
  unmount();
  release();
  await waitFor(() => expect(fake.requests.filter((r) => r.method === "POST" && /^\/v1\/runs\/[^/]+\/cancel$/.test(r.path))).toHaveLength(1));
});

test("a_cancel_the_service_does_not_take_is_said_on_the_run_card", async () => {
  const fake = new FakeApi();
  fake.holdRuns = true;
  const agent = fake.publishAgent({ name: "Stubborn bot" });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async (req) => {
    await held;
    const answer = await fake.answerUnheld(req);
    const run = (await answer.clone().json()) as Run;
    fake.on("POST", `/v1/runs/${run.id}/cancel`, () => new Response("Bad gateway", { status: 502 }));
    return answer;
  });
  await renderSignedIn(fake, () => <Starter agentId={agent.id} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  await user.click(await within(screen.getByTestId("run-starting")).findByRole("button", { name: "Cancel run" }));
  release();
  const result = await ended();
  expect(result.cancelRequested).toBe(false);
  expect(JSON.parse(screen.getByTestId("ended-extra").textContent ?? "{}")).toMatchObject({ cancelFailed: true });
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
  expect(within(card).getByTestId("run-start-unknown")).toHaveTextContent("The start failed without an answer from the service, so it is unclear whether the run started.");
  // Unclear at once, and the send is over: the box is free again.
  expect(await ended()).toEqual({ id: null, cancelRequested: true, refused: false });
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
  // Released at once: the send is over, and nothing is sent again.
  expect(JSON.parse((await screen.findByTestId("ended-extra")).textContent ?? "{}")).toMatchObject({ unclear: true });
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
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
  const third = renderScreen(new FakeApi(), () => <CancelNote run={run("succeeded")} />);
  expect(screen.getByTestId("run-cancel-note")).toHaveTextContent("It finished before it could be cancelled.");
  third.unmount();
  // A run that failed or timed out says so by its own status and error: "finished" would mislead.
  for (const status of ["failed", "timed_out"] as const) {
    const ended = renderScreen(new FakeApi(), () => <CancelNote run={run(status)} />);
    expect(screen.queryByTestId("run-cancel-note")).toBeNull();
    ended.unmount();
  }
  renderScreen(new FakeApi(), () => <CancelNote run={run("running")} failed />);
  expect(screen.getByTestId("run-cancel-note")).toHaveTextContent("The cancel did not go through, so the run goes on. You can cancel it from its page.");
  expect(screen.getByTestId("run-cancel-note")).toHaveAttribute("data-tone", "warning");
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

/** Answers the next `POST /v1/runs` with a refusal (409) once `release()` is called. */
function refuseStart(fake: FakeApi) {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async () => {
    await held;
    return Response.json({ error: { code: "thread.busy", message: "Busy" } }, { status: 409 });
  });
  return () => release();
}

test("check_again_answered_with_a_refusal_drops_the_card_and_hands_the_refusal_to_the_screen", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Busy bot" });
  fake.on("POST", "/v1/runs", () => new Promise<Response>(() => {}));
  await renderSignedIn(fake, () => <Starter agentId={agent.id} answerWaitMs={150} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  const card = screen.getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }));
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  const refuse = refuseStart(fake);
  await user.click(within(card).getByRole("button", { name: "Check again" }));
  refuse();
  // Nothing started: the screen hears the refusal, and no "Starting" card with a Cancel run is left behind.
  expect(await screen.findByTestId("refused-late")).toBeVisible();
  await waitFor(() => expect(screen.queryByTestId("run-starting")).toBeNull());
  expect(fake.requests.filter((r) => /\/cancel$/.test(r.path))).toHaveLength(0);
});

test("a_first_request_refused_after_the_wait_hands_the_refusal_to_the_screen", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Late no bot" });
  const refuse = refuseStart(fake);
  await renderSignedIn(fake, () => <Starter agentId={agent.id} answerWaitMs={120} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  const card = screen.getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }));
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));
  refuse();
  expect(await screen.findByTestId("refused-late")).toBeVisible();
  await waitFor(() => expect(screen.queryByTestId("run-starting")).toBeNull());
});

test("sending_the_same_words_again_after_no_answer_takes_the_run_over_and_the_first_press_does_not_cancel_it", async () => {
  const fake = new FakeApi();
  fake.holdRuns = true;
  const agent = fake.publishAgent({ name: "Again bot" });
  // The first request is held past the wait; the second, with the same key, answers at once (one run, S30-3).
  const release = holdStarts(fake);
  await renderSignedIn(fake, () => <Starter agentId={agent.id} answerWaitMs={120} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  const card = screen.getByTestId("run-starting");
  await user.click(await within(card).findByRole("button", { name: "Cancel run" }));
  await waitFor(() => expect(card).toHaveAttribute("data-phase", "unknown"));

  await user.click(screen.getByRole("button", { name: "Go" }));
  const result = await ended();
  expect(result).toEqual({ id: expect.any(String), cancelRequested: false, refused: false });
  release();
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(2));
  await new Promise((resolve) => setTimeout(resolve, 100));
  // The first request's answer is the same run, now the person's again: no cancel, and nothing shown late.
  expect(fake.requestsTo(`/v1/runs/${result.id}/cancel`, "POST")).toHaveLength(0);
  expect(screen.queryByTestId("late")).toBeNull();
});

test("a_cancel_that_never_answers_counts_as_not_taken_after_the_same_wait", async () => {
  const fake = new FakeApi();
  fake.holdRuns = true;
  const agent = fake.publishAgent({ name: "Hanging cancel bot" });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async (req) => {
    await held;
    const answer = await fake.answerUnheld(req);
    const run = (await answer.clone().json()) as Run;
    fake.on("POST", `/v1/runs/${run.id}/cancel`, () => new Promise<Response>(() => {}));
    return answer;
  });
  await renderSignedIn(fake, () => <Starter agentId={agent.id} answerWaitMs={150} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Go" }));
  await user.click(await within(screen.getByTestId("run-starting")).findByRole("button", { name: "Cancel run" }));
  release();
  // Not Cancelling for ever with the box held: the start resolves, the cancel counted as not taken.
  const result = await ended();
  expect(result.cancelRequested).toBe(false);
  expect(JSON.parse(screen.getByTestId("ended-extra").textContent ?? "{}")).toMatchObject({ cancelFailed: true });
});
