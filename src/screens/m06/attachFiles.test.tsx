// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A person hands an agent's run files at its start (oaf-ui#267): from Chat (a version that remembers, one
 * that does not, the draft) and from the Run dialog. What is asserted is what reaches the API: the bytes
 * are uploaded for this agent before the run, and the run's input names the file as uploaded.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { RunAgent } from "./RunAgent";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };
const pdf = (name: string) => new File(["%PDF"], name, { type: "application/pdf" });
const ref = (id: string, name: string) => ({ $file: id, name, content_type: "application/pdf", size: 4 });
const runs = (fake: FakeApi) => fake.requestsTo("/v1/runs", "POST");
const inputOf = (req: { body?: unknown }) => (req.body as { input?: unknown }).input;

/**
 * The composer of the conversation on screen, once it can be typed in. A version that does not remember
 * gets its own conversation (`chat-memory`) once the version is read, in place of the first one drawn.
 */
async function composer(remembers = true) {
  // Shown only after the agent and its published version are read; on a loaded runner that chain can pass 1 s.
  if (!remembers) await screen.findByTestId("chat-memory", {}, { timeout: 5_000 });
  await waitFor(() => expect(screen.getByLabelText("Your message")).toBeEnabled());
  return within(screen.getByTestId("composer"));
}

test("a file attached in a chat that does not remember is uploaded for the agent, then named in the run's input", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const form = await composer(false);
  await user.upload(form.getByTestId("attach-input"), pdf("invoice.pdf"));
  expect(form.getByText("invoice.pdf")).toBeVisible();
  // Chosen is not sent: nothing leaves the browser until the message does.
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(0);
  await user.type(form.getByLabelText("Your message"), "Read it");
  await user.click(form.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(runs(fake)).toHaveLength(1));
  expect(fake.requestsTo("/v1/files", "POST")[0].body).toMatchObject({ owner: { kind: "agent", id: agent.id }, name: "invoice.pdf" });
  const order = fake.requests.map((r) => `${r.method} ${r.path}`);
  expect(order.indexOf("PUT /v1/files/fil_1/content")).toBeGreaterThan(-1);
  expect(order.indexOf("PUT /v1/files/fil_1/content")).toBeLessThan(order.indexOf("POST /v1/runs"));
  expect(inputOf(runs(fake)[0])).toEqual({ message: "Read it", files: [ref("fil_1", "invoice.pdf")] });
  expect(await screen.findByTestId("chat-turn")).toHaveTextContent("Files: invoice.pdf");
  // The next message starts with no file.
  await waitFor(() => expect(form.queryByText("invoice.pdf")).toBeNull());
});

test("a failed upload names the file and starts no run; sending again uploads it and starts one", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: true });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const form = await composer();
  await user.upload(form.getByTestId("attach-input"), pdf("invoice.pdf"));
  await user.type(form.getByLabelText("Your message"), "Read it");
  fake.failNext("POST", "/v1/files", 413, "file.too_large");
  await user.click(form.getByRole("button", { name: "Send" }));
  expect(await form.findByText("invoice.pdf was not uploaded, so the run did not start.")).toBeVisible();
  expect(screen.getByText("The file is larger than allowed.")).toBeVisible();
  expect(runs(fake)).toHaveLength(0);
  // The message and the file are still there to send.
  expect(form.getByLabelText("Your message")).toHaveValue("Read it");
  await user.click(form.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(runs(fake)).toHaveLength(1));
  expect(inputOf(runs(fake)[0])).toMatchObject({ message: "Read it", files: [{ name: "invoice.pdf" }] });
});

test("in a chat that remembers, a resend keeps its key and its upload; the same words with another file are a new question", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: true });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const form = await composer();
  const send = async (count: number) => {
    await waitFor(() => expect(form.getByRole("button", { name: "Send" })).not.toHaveAttribute("aria-disabled", "true"));
    await user.click(form.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(runs(fake)).toHaveLength(count));
  };
  await user.upload(form.getByTestId("attach-input"), pdf("one.pdf"));
  await user.type(form.getByLabelText("Your message"), "Read it");
  fake.failNext("POST", "/v1/runs", 503, "platform.unavailable");
  await send(1);
  await screen.findByRole("alert");
  fake.failNext("POST", "/v1/runs", 503, "platform.unavailable");
  await send(2);
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(1);
  await waitFor(() => expect(form.getByRole("button", { name: "Remove one.pdf" })).toBeEnabled());
  await user.click(form.getByRole("button", { name: "Remove one.pdf" }));
  await user.upload(form.getByTestId("attach-input"), pdf("two.pdf"));
  await send(3);
  const [first, again, other] = runs(fake);
  expect(again.headers.get("idempotency-key")).toBe(first.headers.get("idempotency-key"));
  expect(other.headers.get("idempotency-key")).not.toBe(first.headers.get("idempotency-key"));
  expect(inputOf(other)).toEqual({ message: "Read it", files: [ref("fil_2", "two.pdf")] });
});

