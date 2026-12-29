// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One Chat for the published version and the draft** (slice C3b; proposal v1 section 4.1, decision 15),
 * over `FakeApi`: the "Published vN | Draft" selector and who gets it, the remembered choice, the
 * suggestion coming from Edit (never a switch), and a message to the draft as one test run of what was
 * saved, after the pending autosave.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, fillIn, openSection } from "./agentPageTest";

const panel = () => screen.getByRole("region", { name: "Agent panel" });

beforeEach(() => window.localStorage.clear());
afterEach(() => window.history.pushState(null, "", "/"));

const FAST = { pollMs: 5, lockRenewMs: 40, lockPollMs: 25, ...AUTOSAVE };
const target = () => screen.getByRole("radiogroup", { name: "Send messages to" });
const composer = (name: RegExp) => screen.getByRole("form", { name });

test("an editor of a published agent picks Published v1 or Draft; the composer says where it goes", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  const published = within(target()).getByRole("radio", { name: "Published v1" });
  expect(published).toBeChecked();
  expect(within(target()).getByRole("radio", { name: "Draft" })).not.toBeChecked();
  expect(within(composer(/^Message Triage bot$/)).getByTestId("composer-target")).toHaveTextContent("To: Published v1");
  // One message is one run. Run in the head (named for the agent) opens Chat on the published version with its box
  // focused and a hint that a message runs it; there is no Test button.
  expect(screen.queryByRole("button", { name: "Test" })).toBeNull();
  const run = within(within(panel()).getByRole("banner")).getByRole("button", { name: "Run Triage bot" });
  await waitFor(() => expect(run).toHaveTextContent(/^Run$/));
  expect(screen.getByTestId("run-line")).toHaveTextContent("Runs Published v1");

  const user = userEvent.setup();
  await user.click(within(target()).getByRole("radio", { name: "Draft" }));
  const draftBox = composer(/draft$/);
  expect(draftBox).toHaveAttribute("data-target", "draft");
  expect(within(draftBox).getByTestId("composer-target")).toHaveTextContent("To: Draft");
  expect(screen.getByTestId("draft-memory")).toHaveTextContent("Doesn't remember earlier messages");
  // Remembered for this agent.
  expect(window.localStorage.getItem(`oaf.chatTarget.${agent.id}`)).toBe("draft");
});

