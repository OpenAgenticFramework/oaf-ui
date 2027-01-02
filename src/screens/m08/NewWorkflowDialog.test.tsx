// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** New workflow (oaf-ui#121, decision 27) over `FakeApi`: the three ways to start. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { forgetUnstored, unstoredOf } from "../m15/assistant";
import NewWorkflowDialog, { type NewWorkflowDialogProps } from "./NewWorkflowDialog";
import { expectSharedSwitchRow } from "../../testing/switchRow";

afterEach(() => {
  window.history.replaceState(null, "", "/");
  forgetUnstored();
  sessionStorage.clear();
});

async function open(fake: FakeApi, props: Partial<NewWorkflowDialogProps> = {}) {
  const onClose = vi.fn();
  await renderSignedIn(fake, () => <NewWorkflowDialog onClose={onClose} {...props} />);
  const dialog = await screen.findByRole("dialog", { name: "New workflow" });
  return { dialog, onClose, user: userEvent.setup() };
}

const nameBox = (dialog: HTMLElement) => within(dialog).getByRole("textbox", { name: /^Name/ });
const sentenceBox = (dialog: HTMLElement) => within(dialog).getByRole("textbox", { name: /^Describe the workflow in one sentence/ });
const SENTENCE = "Every Monday, summarize the week's tech news and email it to the team.";

test("three ways to start, the assistant first and checked; with it the sentence is required and the name optional", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const { dialog } = await open(fake);
  const group = within(dialog).getByRole("group", { name: "How to start" });
  expect(within(group).getAllByRole("radio").map((r) => document.getElementById(r.getAttribute("aria-labelledby")!)?.textContent)).toEqual([
    "With the assistant",
    "Blank",
    "From a template",
  ]);
  await waitFor(() => expect(within(group).getByRole("radio", { name: "With the assistant" })).toBeChecked());
  expect(sentenceBox(dialog)).toHaveAccessibleName("Describe the workflow in one sentence (required)");
  expect(sentenceBox(dialog)).toBeRequired();
  expect(nameBox(dialog)).toHaveAccessibleName("Name (optional)");
  expect(nameBox(dialog)).not.toBeRequired();
  expect(within(dialog).getByRole("button", { name: "Start with the assistant" })).toBeVisible();
});

test("With the assistant sends the sentence as the first message, as the start page did, and opens the builder", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableWorkflowAssistant();
  const { dialog, user, onClose } = await open(fake);
  // Nothing written: the sentence is asked for, and nothing is sent.
  await waitFor(() => expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked());
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  expect(sentenceBox(dialog)).toHaveAccessibleDescription(/Describe what it should do/);
  expect(sentenceBox(dialog)).toHaveFocus();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toEqual([]);

  await user.type(sentenceBox(dialog), SENTENCE);
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/./));
  const [conversation] = fake.assistantConversations.filter((c) => c.mode === "build_workflow");
  expect(window.location.pathname).toBe(`/workflows/build/${encodeURIComponent(conversation.id)}`);
  expect(fake.requestsTo(`/v1/assistant/conversations/${conversation.id}/messages`, "POST").map((r) => r.body)).toEqual([{ text: SENTENCE }]);
  expect(unstoredOf(conversation.id)?.text).toBe(SENTENCE);
  expect(onClose).toHaveBeenCalled();
  // No workflow is created here: the assistant does that in the builder.
  expect(fake.requestsTo("/v1/workflows", "POST")).toEqual([]);
});

test("a name given to the assistant goes in the first message, and the switch goes on before it", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableWorkflowAssistant();
  const { dialog, user } = await open(fake);
  await user.type(sentenceBox(dialog), SENTENCE);
  await user.type(nameBox(dialog), "Weekly newsletter");
  expectSharedSwitchRow(within(dialog).getByTestId("build-switch"), "Build and publish without asking");
  await user.click(within(dialog).getByTestId("build-switch"));
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/./));
  const id = fake.assistantConversations[0].id;
  expect(fake.requestsTo(`/v1/assistant/conversations/${id}/messages`, "POST").map((r) => r.body)).toEqual([{ text: `Build a workflow called “Weekly newsletter”.\n\n${SENTENCE}` }]);
  // In this order: the conversation, its switch, then the first message.
  const order = fake.requests.filter((r) => r.method !== "GET" && r.path.startsWith("/v1/assistant/conversations")).map((r) => `${r.method} ${r.path}`);
  expect(order).toEqual(["POST /v1/assistant/conversations", `PUT /v1/assistant/conversations/${id}/settings`, `POST /v1/assistant/conversations/${id}/messages`]);
});

test("a refused first message is shown inline, and a retry reuses the conversation", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableWorkflowAssistant();
  const { dialog, user } = await open(fake);
  await user.type(sentenceBox(dialog), SENTENCE);
  const next = `asc_${String(fake.assistantConversations.length + 1).padStart(32, "0")}`;
  fake.failNext("POST", `/v1/assistant/conversations/${next}/messages`, 409, "assistant.conversation_busy");
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(window.location.pathname).toBe("/");
  expect(sentenceBox(dialog)).toHaveValue(SENTENCE);
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toBe(`/workflows/build/${next}`));
  expect(fake.assistantConversations.filter((c) => c.mode === "build_workflow")).toHaveLength(1);
});