test("the history of a chat that remembers shows a sent file by its name, not as JSON", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: true });
  const stored = '{"files": [{"$file": "fil_1", "content_type": "application/pdf", "name": "invoice.pdf", "size": 4}]}';
  fake.plantThread(agent.id, "ui", [
    [`Read it\n\n${stored}`, "The total is 12."],
    ['Keep this\n\n{"a": 1}', "Kept."],
    [stored, "Read."],
  ]);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const history = await screen.findByRole("list", { name: "Conversation history" });
  const mine = [...history.querySelectorAll('[data-role="user"]')];
  expect(mine.map((turn) => [...turn.querySelectorAll("p")].map((p) => p.textContent))).toEqual([
    ["Read it", "Files: invoice.pdf"],
    ['Keep this\n\n{"a": 1}'],
    ["Files: invoice.pdf"],
  ]);
});

test("a message sent with a file reads the same once its answer is in the history", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: true });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const form = await composer();
  await user.upload(form.getByTestId("attach-input"), pdf("invoice.pdf"));
  await user.type(form.getByLabelText("Your message"), "Read it");
  await user.click(form.getByRole("button", { name: "Send" }));
  // The answer arrives with the history, so from here the turn drawn is the stored one.
  await screen.findByTestId("chat-answer-markdown");
  await waitFor(() => expect(screen.queryByTestId("chat-run-card")).toBeNull());
  const history = screen.getByRole("list", { name: "Conversation history" });
  expect([...fake.threadMessages.values()][0][0].text).toContain('"$file"');
  expect(within(history).getByText("Read it")).toBeVisible();
  expect(within(history).getByText("Files: invoice.pdf")).toBeVisible();
  expect(history).not.toHaveTextContent("$file");
});

test("a file attached to a draft's message goes with its test run", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await user.click(await screen.findByRole("radio", { name: "Draft" }));
  const form = within(within(await screen.findByTestId("chat-draft")).getByTestId("composer"));
  await user.upload(form.getByTestId("attach-input"), pdf("invoice.pdf"));
  await user.type(form.getByLabelText("Your message"), "Read it");
  await user.click(form.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")).toHaveLength(1));
  expect(inputOf(fake.requestsTo(`/v1/agents/${agent.id}/test-runs`, "POST")[0])).toEqual({ message: "Read it", files: [ref("fil_1", "invoice.pdf")] });
});

test("the Run dialog sends a file with no message, and lists it as what was sent", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader" });
  const started: string[] = [];
  const shown = { ...fake.agents.find((a) => a.id === agent.id)!, lock: null };
  await renderSignedIn(fake, () => <RunAgent agent={shown} version={1} inputSchema={null} onStarted={(r) => started.push(r.summary)} />);
  await user.click(await screen.findByRole("button", { name: "Run" }));
  const dialog = within(await screen.findByRole("dialog"));
  await user.upload(dialog.getByTestId("attach-input"), pdf("invoice.pdf"));
  await user.click(dialog.getByRole("button", { name: "Start the run" }));
  await waitFor(() => expect(started).toEqual(["Files: invoice.pdf"]));
  expect(inputOf(runs(fake)[0])).toEqual({ files: [ref("fil_1", "invoice.pdf")] });
});

test("the input form offers files unless the agent's declared input would refuse them", async () => {
  const user = userEvent.setup();
  const topic = { type: "object", properties: { topic: { type: "string", title: "Topic" } } };
  for (const [schema, offered] of [[topic, true], [{ ...topic, additionalProperties: false }, false]] as const) {
    const fake = new FakeApi();
    const agent = fake.publishAgent({ name: "Feed reader" });
    const shown = { ...fake.agents.find((a) => a.id === agent.id)!, lock: null };
    const { unmount } = await renderSignedIn(fake, () => <RunAgent agent={shown} version={1} inputSchema={schema} />);
    await user.click(await screen.findByRole("button", { name: "Run" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByLabelText("Topic")).toBeVisible();
    expect(dialog.queryAllByRole("button", { name: "Attach files" })).toHaveLength(offered ? 1 : 0);
    unmount();
  }
});

test("at most 20 files are kept, and one can be taken out", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const form = await composer(false);
  await user.upload(form.getByTestId("attach-input"), Array.from({ length: 21 }, (_, i) => pdf(`f${i}.pdf`)));
  expect(form.getByText("A run takes at most 20 files. The rest were left out.")).toBeVisible();
  const list = within(form.getByRole("list", { name: "Attached files" }));
  expect(list.getAllByRole("listitem")).toHaveLength(20);
  await user.click(form.getByRole("button", { name: "Remove f0.pdf" }));
  expect(list.getAllByRole("listitem")).toHaveLength(19);
  expect(form.queryByText("f0.pdf")).toBeNull();
  expect(form.getByRole("button", { name: "Attach files" })).toHaveFocus();
});
