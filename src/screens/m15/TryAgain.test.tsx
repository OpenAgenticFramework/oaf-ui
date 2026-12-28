// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A refused model call says why in the assistant's chat, and Try again sends the person's last message
 * in a new conversation (OpenAgenticFramework#704).
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import { forgetUnstored } from "./assistant";
import { modelFailureOf } from "./modelFailure";
import WorkflowBuilder from "./WorkflowBuilder";

vi.setConfig({ testTimeout: 30_000 });
const REFUSED = "the model call failed: broker.upstream_refused status=403 provider_status=403";

afterEach(async () => {
  window.history.pushState(null, "", "/");
  forgetUnstored();
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

const failed = (message: unknown, code = "engine.llm_error") => [{ type: "run.engine.failed", payload: { code, message } }];

test.each([
  [REFUSED, { kind: "unreachable", code: "broker.upstream_refused" }],
  ["the model call failed: provider.key_rejected status=400 provider_status=403", { kind: "refused", status: 403 }],
  ["the model call failed: request.validation provider_status=400 said sk-secret", { kind: "refused", status: 400 }],
  ["the model call failed: llm.provider_error status=502 provider_status=503", { kind: "provider_error", status: 503 }],
  ["the model call failed: llm.provider_timeout status=504 provider_status=408", { kind: "provider_error", status: 408 }],
  ["the model call failed: llm.provider_unavailable status=502", { kind: "unreachable", code: "llm.provider_unavailable" }],
  ["the model call failed: provider.unreachable status=502", { kind: "unreachable", code: "provider.unreachable" }],
  ["the model call failed: Broker.Words <b>x</b> provider_status=9999", { kind: "unknown" }],
  [undefined, { kind: "unknown" }],
])("%s is read as its code and status only", (message, expected) => {
  expect(modelFailureOf(failed(message))).toEqual(expected);
});

test("a failure that is not a model call's, or no failure, is nothing", () => {
  expect(modelFailureOf(failed(REFUSED, "engine.gave_up"))).toBeNull();
  expect(modelFailureOf([])).toBeNull();
});

function builderFake() {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  return fake;
}

test("the agent builder says why the model call failed, and Try again sends the last message in a new build", async () => {
  const fake = builderFake();
  const conversation = fake.plantConversation({ turns: [["user", "Build me an agent"], ["user", '{"approved_action_id":"pa_1"}']] });
  fake.assistantRunFails(conversation.id, "engine.llm_error", REFUSED);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  const stopped = await screen.findByTestId("assistant-stopped");
  expect(await within(stopped).findByText("The platform could not reach the AI provider (broker.upstream_refused).")).toBeVisible();
  expect(within(stopped).getByRole("alert")).toHaveTextContent("The call to the AI model failed.");
  expect(within(stopped).queryByText(/Something went wrong/)).toBeNull();

  await user.click(await within(stopped).findByRole("button", { name: "Try again" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/build\/asc_/));
  const [opened] = fake.requestsTo("/v1/assistant/conversations", "POST");
  expect(opened.body).toEqual({ mode: "build_agent" });
  const next = decodeURIComponent(window.location.pathname.split("/").at(-1)!);
  expect(next).not.toBe(conversation.id);
  expect(fake.requestsTo(`/v1/assistant/conversations/${next}/messages`, "POST").map((r) => r.body)).toEqual([{ text: "Build me an agent" }]);
});

/** Try again's first send answers `status`; `landed` says whether the service had queued it all the same. */
async function lostSend(status: number, landed: boolean) {
  const fake = builderFake();
  const conversation = fake.plantConversation({ turns: [["user", "Build me an agent"]] });
  fake.assistantRunFails(conversation.id, "engine.llm_error", REFUSED);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  const button = await screen.findByRole("button", { name: "Try again" });
  let made = { id: "", run_id: "" };
  let sends = 0;
  fake.on("POST", "/v1/assistant/conversations", async (req) => {
    const answer = await fake.answerUnheld(req);
    made = (await answer.clone().json()) as typeof made;
    const path = `/v1/assistant/conversations/${made.id}/messages`;
    fake.on("POST", path, async (message) => {
      sends++;
      if (landed) await fake.answerUnheld(message);
      return new Response(JSON.stringify({ error: { code: "platform.unavailable", message: "x", message_key: "errors.platform.unavailable", details: {}, request_id: "req_1" } }), { status, headers: { "content-type": "application/json" } });
    });
    return answer;
  });
  await user.click(button);
  expect(await screen.findByText("The service is not available right now. Try again shortly.")).toBeVisible();
  return { fake, user, made: () => made, sends: () => sends };
}
const messagesTo = (fake: FakeApi, id: string) => fake.requestsTo(`/v1/assistant/conversations/${id}/messages`, "POST").length;

test.each([503, 422])("a message the new conversation did not take (%i) is sent by the next click, in the same conversation", async (status) => {
  const { fake, user, made } = await lostSend(status, false);
  fake.on("GET", `/v1/runs/${made().run_id}/events`, () => new Response(JSON.stringify({ items: [], next: null }), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(window.location.pathname).toBe(`/agents/build/${made().id}`));
  expect(messagesTo(fake, made().id)).toBe(2);
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(1);
});

test("a message whose answer was lost is not sent a second time", async () => {
  const { fake, user, made } = await lostSend(503, true);
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(window.location.pathname).toBe(`/agents/build/${made().id}`));
  expect(messagesTo(fake, made().id)).toBe(1);
});

test("a message queued but not stored as a turn yet is found in the run's events", async () => {
  const { fake, user, made } = await lostSend(503, false);
  fake.on("GET", `/v1/runs/${made().run_id}/events`, () =>
    new Response(JSON.stringify({ items: [{ epoch: 1, seq: 1, type: "run.input.received", payload: {} }], next: null }), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(window.location.pathname).toBe(`/agents/build/${made().id}`));
  expect(messagesTo(fake, made().id)).toBe(1);
});

test("the check reads past the first page of events", async () => {
  const { fake, user, made } = await lostSend(503, false);
  const read: (string | null)[] = [];
  fake.on("GET", `/v1/runs/${made().run_id}/events`, (req) => {
    const after = req.query.get("after");
    read.push(after);
    const items = after === null ? [{ epoch: 1, seq: 1, type: "run.run.started", payload: {} }] : after === "1.1" ? [{ epoch: 1, seq: 2, type: "run.input.received", payload: {} }] : [];
    return new Response(JSON.stringify({ items, reset: false }), { status: 200, headers: { "content-type": "application/json" } });
  }, Infinity);
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(window.location.pathname).toBe(`/agents/build/${made().id}`));
  expect(read.slice(0, 2)).toEqual([null, "1.1"]);
  expect(messagesTo(fake, made().id)).toBe(1);
});

test("a message sent in a chat is kept from the send, and a refused one is not (#704)", async () => {
  const fake = builderFake();
  const conversation = fake.plantConversation({ turns: [["user", "Build me an agent"], ["assistant", "Done."]] });
  const key = `oaf.unstored-message.${conversation.id}`;
  let during: string | null = null;
  const path = `/v1/assistant/conversations/${conversation.id}/messages`;
  fake.on("POST", path, () => {
    during = sessionStorage.getItem(key);
    return new Response(JSON.stringify({ error: { code: "platform.unavailable", message: "x", message_key: "errors.platform.unavailable", details: {}, request_id: "req_1" } }), { status: 503, headers: { "content-type": "application/json" } });
  });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  await user.type(await screen.findByLabelText("Message the assistant"), "Now make it formal");
  await user.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("The service is not available right now. Try again shortly.")).toBeVisible();
  expect(JSON.parse(during!)).toMatchObject({ text: "Now make it formal", after: 2 });
  expect(sessionStorage.getItem(key)).toBeNull();
});

test("while the new conversation cannot be read nothing is sent again", async () => {
  const { fake, user, made } = await lostSend(503, false);
  fake.failNext("GET", `/v1/assistant/conversations/${made().id}/turns`, 503, "platform.unavailable");
  await user.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/assistant/conversations/${made().id}/turns`).length).toBeGreaterThan(0));
  expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
  expect(messagesTo(fake, made().id)).toBe(1);
});

test("the workflow builder's Try again changes the workflow the build already made", async () => {
  const fake = builderFake();
  const conversation = fake.plantConversation({ mode: "build_workflow", turns: [["user", "Read the feed"]] });
  const change = { id: "chg_1", conversation_id: conversation.id, operation_id: "createWorkflow", target_kind: "workflow", target_id: "wfl_built", state: "applied", undoable: false };
  fake.on("GET", "/v1/assistant/changes", () => new Response(JSON.stringify({ items: [change], next_cursor: null }), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
  fake.assistantRunFails(conversation.id, "engine.llm_error", REFUSED);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={conversation.id} pollMs={10} />);
  await user.click(await screen.findByRole("button", { name: "Try again" }));
  await waitFor(() => expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(1));
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")[0].body).toEqual({ mode: "change_workflow", target_id: "wfl_built" });
});


test("a run that failed with a code nobody lists offers Try again, and the box stays and goes on in a new conversation (OpenAgenticFramework#53)", async () => {
  const fake = builderFake();
  const conversation = fake.plantConversation({ turns: [["user", "Build me an agent"]] });
  // What the issue saw: the box exited after an operation answered a code the kernel does not list.
  fake.assistantRunFails(conversation.id, "box.operations_refused_unlisted");
  const user = userEvent.setup();
  window.history.pushState(null, "", `/agents/build/${conversation.id}`);
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  const stopped = await screen.findByTestId("assistant-stopped");
  // The conversation is closed before its run is read for the reason: wait for the reason.
  expect(await within(stopped).findByText("The assistant stopped before it could finish.")).toBeVisible();
  expect(within(stopped).getByRole("button", { name: "Try again" })).toBeVisible();

  // The box is still there: what is written goes on in a new build conversation, and the page goes there.
  const box = screen.getByLabelText("Message the assistant");
  expect(box).toBeEnabled();
  expect(screen.getByText("What you send now goes on in a new conversation about the same thing.")).toBeVisible();
  await user.type(box, "Make it answer in Spanish too.");
  await user.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(1));
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")[0].body).toEqual({ mode: "build_agent" });
  const next = fake.assistantConversations.at(-1)!;
  await waitFor(() => expect(fake.requestsTo(`/v1/assistant/conversations/${next.id}/messages`, "POST")[0]?.body).toEqual({ text: "Make it answer in Spanish too." }));
  await waitFor(() => expect(window.location.pathname).toBe(`/agents/build/${next.id}`));
});

test.each([
  ["platform.unavailable", "The service is not available right now. Try again shortly."],
  ["engine.never_heard_of_it", "This could not be completed."],
])("a run that failed with %s is no dead end: Try again, or a new build (OpenAgenticFramework#53)", async (code, words) => {
  const fake = builderFake();
  const conversation = fake.plantConversation({ turns: [["user", "Build me an agent"]] });
  fake.assistantRunFails(conversation.id, code);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  const stopped = await screen.findByTestId("assistant-stopped");
  expect(await within(stopped).findByText(words)).toBeVisible();
  await user.click(await within(stopped).findByRole("button", { name: "Try again" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/build\/asc_/));
  const next = decodeURIComponent(window.location.pathname.split("/").at(-1)!);
  expect(next).not.toBe(conversation.id);
  expect(fake.requestsTo(`/v1/assistant/conversations/${next}/messages`, "POST").map((r) => r.body)).toEqual([{ text: "Build me an agent" }]);
});

test.each([
  ["agent", AgentBuilder, "/agents/build"],
  ["workflow", WorkflowBuilder, "/workflows/build"],
] as const)("a failed %s build with nothing to send again still offers a new one", async (kind, Builder, path) => {
  const fake = builderFake();
  const conversation = fake.plantConversation({ mode: `build_${kind}`, turns: [] });
  fake.assistantRunFails(conversation.id, "engine.never_heard_of_it");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Builder conversationId={conversation.id} pollMs={10} />);
  const stopped = await screen.findByTestId("assistant-stopped");
  expect(within(stopped).queryByRole("button", { name: "Try again" })).toBeNull();
  await user.click(within(stopped).getByRole("button", { name: i18n.t("assistant.chat.new") }));
  expect(window.location.pathname).toBe(path);
});

test("a closed conversation about an existing agent goes back to that agent, not to a blank build", async () => {
  const fake = builderFake();
  const conversation = fake.plantConversation({ mode: "change_agent", state: "closed" });
  conversation.target_id = "agt_7";
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  await user.click(within(await screen.findByTestId("assistant-stopped")).getByRole("button", { name: i18n.t("assistant.chat.new") }));
  expect(window.location.pathname).toBe("/agents/agt_7");
});

test("a message not stored yet is shown after a reload, and dropped once it is stored (#704)", async () => {
  const fake = builderFake();
  const conversation = fake.plantConversation({ turns: [["user", "Build me an agent"], ["assistant", "Waiting for you."]] });
  sessionStorage.setItem(`oaf.unstored-message.${conversation.id}`, JSON.stringify({ text: "Now make it formal", after: 2, at: Date.now() }));
  const first = await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  expect(await screen.findByText("Now make it formal")).toBeVisible();
  first.unmount();
  forgetUnstored();
  // Stored by now: shown once, and nothing is kept.
  sessionStorage.setItem(`oaf.unstored-message.${conversation.id}`, JSON.stringify({ text: "Build me an agent", after: 0, at: Date.now() }));
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  expect(await screen.findAllByText("Build me an agent")).toHaveLength(1);
  await waitFor(() => expect(sessionStorage.getItem(`oaf.unstored-message.${conversation.id}`)).toBeNull());
});

test("in Spanish too", async () => {
  await act(async () => {
    await i18n.changeLanguage("es");
  });
  const fake = builderFake();
  const conversation = fake.plantConversation({ turns: [["user", "Crea un agente"]] });
  fake.assistantRunFails(conversation.id, "engine.llm_error", "the model call failed: provider.key_rejected provider_status=403");
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  expect(await screen.findByText("El proveedor de IA rechazó la solicitud (403).")).toBeVisible();
  expect(await screen.findByRole("button", { name: "Intentar de nuevo" })).toBeVisible();
});
