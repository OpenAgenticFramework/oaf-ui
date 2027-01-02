// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The builder's chat and log after OpenAgenticFramework#600: the chat holds the conversation, the log
 * holds the steps, the platform's approval signal is not the person's message, and no tool id is
 * ever shown. One test per "Done when" item; `e2e/m15-builder.spec.ts` repeats them in a browser.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { RunEvent } from "../../api/runs";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import { ASSISTANT_TOOL_IDS } from "./assistantTools";
import { BuilderLog, groupLines, logLinesOf } from "./BuilderLog";
import { ANSWER_WAIT_MS, AssistantChat, stepLines } from "./AssistantChat";
import { approvalOf, forgetUnstored, type Turn } from "./assistant";

// A message one test left without an answer must not hold the next one's box (the ids repeat).
afterEach(async () => {
  forgetUnstored();
  vi.restoreAllMocks();
  await i18n.changeLanguage("en");
});

const SENTENCE = "Answer questions about our refund policy.";

async function call(fake: FakeApi, path: string, body: unknown) {
  const response = await fake.fetch(`${fake.baseUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return (await response.json()) as { id: string; run_id: string };
}

/** A build the person started with `SENTENCE`: the assistant creates the agent and asks to test it. */
async function built() {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await call(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await call(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: SENTENCE });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} pendingPollMs={20} />);
  const chat = (await screen.findAllByRole("region", { name: "Conversation with the assistant" }))[0];
  await within(chat).findByText(/^I built "/, {}, { timeout: 5_000 });
  return { fake, user, chat };
}

const entries = (chat: HTMLElement) => within(within(chat).getAllByRole("list")[0]).getAllByRole("listitem", { hidden: false });

test("a tool-using turn reads as the message, the reply, and one steps line under it: no step is a chat entry", async () => {
  const { fake, chat } = await built();
  const calls = fake.agentAssistant.calls.length;
  expect(calls).toBeGreaterThan(2);

  expect(within(chat).queryAllByTestId("assistant-tool-call")).toHaveLength(0);
  expect(within(chat).queryByText(/Took a step/)).toBeNull();
  const shown = entries(chat);
  expect(shown).toHaveLength(3);
  expect(shown[0]).toHaveTextContent(SENTENCE);
  expect(shown[1]).toHaveTextContent(/^Assistant\s*I built "/);
  // Under the reply (oaf-ui#382): the count, then the way to the log, where every step is.
  expect(shown[2]).toHaveAttribute("data-testid", "assistant-steps");
  expect(shown[2]).toHaveTextContent(`${calls} actions·Show in the log`);
  expect(within(shown[2]).getByRole("button", { name: `Show in the log the ${calls} actions behind this reply` })).toBeVisible();
});

test("an approval reads as a line saying what was approved, not a 'You' message holding JSON", async () => {
  const { fake, user, chat } = await built();
  const card = await screen.findByTestId("approval-card");
  await user.click(within(card).getByRole("button", { name: "Approve" }));
  // Answered on the card, in one step (decision 8, oaf-ui#128): no confirm dialog.
  expect(screen.queryByRole("dialog")).toBeNull();

  const line = await within(chat).findByTestId("assistant-approval", {}, { timeout: 5_000 });
  await waitFor(() => expect(line).toHaveTextContent(/^You approved: Test /));
  // The platform's input is stored as a user turn, exactly as the service stores it…
  const stored = fake.turnsOf(fake.assistantConversations[0].id).filter((t) => t.message.role === "user");
  expect(stored.some((t) => t.message.parts.some((p) => p.type === "text" && p.text.includes("approved_action_id")))).toBe(true);
  // …and is never shown as one.
  expect(within(chat).queryByText(/approved_action_id/)).toBeNull();
  expect(within(chat).getAllByText("You")).toHaveLength(1);
  // What the run did after the approval is its own steps line, under its own reply.
  expect(await within(chat).findByText(/^The test passed\./, {}, { timeout: 5_000 })).toBeVisible();
  expect(within(chat).getAllByTestId("assistant-steps")).toHaveLength(2);
});

test("while the run waits on the person its card is in the conversation, and the chat never says working", async () => {
  const { fake, user, chat } = await built();
  // Inline in the conversation (redesign C4b), with the way out the held box needs.
  const card = await within(chat).findByTestId("approval-card");
  expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent(/^Test /);
  expect(within(chat).getByText(/To ask it something else first, reject the request\./)).toBeVisible();

  // A message that has no answer yet, as when the run stopped at the request mid-turn.
  fake.assistantTurnMs = 60_000;
  await user.type(within(chat).getByLabelText("Message the assistant"), "And make it formal.");
  await user.click(within(chat).getByRole("button", { name: "Send" }));
  await waitFor(() => expect(within(chat).getByLabelText("Message the assistant")).toHaveValue(""));
  expect(within(chat).getByTestId("approval-card")).toBeVisible();
  expect(within(chat).queryByText("The assistant is working")).toBeNull();
  expect(within(chat).queryByText(/taking a while/)).toBeNull();

  // Nothing waits any more: the answer still owed is the assistant's again.
  for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  expect(await within(chat).findByText("The assistant is working", {}, { timeout: 5_000 })).toBeVisible();
  expect(within(chat).queryByTestId("approval-card")).toBeNull();
});

test("on a phone the chat says what waits and goes to the card, pinned above the box", async () => {
  const width = window.innerWidth;
  window.innerWidth = 390;
  try {
    const fake = new FakeApi();
    fake.makeAssistantReady();
    fake.enableAgentAssistant();
    const conversation = await call(fake, "/v1/assistant/conversations", { mode: "build_agent" });
    await call(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: SENTENCE });
    const user = userEvent.setup();
    await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} pendingPollMs={20} />);
    // The panel is a bottom sheet that starts as its peek, which says the assistant needs the person.
    expect(await screen.findByTestId("needs-you", {}, { timeout: 5_000 })).toHaveTextContent("Needs you");
    await user.click(screen.getByRole("button", { name: "Open Assistant" }));
    const chat = (await screen.findAllByRole("region", { name: "Conversation with the assistant" }))[0];
    const card = await within(chat).findByTestId("approval-card", {}, { timeout: 5_000 });
    // The request comes first on the phone's sheet (oaf-ui#326): the conversation steps away, out of the
    // accessibility tree and the tab order, and a line says why and offers the way back. The box, which
    // cannot send until the person answers, gives the request two of its rows.
    expect(within(chat).queryByRole("region", { name: "Messages" })).toBeNull();
    expect(within(chat).getByTestId("conversation-away")).toHaveTextContent("Conversation hidden until you answer");
    expect(within(chat).getByLabelText("Message the assistant")).toHaveAttribute("rows", "2");
    // Said aloud as well, from outside the conversation that stepped away (review of oaf-ui#349).
    expect(within(chat).getByTestId("conversation-status")).toHaveTextContent("A request is waiting for you to approve or reject.");
    await user.click(within(chat).getByRole("button", { name: "Show conversation" }));
    const messages = within(chat).getByRole("region", { name: "Messages" });
    // Focus follows the button that went away: to the conversation now shown.
    await waitFor(() => expect(messages).toHaveFocus());
    // Pinned: out of the conversation's scroll, just above the box. The request keeps its room while the
    // conversation is shown (the sheet scrolls), and the box, still unable to send, its two rows.
    expect(messages).not.toContainElement(card);
    expect(within(chat).getByLabelText("Message the assistant")).toHaveAttribute("rows", "2");
    expect(within(chat).getByTestId("conversation-status")).toHaveTextContent(/^$/);
    expect(within(chat).getByRole("button", { name: "Hide conversation" })).toHaveAttribute("aria-controls", messages.id);
    const waiting = within(chat).getByTestId("waiting-for-you");
    // The Needs you badge leads (the solid status pill), then the line.
    expect(waiting).toHaveTextContent(/^Needs you\s*Waiting for you:\s*Test /);
    // Scrolled to and focused, so a keyboard user is there too.
    const scrolled = vi.spyOn(card, "scrollIntoView").mockImplementation(() => undefined);
    await user.click(within(waiting).getByRole("button", { name: /^Test / }));
    expect(scrolled).toHaveBeenCalled();
    expect(card).toHaveFocus();
    // Hidden again, the way back is offered again.
    await user.click(within(chat).getByRole("button", { name: "Hide conversation" }));
    expect(within(chat).queryByRole("region", { name: "Messages" })).toBeNull();
    await waitFor(() => expect(within(chat).getByRole("button", { name: "Show conversation" })).toHaveFocus());
  } finally {
    window.innerWidth = width;
  }
});

test("beside the diagram (no sheet) a waiting request keeps the conversation, and the box gives it two rows", async () => {
  // oaf-ui#326 sends the conversation away on the phone's sheet only: a wider panel keeps it. The box cannot send
  // while the request waits, so it gives the request two of its four rows there too (oaf-ui#352, the user's
  // decision of 2026-12-30), and the request has its floor.
  const { chat } = await built();
  await within(chat).findByTestId("approval-card", {}, { timeout: 5_000 });
  expect(within(chat).getByRole("region", { name: "Messages" })).toBeVisible();
  expect(within(chat).queryByTestId("conversation-away")).toBeNull();
  expect(within(chat).queryByRole("button", { name: /conversation$/ })).toBeNull();
  expect(within(chat).getByLabelText("Message the assistant")).toHaveAttribute("rows", "2");
  expect(within(chat).getByTestId("approval-card").closest(".oaf-request-floor")).not.toBeNull();
  expect(within(chat).getByTestId("conversation-status")).toHaveTextContent(/^$/);
});

test("on a phone a request arriving while the person reads the conversation moves their focus to Show conversation", async () => {
  // Review of oaf-ui#349: the conversation steps away when a request arrives, and the focus it held went to
  // the page's body. It goes to the control that stands in for the conversation instead.
  const width = window.innerWidth;
  window.innerWidth = 390;
  try {
    const fake = new FakeApi();
    fake.makeAssistantReady();
    const { id } = await call(fake, "/v1/assistant/conversations", { mode: "build_agent" });
    const response = await fake.fetch(`${fake.baseUrl}/v1/assistant/conversations/${id}`, { headers: { authorization: `Bearer ${fake.mintToken()}` } });
    const conversation = await response.json();
    let arrive = () => undefined as void;
    function Arriving() {
      const [request, setRequest] = useState(false);
      arrive = () => setRequest(true);
      return (
        <AssistantChat
          conversation={conversation}
          onShowSteps={() => undefined}
          waitingForYou={request ? <p>Waiting for you</p> : undefined}
          pinned={request ? <button type="button">Approve</button> : undefined}
        />
      );
    }
    await renderSignedIn(fake, () => <Arriving />);
    const messages = await screen.findByRole("region", { name: "Messages" });
    messages.focus();
    act(() => arrive());
    expect(screen.queryByRole("region", { name: "Messages" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show conversation" })).toHaveFocus();
    expect(screen.getByTestId("conversation-status")).toHaveTextContent("A request is waiting for you to approve or reject.");
  } finally {
    window.innerWidth = width;
  }
});

test("the time a person takes to answer is not counted as the assistant taking a while", async () => {
  const { fake, user, chat } = await built();
  await within(chat).findByTestId("approval-card");
  fake.assistantTurnMs = 600_000;
  await user.type(within(chat).getByLabelText("Message the assistant"), "And make it formal.");
  await user.click(within(chat).getByRole("button", { name: "Send" }));
  await waitFor(() => expect(within(chat).getByLabelText("Message the assistant")).toHaveValue(""));
  // Longer than the chat waits before it says so.
  const later = Date.now() + ANSWER_WAIT_MS + 60_000;
  vi.spyOn(Date, "now").mockImplementation(() => later);
  await new Promise((r) => setTimeout(r, 1_500));
  expect(within(chat).queryByText(/taking a while/)).toBeNull();
  for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  expect(await within(chat).findByText("The assistant is working", {}, { timeout: 5_000 })).toBeVisible();
  expect(within(chat).queryByText(/taking a while/)).toBeNull();
});

test("the line is in Spanish for a person who reads Spanish", async () => {
  const { chat } = await built();
  await i18n.changeLanguage("es");
  await waitFor(() => expect(within(within(chat).getByTestId("approval-card")).getByRole("heading", { level: 2 })).toHaveTextContent(/^Probar /));
  expect(within(chat).getByText(/Para pedirle otra cosa antes, rechaza la solicitud\./)).toBeVisible();
});

test("no tool id appears anywhere in the builder", async () => {
  const { user } = await built();
  const card = await screen.findByTestId("approval-card");
  await user.click(within(card).getByRole("button", { name: "Approve" }));
  // Answered on the card, in one step (decision 8, oaf-ui#128): no confirm dialog.
  expect(screen.queryByRole("dialog")).toBeNull();
  await screen.findByText(/^The test passed\./, {}, { timeout: 5_000 });

  // Every detail of the Steps tab opened too: the calls behind each log line name their operation, not the tool.
  await user.click(screen.getByTestId("builder-last-step"));
  for (const toggle of within(await screen.findByTestId("builder-steps")).getAllByRole("button", { name: "Show details" })) await user.click(toggle);
  const text = document.body.textContent ?? "";
  const visible = text.replace(/\s+/g, " ");
  for (const id of ASSISTANT_TOOL_IDS) expect(visible, id).not.toContain(id);
});

/** One call as the box reports it (oaf-ui#57): the start's request, then the completion's answer. */
const calls = (...made: [tool: string, path: string][]): RunEvent[] =>
  made.flatMap(([tool, path], i) => [
    { id: `ev_s${i}`, seq: i * 2 + 1, type: "run.tool_call.started", payload: { tool_id: tool, schema_version: 1, input: { path }, untrusted: false } },
    { id: `ev_c${i}`, seq: i * 2 + 2, type: "run.tool_call.completed", payload: { tool_id: tool, schema_version: 1, output: { n: i }, untrusted: false, error: null } },
  ]) as unknown as RunEvent[];

test("consecutive identical steps are one log line, and every call is still accounted for", async () => {
  const paths = ["/v1/tools?1", "/v1/tools?2", "/v1/tools?3", "/v1/tools?4", "/v1/agents/agt_1", "/v1/tools?6"];
  const lines = logLinesOf(calls(...paths.map((path, i) => [i === 4 ? "agents.get" : "tools.find", path] as [string, string])));
  expect(groupLines(lines).map((g) => [g.tool, g.lines.length])).toEqual([
    ["tools.find", 4],
    ["agents.get", 1],
    ["tools.find", 1],
  ]);

  await renderSignedIn(new FakeApi(), () => <BuilderLog lines={lines} changes={[]} onUndone={() => undefined} />);
  const shown = await screen.findAllByTestId("builder-log-line");
  expect(shown.map((l) => l.querySelector("span")?.textContent)).toEqual(["Looked up the tools it can use ×4", "Read the agent again", "Looked up the tools it can use"]);
  expect(shown.flatMap((l) => (l.dataset.paths ?? "").split(" "))).toEqual(paths);
});

test("a tool with no label reads as a generic step, never its id", async () => {
  await renderSignedIn(new FakeApi(), () => <BuilderLog lines={logLinesOf(calls(["agents.brand_new_tool", "/v1/agents/agt_1"]))} changes={[]} onUndone={() => undefined} />);
  const line = await screen.findByTestId("builder-log-line");
  expect(line.querySelector("span")).toHaveTextContent(/^Took a step$/);
  expect(line).not.toHaveTextContent("agents.brand_new_tool");
});

const turn = (seq: number, role: "user" | "assistant", parts: Turn["message"]["parts"]): Turn => ({ seq, message: { role, parts } }) as Turn;
const toolCall = (id: string) => ({ type: "tool_call", id, name: "tools.find", arguments: {} }) as Turn["message"]["parts"][number];
const text = (t: string) => ({ type: "text", text: t }) as Turn["message"]["parts"][number];

test("each input's steps get one line, under its reply, or under its last step while no reply is in", () => {
  const shown = [
    turn(1, "user", [text("Build it")]),
    turn(2, "assistant", [toolCall("a")]),
    turn(3, "assistant", [toolCall("b"), toolCall("c")]),
    turn(4, "assistant", [text("Approve the test.")]),
    turn(5, "user", [text('{"approved_action_id": "pact_1"}')]),
    turn(6, "assistant", [toolCall("d")]),
  ];
  // Three steps under the first reply (before the approval, index 4), one after the approval with no reply yet (index 6).
  expect([...stepLines(shown)]).toEqual([
    [4, 3],
    [6, 1],
  ]);
  // Words said before any step are not the reply the steps led to: the line goes under the last words.
  const chatty = [turn(1, "user", [text("Check it")]), turn(2, "assistant", [text("I'll check that.")]), turn(3, "assistant", [toolCall("a")]), turn(4, "assistant", [text("All good.")])];
  expect([...stepLines(chatty)]).toEqual([[4, 1]]);
  // A reply followed by more steps keeps one line for the stretch, at its end, before the next message.
  const more = [turn(1, "user", [text("Build it")]), turn(2, "assistant", [toolCall("a")]), turn(3, "assistant", [text("Done.")]), turn(4, "assistant", [toolCall("b")]), turn(5, "user", [text("Thanks")])];
  expect([...stepLines(more)]).toEqual([[4, 2]]);
});

test("only the platform's exact approval shape is read as one, and only when it names a pending action", async () => {
  const user = (t: string) => turn(1, "user", [text(t)]);
  expect(approvalOf(user('{"approved_action_id": "pact_1"}'))).toBe("pact_1");
  expect(approvalOf(user('{"approved_action_id": "pact_1", "message": "The person approved: Publish."}'))).toBe("pact_1");
  for (const typed of ['{"approved_action_id": "pact_1", "note": "mine"}', '{"approved_action_id": 7}', '{"approved_action_id": "a"}{"approved_action_id": "b"}', "approved_action_id", '{"kind": "message", "text": "{\\"approved_action_id\\": \\"x\\"}"}'])
    expect(approvalOf(user(typed)), typed).toBeNull();
  expect(approvalOf(turn(1, "assistant", [text('{"approved_action_id": "pact_1"}')]))).toBeNull();

  // The shape with an id that names no pending action stays the person's message, as stored.
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const conversation = fake.plantConversation({ turns: [["user", '{"approved_action_id": "pact_nope"}']] });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} onShowSteps={() => undefined} />);
  expect(await screen.findByText('{"approved_action_id": "pact_nope"}')).toBeVisible();
  expect(screen.queryByTestId("assistant-approval")).toBeNull();
});

test("an approval whose subject cannot be read still reads as an approval, never as the JSON", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const conversation = fake.plantConversation({ turns: [["user", '{"approved_action_id": "pact_1"}']] });
  fake.failNext("GET", "/v1/pending-actions/pact_1", 503, "service.unavailable");
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} onShowSteps={() => undefined} />);
  // Once the read has failed, not while it is still out.
  await waitFor(() => expect(fake.requestsTo("/v1/pending-actions/pact_1", "GET").length).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 100));
  // Who answered is unknown, so it is never "You approved" (OpenAgenticFramework#611).
  expect(screen.getByTestId("assistant-approval")).toHaveTextContent("A request was approved.");
  expect(screen.getByTestId("assistant-approval")).not.toHaveTextContent(/You approved/);
  expect(screen.queryByText(/approved_action_id/)).toBeNull();
});