test("a message to the draft is one test run, shown live in the conversation, and says nothing is published", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  window.localStorage.setItem(`oaf.chatTarget.${agent.id}`, "draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(within(target()).getByRole("radio", { name: "Draft" })).toBeChecked();
  expect(screen.getByTestId("chat-draft")).toHaveTextContent("nothing is published");

  const user = userEvent.setup();
  const box = within(composer(/draft$/)).getByLabelText("Your message");
  await fillIn(user, box, "Sort this one.");
  await user.click(within(composer(/draft$/)).getByRole("button", { name: "Send" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")).toHaveLength(1));
  // Memory off: no thread is named. Nothing went to `startRun`.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")[0].body).toEqual({ input: { message: "Sort this one." } });
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
  const turn = await screen.findByTestId("draft-turn");
  expect(turn).toHaveTextContent("Sort this one.");
  const card = await within(turn).findByTestId("live-run");
  await waitFor(() => expect(card).toHaveAttribute("data-look", "done"));
  expect(box).toHaveValue("");
});

test("a draft that remembers the conversation sends its own draft thread, never listed with the published ones", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Memory bot", memory: true });
  fake.plantThread(agent.id, "draft.abc", [["earlier draft question", "earlier draft answer"]]);
  window.localStorage.setItem(`oaf.chatTarget.${agent.id}`, "draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Memory bot" });
  expect(screen.getByTestId("draft-memory")).toHaveTextContent("Remembers earlier messages");
  const user = userEvent.setup();
  await fillIn(user, within(composer(/draft$/)).getByLabelText("Your message"), "Hello draft.");
  await user.click(within(composer(/draft$/)).getByRole("button", { name: "Send" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")).toHaveLength(1));
  const body = fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")[0].body as { thread_key?: string };
  expect(body.thread_key).toMatch(/^draft\.[0-9a-f-]{36}$/);

  // The published conversation's picker leaves the draft's thread out.
  await user.click(within(target()).getByRole("radio", { name: "Published v1" }));
  await user.click(within(screen.getByTestId("chat-published")).getByRole("combobox"));
  expect(screen.queryByRole("option", { name: /Started/ })).toBeNull();
});

test("coming from Edit with changes suggests the draft and never switches by itself", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(screen.queryByTestId("suggest-draft")).toBeNull();
  const user = userEvent.setup();
  await openSection(user, "Configuration");
  await fillIn(user, screen.getByLabelText("Instructions"), "Sort by urgency.");
  await user.click(screen.getByRole("tab", { name: "Chat" }));
  const suggestion = await screen.findByTestId("suggest-draft");
  expect(suggestion).toHaveTextContent("Your changes aren't published. To try them, send to Draft.");
  expect(within(target()).getByRole("radio", { name: "Published v1" })).toBeChecked();
  await user.click(within(suggestion).getByRole("button", { name: "Send to Draft" }));
  expect(within(target()).getByRole("radio", { name: "Draft" })).toBeChecked();
  expect(screen.queryByTestId("suggest-draft")).toBeNull();
});

test("a never-published agent has only the draft, with no selector", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  const user = userEvent.setup();
  await user.click(screen.getByRole("tab", { name: "Chat" }));
  expect(screen.queryByRole("radiogroup", { name: "Send messages to" })).toBeNull();
  expect(screen.getByTestId("chat-draft")).toHaveTextContent("Not published yet: each message is a run of the draft.");
  expect(within(composer(/draft$/)).getByTestId("composer-target")).toHaveTextContent("To: Draft");
});

test("whoever only uses the agent has the published version only: no selector, no draft", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  const published = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={published.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  // Its version read: the published conversation is drawn (a version that doesn't remember).
  await screen.findByTestId("chat-memory");
  expect(screen.queryByRole("radiogroup", { name: "Send messages to" })).toBeNull();
  expect(screen.queryByTestId("chat-draft")).toBeNull();
  expect(screen.queryByTestId("composer-target")).toBeNull();
  expect(composer(/^Message Triage bot$/)).toHaveAttribute("data-target", "published");
});

test("a message to the draft first writes the change still waiting for its pause", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} autosaveMs={60_000} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  const user = userEvent.setup();
  await fillIn(user, screen.getByLabelText("Instructions"), "Try me.");
  await waitFor(() => expect(fake.lockCalls.acquire).toBe(1));
  // Leaving Edit writes it, and the send waits for that write: the run is of what the person saw.
  await user.click(screen.getByRole("tab", { name: "Chat" }));
  await fillIn(user, within(composer(/draft$/)).getByLabelText("Your message"), "Does it work?");
  await user.click(within(composer(/draft$/)).getByRole("button", { name: "Send" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${draft.id}/test-runs`, "POST")).toHaveLength(1));
  const order = fake.requests.filter((r) => (r.method === "PATCH" && r.path === `/v1/agents/${draft.id}`) || r.path.endsWith("/test-runs")).map((r) => r.method);
  expect(order).toEqual(["PATCH", "POST"]);
  expect(fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH")[0].body).toEqual({ prompt: "Try me." });
});

test("a published version that doesn't remember is still a conversation: each message one run with no thread", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Digest bot", memory: false });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Digest bot" });
  expect(await screen.findByTestId("chat-memory")).toHaveTextContent("Doesn't remember earlier messages");
  const user = userEvent.setup();
  await fillIn(user, within(composer(/^Message Digest bot$/)).getByLabelText("Your message"), "Today's news.");
  await user.click(within(composer(/^Message Digest bot$/)).getByRole("button", { name: "Send" }));
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  const sent = fake.requestsTo("/v1/runs", "POST")[0];
  expect(sent.body).toMatchObject({ definition: { kind: "agent", id: agent.id, version: 1 }, input: { message: "Today's news." }, test: false });
  expect(sent.body).not.toHaveProperty("thread_key");
  expect(sent.headers.get("Idempotency-Key")).toBeTruthy();
  const turn = await screen.findByTestId("chat-turn");
  await waitFor(() => expect(within(turn).getByTestId("live-run")).toHaveAttribute("data-look", "done"));
});

test("an agent whose published version declares an input keeps a Run button, named for its form", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: { type: "object", properties: { topic: { type: "string", title: "Topic" } }, required: ["topic"] } });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Feed reader" });
  // In the head, named for the agent, "Run…": it opens the form first (HIG buttons: an ellipsis for more input).
  const run = await screen.findByRole("button", { name: "Run Feed reader" });
  await waitFor(() => expect(run).toHaveTextContent(/^Run…$/));
  expect(within(within(panel()).getByRole("banner")).getByRole("button", { name: "Run Feed reader" })).toBe(run);
  const user = userEvent.setup();
  await user.click(run);
  const dialog = await screen.findByRole("dialog", { name: "Run Feed reader" });
  // Cancelled: focus goes back to Run, which opened the form.
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(run).toHaveFocus());
});

test("Run in the head opens Chat on the published version with its box focused, from Edit too", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  const user = userEvent.setup();
  await user.click(screen.getByRole("radio", { name: "Draft" }));
  await user.click(screen.getByRole("tab", { name: "Edit" }));
  const run = await screen.findByRole("button", { name: "Run Triage bot" });
  await waitFor(() => expect(run).toBeEnabled());
  await user.click(run);
  expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  expect(within(target()).getByRole("radio", { name: "Published v1" })).toBeChecked();
  const box = within(composer(/^Message Triage bot$/)).getByLabelText("Your message");
  expect(box).toHaveAttribute("placeholder", "Write a message to run Published v1");
  await waitFor(() => expect(box).toHaveFocus());
});

test("a role without run sees no Run; the head still says which version runs", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(await screen.findByTestId("run-line")).toHaveTextContent("Runs Published v1");
  expect(screen.queryByRole("button", { name: /^Run/ })).toBeNull();
});

test("a never-published draft offers Try, which opens Chat on the draft with its box focused", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Try the Open draft draft" }));
  expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  const box = within(composer(/draft$/)).getByLabelText("Your message");
  await waitFor(() => expect(box).toHaveFocus());
});

test("the published version cannot be read: Run is off and says why, and a Run asked from elsewhere is not guessed", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: { type: "object", properties: { topic: { type: "string", title: "Topic" } }, required: ["topic"] } });
  fake.on("GET", `/v1/agents/${agent.id}/versions/1`, () => errorResponse(503, "platform.unavailable"), Infinity);
  window.history.replaceState(null, "", `/agents/${agent.id}?tab=chat&start=run`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Feed reader" });
  // Not a message run that would skip the form: off, with its reason read with it.
  await waitFor(() => expect(screen.getByRole("button", { name: "Run Feed reader" })).toBeDisabled());
  expect(screen.getByRole("button", { name: "Run Feed reader" })).toHaveAccessibleDescription("You can't run Published v1 now: it could not be read. Reload the page to try again.");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(within(composer(/^Message Feed reader$/)).getByLabelText("Your message")).not.toHaveFocus();
  window.history.replaceState(null, "", "/");
});

test("a Run asked from elsewhere that cannot be done here says why instead of vanishing", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  const agent = fake.publishAgent({ name: "Triage bot" });
  window.history.replaceState(null, "", `/agents/${agent.id}?tab=chat&start=run`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  expect(await screen.findByText("You can't run Triage bot: it isn't allowed for you.")).toBeVisible();
  expect(window.location.search).not.toContain("start");
  window.history.replaceState(null, "", "/");
});

test("Run without a form goes to Chat, not a dialog; Run… says a dialog follows", async () => {
  const fake = new FakeApi();
  const digest = fake.publishAgent({ name: "Digest bot" });
  const { unmount } = await renderSignedIn(fake, () => <AgentProfile agentId={digest.id} {...FAST} />);
  const run = await screen.findByRole("button", { name: "Run Digest bot" });
  await waitFor(() => expect(run).toBeEnabled());
  expect(run).not.toHaveAttribute("aria-haspopup");
  unmount();
  const feed = fake.publishAgent({ name: "Feed reader", inputSchema: { type: "object", properties: { topic: { type: "string", title: "Topic" } }, required: ["topic"] } });
  await renderSignedIn(fake, () => <AgentProfile agentId={feed.id} {...FAST} />);
  const form = await screen.findByRole("button", { name: "Run Feed reader" });
  await waitFor(() => expect(form).toBeEnabled());
  expect(form).toHaveAttribute("aria-haspopup", "dialog");
});
