// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A run's steps in its Chat turn (feedback states): steps that arrive while the person watches enter (the
 * run card's one status line says them), the first ones are simply there; a request waiting for an answer is the solid Needs
 * you badge; a tool still running is marked in the activity tone.
 */
import { act, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import type { Run, RunEvent } from "../../api/runs";
import { renderSignedIn } from "../harness";
import { DraftRunSteps } from "./DraftRunSteps";

const run = { id: "run_1", status: "running" } as unknown as Run;

function event(id: string, type: string, payload: Record<string, unknown>): RunEvent {
  return { id, type, payload, run_id: "run_1", seq: Number(id.replace(/\D/g, "")), created_at: "2026-12-21T00:00:00Z" } as unknown as RunEvent;
}

const toolStarted = event("ev_1", "run.tool_call.started", { tool_id: "web.search", input: { q: "x" } });
const approval = event("ev_2", "run.pending_action.created", { pending_action_id: "pa_1" });

/** Draws the steps of `start`, and hands out a way to give it the next events, as a poll would. */
function Steps({ start, onReady }: { start: RunEvent[]; onReady(set: (events: RunEvent[]) => void): void }) {
  const [events, setEvents] = useState(start);
  useEffect(() => {
    onReady(setEvents);
  }, [onReady]);
  return <DraftRunSteps run={run} events={events} pollMs={1000} />;
}

test("the first steps are there at once; one that arrives later enters, said by the card's line not the list", async () => {
  let next: (events: RunEvent[]) => void = () => undefined;
  await renderSignedIn(new FakeApi(), () => <Steps start={[toolStarted]} onReady={(set) => (next = set)} />);
  const [first] = await screen.findAllByTestId("draft-step");
  expect(first).not.toHaveClass("fb-enter");

  act(() => next([toolStarted, approval]));
  const rows = screen.getAllByTestId("draft-step");
  expect(rows).toHaveLength(2);
  expect(rows[0]).not.toHaveClass("fb-enter");
  expect(rows[1]).toHaveClass("fb-enter");
  expect(rows[1]).toHaveAttribute("data-new");
  // The list is words to read: the run card it sits in has the one status line.
  expect(document.querySelectorAll('[role="status"], [aria-live]')).toHaveLength(0);
});

test("a running tool is its turning badge, with no stripe; a waiting request is the solid Needs you badge", async () => {
  await renderSignedIn(new FakeApi(), () => <DraftRunSteps run={run} events={[toolStarted, approval]} pollMs={1000} />);
  const [tool, request] = await screen.findAllByTestId("draft-step");
  // No coloured bar at its start edge (TOKENS.md "No coloured borders"): the badge's icon and word say it runs.
  expect(tool.className).not.toMatch(/border-s/);
  expect(tool.querySelector("[data-state='running']")).not.toBeNull();
  const badge = request.querySelector("[data-state='waiting_for_person']")!;
  expect(badge).toHaveTextContent("Needs you");
  expect(badge).toHaveClass("bg-needs-you", "text-fg-on-needs-you", "fb-ring-attention");
  expect(screen.getByRole("link", { name: "Review it" })).toBeVisible();
});