test("Blank needs a name, creates the draft with its description, holds its lock, and opens it on Edit", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const { dialog, user } = await open(fake, { initialWay: "blank" });
  expect(nameBox(dialog)).toHaveAccessibleName("Name (required)");
  expect(within(dialog).queryByRole("textbox", { name: /^Describe the workflow/ })).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  expect(nameBox(dialog)).toHaveAccessibleDescription(/Write a name/);
  expect(nameBox(dialog)).toHaveFocus();
  await user.type(nameBox(dialog), "Lead router");
  await user.type(within(dialog).getByRole("textbox", { name: /^Short description/ }), "Routes new leads.");
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/wf_/));
  expect(window.location.search).toBe("?tab=edit");
  const id = decodeURIComponent(window.location.pathname.split("/")[2]);
  expect(fake.workflows.row(id)).toMatchObject({ name: "Lead router", description: "Routes new leads." });
  expect(fake.workflows.locks.get(id)?.holder).toBe(fake.me.user_id);
});

test("From a template asks no name: it lists only workflow templates and goes to the chosen one's form", async () => {
  const fake = new FakeApi();
  const { dialog, user } = await open(fake, { initialWay: "template" });
  // The template's form asks the name, once.
  expect(within(dialog).queryByRole("textbox", { name: /^Name/ })).toBeNull();
  const templates = within(dialog).getByRole("group", { name: "Template" });
  await user.click(within(dialog).getByRole("button", { name: "Continue to the template" }));
  expect(templates).toHaveAccessibleDescription("Choose a template.");
  await user.click(await within(templates).findByRole("radio", { name: "Newsletter" }));
  // An agent template belongs to New agent.
  expect(within(templates).queryByRole("radio", { name: "Answers from my documents" })).toBeNull();
  expect(within(dialog).getByText(/Its form opens next and asks for the name/)).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Continue to the template" }));
  expect(window.location.pathname).toBe("/templates/newsletter");
  expect(window.location.search).toBe("");
  expect(fake.requestsTo("/v1/starters/newsletter/use", "POST")).toEqual([]);
});

test("a workflow template that asks only for its name still lands on its form: nothing is made here", async () => {
  const fake = new FakeApi();
  const [newsletter] = fake.starters.items;
  fake.starters.items = [{ ...newsletter, slug: "digest", fields: newsletter.fields.filter((f) => f.name === "name") }];
  const { dialog, user } = await open(fake, { initialWay: "template" });
  await user.click(await within(dialog).findByRole("radio", { name: "Newsletter" }));
  await user.click(within(dialog).getByRole("button", { name: "Continue to the template" }));
  expect(window.location.pathname).toBe("/templates/digest");
  expect(fake.requestsTo("/v1/starters/digest/use", "POST")).toEqual([]);
  expect(fake.workflows.rows).toHaveLength(0);
});

test("without a model the assistant is disabled with its reason, and Blank is the default", async () => {
  const fake = new FakeApi();
  const { dialog } = await open(fake);
  const assistant = within(dialog).getByRole("radio", { name: "With the assistant" });
  await waitFor(() => expect(assistant).toBeDisabled());
  expect(assistant).toHaveAccessibleDescription("Needs a model.");
  expect(within(dialog).getByRole("radio", { name: "Blank" })).toBeChecked();
  expect(within(dialog).getByRole("button", { name: "Create draft" })).toBeVisible();
});

test("a role without the assistant or templates gets each disabled with its reason", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const only = [{ role: "owner", actions: ["workflow.read", "workflow.edit"] }];
  fake.on("GET", "/v1/roles", () => new Response(JSON.stringify(only), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
  const { dialog } = await open(fake);
  expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toHaveAccessibleDescription("Your role can't use the assistant.");
  expect(within(dialog).getByRole("radio", { name: "From a template" })).toHaveAccessibleDescription("Your role can't create from a template.");
  expect(within(dialog).getByRole("radio", { name: "Blank" })).toBeChecked();
});

test("Blank without a name: the message is one alert with its icon; while the draft is made, Create draft is busy and Cancel says it waits", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  let release!: () => void;
  const gate = new Promise<void>((go) => (release = go));
  fake.on("POST", "/v1/workflows", async (req) => {
    await gate;
    return fake.answerUnheld(req);
  });
  const { dialog, user } = await open(fake, { initialWay: "blank" });
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  const alerts = within(dialog).getAllByRole("alert");
  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toHaveTextContent(/Write a name/);
  expect(alerts[0].querySelector("svg")).not.toBeNull();
  await user.type(nameBox(dialog), "Lead router");
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  const busy = await within(dialog).findByRole("button", { name: /Creating/ });
  expect(busy).toHaveAttribute("aria-busy", "true");
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveAccessibleDescription("Wait until the current action finishes.");
  release();
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/wf_/));
});
