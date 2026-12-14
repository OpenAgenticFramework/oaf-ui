// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent's Chat tab after OpenAgenticFramework#608: a run's tool calls are one steps line, not
 * empty "Agent" bubbles, and a JSON answer reads as structured. Driven through the real profile, as
 * the other chat tests in this folder are.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi, type FakeThreadMessage } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { chatEntries, structuredReply } from "./Chat";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };
const PAGES = ["https://github.com/orgs/semclone/repositories", "https://api.github.com/orgs/semclone/repos?page=1", "https://api.github.com/orgs/semclone/repos?page=2", "https://api.github.com/orgs/semclone"];
const ANSWER = { org: "semclone", total_stars: 24, repos: [{ name: "alpha", stars: 20, status: "active" }, { name: "beta", stars: 4, status: "archived" }] };

/** The tester's star checker: four web pages read, then a JSON answer. */
function starChecker() {
  const fake = new FakeApi();
  fake.addProvider({ kind: "anthropic", name: "Anthropic", status: "ok" });
  const agent = fake.publishAgent({ name: "GitHub Organization Star Checker", memory: true });
  fake.threadToolCalls = () => PAGES.map((url, i) => ({ name: "web.fetch", arguments: { url }, result: '{"status": 200}', isError: i === 3 }));
  fake.threadAnswer = () => JSON.stringify(ANSWER);
  return { fake, agent };
}

async function ask(question: string) {
  const box = (await screen.findByLabelText("Your message")) as HTMLTextAreaElement;
  await waitFor(() => expect(box.disabled).toBe(false));
  await userEvent.type(box, question);
  const send = screen.getByRole("button", { name: "Send" });
  await waitFor(() => expect(send.hasAttribute("disabled")).toBe(false));
  await userEvent.click(send);
}

const history = () => screen.getByRole("list", { name: "Conversation history" });
const entries = () => Array.from(history().children) as HTMLElement[];

test("the tester's scenario reads as the question, one 'Read 4 web pages' line, and the answer", async () => {
  const { fake, agent } = starChecker();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("test the org SemClone");
  await waitFor(() => expect(within(history()).queryByTestId("structured-value")).not.toBeNull(), { timeout: 5_000 });

  // The thread holds 4 calls and 4 results besides the two turns, and none of them is a bubble.
  expect((fake.threadMessages.values().next().value ?? []).length).toBe(10);
  const shown = entries();
  expect(shown).toHaveLength(3);
  expect(shown[0]).toHaveTextContent("test the org SemClone");
  expect(shown[1]).toHaveAttribute("data-testid", "chat-steps");
  expect(shown[1]).toHaveTextContent("Read 4 web pages");
  expect(within(shown[2]).getByTestId("structured-value")).toBeVisible();
  expect(history().querySelectorAll('li[data-role="assistant"]')).toHaveLength(1);

  // The details: each step's tool, the page it read, and whether it worked.
  await userEvent.click(within(shown[1]).getByRole("button", { name: "Show" }));
  const steps = within(shown[1]).getAllByRole("listitem");
  expect(steps).toHaveLength(4);
  expect(steps[0]).toHaveTextContent(`web.fetch${PAGES[0]}worked`);
  expect(steps[3]).toHaveTextContent("failed");
});

test("a JSON answer with a list of {name, stars, status} is a table, with the JSON one click away", async () => {
  const { fake, agent } = starChecker();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("test the org SemClone");
  const value = await within(history()).findByTestId("structured-value", {}, { timeout: 5_000 });
  const table = within(value).getByRole("table", { name: "repos" });
  expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["name", "stars", "status"]);
  expect(within(table).getAllByRole("row")).toHaveLength(3);
  expect(within(value).getByText("Show the JSON")).toBeVisible();
  // Not dumped as text as well.
  expect(within(history()).queryByText(JSON.stringify(ANSWER))).toBeNull();
});

const message = (seq: number, role: FakeThreadMessage["role"], text: string, parts: FakeThreadMessage["parts"] = text ? [{ type: "text", text }] : []): FakeThreadMessage =>
  ({ seq, role, text, parts, run_id: "run_1", created_at: "2026-11-28T00:00:00Z" }) as FakeThreadMessage;

test("a message with no text and no steps never becomes a bubble", () => {
  const rows = [
    message(1, "user", "hi"),
    message(2, "assistant", ""), // nothing at all
    message(3, "assistant", "   "), // only whitespace
    message(4, "assistant", "", [{ type: "tool_call", id: "c1", name: "web.fetch", arguments: { url: "https://x" } }]),
    message(5, "tool", "", [{ type: "tool_result", tool_call_id: "c1", content: "{}", is_error: false }]),
    message(6, "assistant", "Done."),
    message(7, "user", ""), // an empty question is not drawn either
  ];
  const entries = chatEntries(rows);
  expect(entries.map((e) => (e.kind === "steps" ? `steps:${e.steps.length}` : `${e.role}:${e.text}`))).toEqual(["user:hi", "steps:1", "assistant:Done."]);
  for (const e of entries) if (e.kind === "message") expect(e.text.trim()).not.toBe("");

  // And rendered: every bubble drawn has words in it.
  const { container } = render(<ol>{entries.map((e) => (e.kind === "message" ? <li key={e.key} data-role={e.role}>{e.text}</li> : null))}</ol>);
  for (const li of Array.from(container.querySelectorAll("li[data-role]"))) expect(li.textContent?.trim()).not.toBe("");
});

test("one question's steps are one line, however the agent interleaves words and calls", () => {
  const call = (id: string): FakeThreadMessage["parts"][number] => ({ type: "tool_call", id, name: "web.fetch", arguments: { url: `https://x/${id}` } });
  const rows = [
    message(1, "user", "check it"),
    message(2, "assistant", "Let me look."), // words before any step stay above the line
    message(3, "assistant", "", [call("a")]),
    message(4, "assistant", "Found one page, reading another."), // the first words after a step
    message(5, "assistant", "", [call("b")]),
    message(6, "assistant", "All done."),
    message(7, "user", "again"),
    message(8, "assistant", "", [call("c")]), // no words after it at all
  ];
  const shape = chatEntries(rows).map((e) => (e.kind === "steps" ? `steps:${e.steps.length}` : `${e.role}:${e.text}`));
  expect(shape).toEqual(["user:check it", "assistant:Let me look.", "steps:2", "assistant:Found one page, reading another.", "assistant:All done.", "user:again", "steps:1"]);

  // Words and a call in one message: the words came first, so they stay above the line.
  const mixed = [message(1, "user", "go"), message(2, "assistant", "Looking.", [{ type: "text", text: "Looking." }, call("a")]), message(3, "assistant", "", [call("b")]), message(4, "assistant", "Done.")];
  expect(chatEntries(mixed).map((e) => (e.kind === "steps" ? `steps:${e.steps.length}` : `${e.role}:${e.text}`))).toEqual(["user:go", "assistant:Looking.", "steps:2", "assistant:Done."]);
});

test("only a JSON object or list is read as structured", () => {
  expect(structuredReply('{"a": 1}')).toEqual({ a: 1 });
  expect(structuredReply(" [1, 2] ")).toEqual([1, 2]);
  for (const prose of ["42", '"text"', "null", "Here is { not json }", "{broken", ""]) expect(structuredReply(prose), prose).toBeUndefined();
});
