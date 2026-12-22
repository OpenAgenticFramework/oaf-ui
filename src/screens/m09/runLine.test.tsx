// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run line's order of news (`useRunLine`): a read that comes into trouble is said once, and a run that
 * moves on while the trouble lasts (Live updates paused: the poll still reads it) has its news said.
 */
import { act, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { useRunLine } from "./runLine";

type Read = { state: string | null; trouble: string | null };

async function renderLine(first: Read) {
  let set!: (next: Read) => void;
  function Probe() {
    const [read, setRead] = useState<Read>(first);
    set = setRead;
    const news = useRunLine({ run: undefined, events: [], waitOn: undefined, state: read.state, trouble: read.trouble });
    return <p data-testid="line">{news && <span key={news.key}>{news.words}</span>}</p>;
  }
  await renderSignedIn(new FakeApi(), () => <Probe />);
  return { line: screen.getByTestId("line"), set: (next: Read) => act(() => set(next)) };
}

const PAUSED = "Live updates paused. Checking for news every 1 s.";

test("a_state_reached_while_live_updates_are_paused_is_said", async () => {
  const { line, set } = await renderLine({ state: "Status: Working", trouble: null });
  expect(line).toHaveTextContent("Status: Working");
  set({ state: "Status: Working", trouble: PAUSED });
  expect(line).toHaveTextContent(PAUSED);
  // The poll reads on: the run comes to need a person, and that is said though the pause lasts.
  set({ state: "Needs you: this run is waiting for your answer.", trouble: PAUSED });
  expect(line).toHaveTextContent("Needs you: this run is waiting for your answer.");
  // The pause lasting, re-render after re-render, is no news: the line keeps what it said.
  set({ state: "Needs you: this run is waiting for your answer.", trouble: PAUSED });
  expect(line).toHaveTextContent("Needs you: this run is waiting for your answer.");
});

test("trouble_is_said_when_it_comes_and_the_state_when_it_clears", async () => {
  const { line, set } = await renderLine({ state: "Status: Working", trouble: null });
  set({ state: "Status: Working", trouble: "Reconnecting" });
  expect(line).toHaveTextContent("Reconnecting");
  // Reconnecting gives way to Live updates paused: a change, said.
  set({ state: "Status: Working", trouble: PAUSED });
  expect(line).toHaveTextContent(PAUSED);
  // The reads are fine again: the state, not the trouble left behind.
  set({ state: "Status: Working", trouble: null });
  expect(line).toHaveTextContent("Status: Working");
});
