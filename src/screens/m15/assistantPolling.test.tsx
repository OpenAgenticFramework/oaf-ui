// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **How often the agent builder asks the API while a request waits for the person.** An assistant
 * test on a real install counted about one read a second for minutes while the run sat on an
 * approval card: the run and its events every second, the conversation every two, its turns every
 * one. A run parked on an approval goes no further until the person answers, and the run's event
 * stream says when something does.
 *
 * The clock is the test's, so a minute is a minute at the intervals the screen really uses.
 */
import { act, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import { forgetUnstored, rememberUnstored } from "./assistant";

afterEach(() => {
  vi.useRealTimers();
  forgetUnstored();
});

const MINUTE = 60_000;

/** A build whose first message is sent and whose run asks to call `agents.create`, as the install's did. */
async function parkedBuild(fake: FakeApi) {
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const opened = await fake.fetch(
    new Request(`${fake.baseUrl}/v1/assistant/conversations`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${fake.mintToken()}` },
      body: JSON.stringify({ mode: "build_agent" }),
    }),
  );
  const conversation = (await opened.json()) as { id: string; run_id: string };
  // The engine stores the person's message only when the turn ends: parked on the card, it is not stored.
  rememberUnstored(conversation.id, 'Build an agent called "Assistant check".', 0);
  const id = fake.plantPendingAction({
    run_id: conversation.run_id,
    created_by_run: conversation.run_id,
    subject: "Approve agents.create",
    description: "The run wants to call agents.create, which writes or acts. Approve to let the call happen; reject to refuse it.",
    tool_id: "agents.create",
  });
  fake.runEmits(conversation.run_id, "run.pending_action.created", { kind: "tool_approval", pending_action_id: id });
  return conversation;
}

/** The reads made in one minute of waiting, by what they read. */
async function oneMinute(fake: FakeApi, conversation: { id: string; run_id: string }) {
  const from = fake.requests.length;
  await act(() => vi.advanceTimersByTimeAsync(MINUTE));
  const made = fake.requests.slice(from).filter((r) => r.method === "GET");
  const count = (path: string) => made.filter((r) => r.path === path).length;
  const counts = {
    run: count(`/v1/runs/${conversation.run_id}`),
    events: count(`/v1/runs/${conversation.run_id}/events`),
    pending: count("/v1/pending-actions"),
    conversation: count(`/v1/assistant/conversations/${conversation.id}`),
    turns: count(`/v1/assistant/conversations/${conversation.id}/turns`),
  };
  return { ...counts, total: made.length };
}

test("while a card waits for the person, the builder follows the run's stream and reads the API a few times a minute", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  const conversation = await parkedBuild(fake);
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} />);
  await screen.findByTestId("approval-card", {}, { timeout: 5_000 });
  // Settled: the first reads are done and the card is on screen.
  await act(() => vi.advanceTimersByTimeAsync(5_000));

  const perMinute = await oneMinute(fake, conversation);
  console.info("builder reads per minute while waiting (stream):", JSON.stringify(perMinute));
  // The events come over the stream: the list is not read again while the stream works.
  expect(perMinute.events).toBe(0);
  // The run itself is re-read as a net, every few seconds, not every second.
  expect(perMinute.run).toBeLessThanOrEqual(12);
  // The open requests, the same: a new one arrives as a stream event.
  expect(perMinute.pending).toBeLessThanOrEqual(4);
  // The chat reads the conversation and its turns every few seconds, not every second or two: a
  // reply can still land while a request waits, when the request was asked by a step that returns.
  expect(perMinute.conversation).toBeLessThanOrEqual(12);
  expect(perMinute.turns).toBeLessThanOrEqual(12);
  expect(perMinute.total).toBeLessThanOrEqual(45);
  expect(screen.getByTestId("approval-card")).toBeVisible();
});

test("with no stream to follow, the builder falls back to the poll and still shows the card", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const fake = new FakeApi(); // `liveRunStreams` off: the stream is refused, as an install that does not route it
  const conversation = await parkedBuild(fake);
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} />);
  await screen.findByTestId("approval-card", {}, { timeout: 5_000 });
  await act(() => vi.advanceTimersByTimeAsync(5_000));

  const perMinute = await oneMinute(fake, conversation);
  console.info("builder reads per minute while waiting (poll fallback):", JSON.stringify(perMinute));
  expect(fake.requestsTo(`/v1/runs/${conversation.run_id}/events/stream`).length).toBeGreaterThanOrEqual(1);
  // The poll is the fallback, as before: the run's events are still read.
  expect(perMinute.events).toBeGreaterThan(0);
  // The chat's own reads slow down while the person is the one owing an answer.
  expect(perMinute.conversation).toBeLessThanOrEqual(12);
  expect(perMinute.turns).toBeLessThanOrEqual(12);
  expect(screen.getByTestId("approval-card")).toBeVisible();
});
