// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A finished run stays finished on the diagram** (oaf-ui#150).
 *
 * The input form's runs and Chat's write the one run trace the diagram reads. Each run card told it its
 * run again whenever its listener changed, and the listeners were made anew on every render of the
 * panel: with a form run and a Chat run both over, any re-render (a target picked, a key typed) wrote
 * the two runs in turn, and each looked new, so the diagram drew a finished run as working again.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { TurnRunCard } from "./ChatPanel";
import { fillIn } from "./agentPageTest";
import { MIN_LIVE_MS } from "./runTrace";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };
const SLOW = { timeout: 8_000 };
// A form with a topic, and a message as Chat sends it, so a message in Chat is a valid input as well.
const FEED = { type: "object", properties: { topic: { type: "string", title: "Topic" }, message: { type: "string", title: "Message" } } };
const lines = (state: string) => document.querySelectorAll(`.oaf-ad__line[data-run="${state}"]`);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Over a while after a change, the diagram never marks a live edge: the finished run is not working again. */
async function staysFinished(ms = 400) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    expect(lines("live")).toHaveLength(0);
    await pause(20);
  }
  expect(lines("run").length).toBeGreaterThanOrEqual(1);
}

test("a form run and a chat run both over stay over on the diagram through re-renders and a target toggle", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: FEED, memory: false });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);

  // The input form's run, to its end.
  const run = await screen.findByRole("button", { name: /^Run (?!with)/ }, SLOW);
  await waitFor(() => expect(run).toBeEnabled(), SLOW);
  await user.click(run);
  const dialog = await screen.findByRole("dialog", { name: "Run Feed reader" });
  await user.type(within(dialog).getByLabelText("Topic"), "Licensing");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  const formTurn = await screen.findByTestId("form-run-turn", {}, SLOW);
  await waitFor(() => expect(within(formTurn).getByTestId("live-run")).toHaveAttribute("data-look", "done"), SLOW);

  // Then a message in Chat to the published version, to its end: the newer run is the diagram's.
  const published = screen.getByTestId("chat-published");
  const box = within(published).getByLabelText("Your message");
  await waitFor(() => expect(box).toBeEnabled(), SLOW);
  await fillIn(user, box, "And the next one?");
  await user.click(within(published).getByRole("button", { name: "Send" }));
  const chatTurn = await screen.findByTestId("chat-turn", {}, SLOW);
  await waitFor(() => expect(within(chatTurn).getByTestId("live-run")).toHaveAttribute("data-look", "done"), SLOW);
  // Past its moment live on the diagram: the path it took, nothing working.
  await pause(MIN_LIVE_MS + 200);
  await waitFor(() => expect(lines("run").length).toBeGreaterThanOrEqual(1), SLOW);
  expect(lines("live")).toHaveLength(0);

  // Re-renders: typing in the composer, then the target toggled to the draft and back.
  await user.type(box, "abc");
  await staysFinished();
  const targets = screen.getByTestId("chat-target");
  await user.click(within(targets).getByRole("radio", { name: /Draft/ }));
  await staysFinished();
  await user.click(within(targets).getByRole("radio", { name: /Published v1/ }));
  await staysFinished();
});

/**
 * Holds every read of the runs first read while `holding` is on, until `release`: the input form's run is slow to
 * answer while a Chat run started after it is read freely.
 */
function holdFirstRuns(fake: FakeApi) {
  const real = fake.fetch;
  const held = new Set<string>();
  let holding = true;
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  Object.defineProperty(fake, "fetch", {
    value: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const id = /^\/v1\/runs\/([^/]+)/.exec(url.pathname)?.[1];
      if (id !== undefined && holding) held.add(id);
      if (id !== undefined && held.has(id)) await gate;
      return real(input, init);
    },
  });
  return {
    held: () => held.size,
    stopHolding: () => (holding = false),
    release: () => open(),
  };
}

test("a form run whose first read arrives after a newer Chat run ended never takes the diagram back", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: FEED, memory: false });
  const hold = holdFirstRuns(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);

  // The input form's run starts first, and its reads are held.
  const run = await screen.findByRole("button", { name: /^Run (?!with)/ }, SLOW);
  await waitFor(() => expect(run).toBeEnabled(), SLOW);
  await user.click(run);
  const dialog = await screen.findByRole("dialog", { name: "Run Feed reader" });
  await user.type(within(dialog).getByLabelText("Topic"), "Licensing");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  await screen.findByTestId("form-run-turn", {}, SLOW);
  await waitFor(() => expect(hold.held()).toBeGreaterThan(0), SLOW);
  hold.stopHolding();

  // A message in Chat after it: read freely, to its end and past its moment live.
  const published = screen.getByTestId("chat-published");
  const box = within(published).getByLabelText("Your message");
  await waitFor(() => expect(box).toBeEnabled(), SLOW);
  await fillIn(user, box, "And the next one?");
  await user.click(within(published).getByRole("button", { name: "Send" }));
  const chatCard = within(await screen.findByTestId("chat-turn", {}, SLOW)).getByTestId("live-run");
  await waitFor(() => expect(chatCard).toHaveAttribute("data-look", "done"), SLOW);
  const chatRun = chatCard.getAttribute("data-run-id");
  await pause(MIN_LIVE_MS + 200);
  const picker = screen.getByRole("combobox", { name: /^Run on the diagram/ });
  await waitFor(() => expect(picker).toHaveAttribute("data-run", chatRun!), SLOW);
  expect(lines("live")).toHaveLength(0);

  // Now the older form run's reads arrive: the diagram stays on the Chat run, finished.
  hold.release();
  const formCard = within(screen.getByTestId("form-run-turn")).getByTestId("live-run");
  await waitFor(() => expect(formCard).toHaveAttribute("data-look", "done"), SLOW);
  await staysFinished();
  expect(picker).toHaveAttribute("data-run", chatRun!);
});

test("a turn's run card hears its run once per read, however often the panel renders", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const runId = fake.plantTraceRun({ agentId: fake.publishAgent({ name: "Feed reader" }).id, steps: [] });
  const progress = vi.fn();
  function Panel() {
    const [renders, setRenders] = useState(0);
    return (
      <>
        <button onClick={() => setRenders((n) => n + 1)}>Render again {renders}</button>
        <TurnRunCard turn="turn_a" progress={progress} runId={runId} pollMs={5} />
      </>
    );
  }
  await renderSignedIn(fake, () => <Panel />);
  await waitFor(() => expect(screen.getByTestId("live-run")).toHaveAttribute("data-look", "done"), SLOW);
  await pause(100);
  const heard = progress.mock.calls.length;
  expect(heard).toBeGreaterThanOrEqual(1);
  expect(progress).toHaveBeenLastCalledWith("turn_a", expect.objectContaining({ id: runId, status: "succeeded" }), expect.any(Array), expect.any(Number));
  for (let i = 0; i < 3; i++) await user.click(screen.getByRole("button", { name: /^Render again/ }));
  await pause(50);
  expect(progress).toHaveBeenCalledTimes(heard);
});
