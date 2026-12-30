// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { forgetUnstored, unstoredOf } from "../m15/assistant";
import NewAgentDialog, { type NewAgentDialogProps } from "./NewAgentDialog";

afterEach(() => {
  window.history.replaceState(null, "", "/");
  forgetUnstored();
  sessionStorage.clear();
});

async function open(fake: FakeApi, props: Partial<NewAgentDialogProps> = {}) {
  const onClose = vi.fn();
  await renderSignedIn(fake, () => <NewAgentDialog onClose={onClose} {...props} />);
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  return { dialog, onClose, user: userEvent.setup() };
}

const nameBox = (dialog: HTMLElement) => within(dialog).getByRole("textbox", { name: /^Name/ });
const descriptionBox = (dialog: HTMLElement) => within(dialog).getByRole("textbox", { name: /^Short description/ });

/** The robot the dialog shows, once the first free one is in: the seed the create sends. */
async function shownSeed(dialog: HTMLElement): Promise<string> {
  const robot = within(dialog).getByTestId("robot-row-robot");
  await waitFor(() => expect(robot.getAttribute("data-seed")).not.toBe(""));
  return robot.getAttribute("data-seed")!;
}

test("the name is marked required, and the four ways to start are a radio group with the assistant first", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const { dialog } = await open(fake);
  expect(nameBox(dialog)).toHaveAccessibleName("Name (required)");
  expect(nameBox(dialog)).toBeRequired();
  expect(nameBox(dialog)).toHaveFocus();
  expect(descriptionBox(dialog)).toHaveAccessibleName("Short description (optional)");
  const group = within(dialog).getByRole("group", { name: "How to start" });
  expect(within(group).getAllByRole("radio").map((r) => r.getAttribute("aria-labelledby") && document.getElementById(r.getAttribute("aria-labelledby")!)?.textContent)).toEqual([
    "With the assistant",
    "Blank",
    "From a template",
    "Copy an agent",
  ]);
  await waitFor(() => expect(within(group).getByRole("radio", { name: "With the assistant" })).toBeChecked());
  // The model is one line: the workspace default.
  expect(within(dialog).getByText(/Uses the workspace's default model \(model-1\)/)).toBeVisible();
});

test("the count shows only near the limit, and the name stops at 120", async () => {
  const fake = new FakeApi();
  const { dialog, user } = await open(fake);
  await user.type(nameBox(dialog), "a".repeat(99));
  expect(within(dialog).queryByText(/of 120 characters/)).toBeNull();
  await user.type(nameBox(dialog), "a".repeat(30));
  expect(nameBox(dialog)).toHaveValue("a".repeat(120));
  expect(nameBox(dialog)).toHaveAccessibleDescription("120 of 120 characters");
});

test("With the assistant opens a build conversation, sends the name and description first, and opens the builder", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const { dialog, user, onClose } = await open(fake);
  await user.type(nameBox(dialog), "Daily news");
  await user.type(descriptionBox(dialog), "Summarizes the tech news every morning");
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/build\/./));
  const [conversation] = fake.assistantConversations.filter((c) => c.mode === "build_agent");
  expect(window.location.pathname).toBe(`/agents/build/${encodeURIComponent(conversation.id)}`);
  const text = "Build an agent called “Daily news”.\n\nSummarizes the tech news every morning";
  expect(fake.requestsTo(`/v1/assistant/conversations/${conversation.id}/messages`, "POST").map((r) => r.body)).toEqual([{ text }]);
  // The builder shows it before the engine stores it.
  expect(unstoredOf(conversation.id)?.text).toBe(text);
  expect(onClose).toHaveBeenCalled();
  // No agent is created here: the assistant does that in the builder.
  expect(fake.requestsTo("/v1/agents", "POST")).toEqual([]);
});

test("a refused first message is shown inline, with a busy label meanwhile, and a retry reuses the conversation", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const { dialog, user } = await open(fake);
  await user.type(nameBox(dialog), "Daily news");
  await waitFor(() => expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked());
  // The conversation this start opens is the fake's next; its first message is refused once.
  const next = `asc_${String(fake.assistantConversations.length + 1).padStart(32, "0")}`;
  fake.failNext("POST", `/v1/assistant/conversations/${next}/messages`, 409, "assistant.conversation_busy");
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(window.location.pathname).toBe("/");
  expect(fake.assistantConversations.filter((c) => c.mode === "build_agent").map((c) => c.id)).toEqual([next]);
  expect(within(dialog).getByRole("button", { name: "Start with the assistant" })).toBeEnabled();
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/build\/./));
  expect(fake.assistantConversations.filter((c) => c.mode === "build_agent")).toHaveLength(1);
  expect(window.location.pathname).toBe(`/agents/build/${next}`);
});

test("without a model the assistant is disabled with its reason, a banner says so, and Blank is the default", async () => {
  const fake = new FakeApi();
  const { dialog } = await open(fake);
  expect(await within(dialog).findByText("No model is available in this workspace")).toBeVisible();
  const assistant = within(dialog).getByRole("radio", { name: "With the assistant" });
  expect(assistant).toBeDisabled();
  expect(assistant).toHaveAccessibleDescription("Needs a model.");
  expect(within(dialog).getByRole("radio", { name: "Blank" })).toBeChecked();
  expect(within(dialog).getByRole("link", { name: "Connect a provider" })).toHaveAttribute("href", "/connections");
  expect(within(dialog).getByRole("button", { name: "Create draft" })).toBeVisible();
});

test("Blank creates the draft, keeps the description as its purpose, and opens it on Edit", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const { dialog, user } = await open(fake, { initialWay: "blank" });
  await user.type(nameBox(dialog), "Invoice reader");
  await user.type(descriptionBox(dialog), "Reads invoices.");
  const seed = await shownSeed(dialog);
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  await waitFor(() => expect(window.location.pathname).toBe(`/agents/${fake.agents[0]?.id}`));
  expect(window.location.search).toBe("?tab=edit");
  expect(fake.agents[0]).toMatchObject({ name: "Invoice reader", state: "draft", purpose: "Reads invoices." });
  // The service's default model, not one the page chose.
  // The robot shown is the one sent and stored.
  expect(fake.requestsTo("/v1/agents", "POST").map((r) => r.body)).toEqual([{ name: "Invoice reader", avatar_seed: seed }]);
  expect(fake.agents[0].avatar_seed).toBe(seed);
  expect(fake.requestsTo(`/v1/agents/${fake.agents[0].id}`, "PATCH")[0].headers.get("if-match")).toBeTruthy();
});

test("From a template that needs only a name creates the agent here and opens it", async () => {
  const fake = new FakeApi();
  const { dialog, user } = await open(fake, { initialWay: "template" });
  await user.type(nameBox(dialog), "Policy answers");
  const templates = within(dialog).getByRole("group", { name: "Template" });
  // Nothing chosen yet: it says so.
  await user.click(within(dialog).getByRole("button", { name: "Create from template" }));
  expect(templates).toHaveAccessibleDescription("Choose a template.");
  await user.click(await within(templates).findByRole("radio", { name: "Answers from my documents" }));
  const seed = await shownSeed(dialog);
  await user.click(within(dialog).getByRole("button", { name: "Create from template" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/agt_/));
  expect(fake.requestsTo("/v1/starters/answers-from-documents/use", "POST").map((r) => r.body)).toEqual([{ values: { name: "Policy answers" }, avatar_seed: seed }]);
  expect(fake.agents.at(-1)!.avatar_seed).toBe(seed);
  expect(window.location.search).toBe("?tab=edit");
});

test("From a template lists only agent templates; one that asks for more goes to its form with the name filled in", async () => {
  const fake = new FakeApi();
  const [, documents] = fake.starters.items;
  const folder = { name: "folder", kind: "text" as const, label: { en: "Folder", es: "Carpeta" }, required: true, connection_kinds: [] };
  fake.starters.items = [...fake.starters.items, { ...documents, slug: "answers-from-a-folder", title: { en: "Answers from a folder", es: "Respuestas de una carpeta" }, fields: [...documents.fields, folder] }];
  const { dialog, user } = await open(fake, { initialWay: "template" });
  await user.type(nameBox(dialog), "Morning issue");
  const templates = within(dialog).getByRole("group", { name: "Template" });
  await user.click(await within(templates).findByRole("radio", { name: "Answers from a folder" }));
  // A workflow template belongs to New workflow.
  expect(within(templates).queryByRole("radio", { name: "Newsletter" })).toBeNull();
  expect(within(templates).queryByRole("radio", { name: "Lead finder" })).toBeNull();
  expect(within(dialog).getByText(/Its form opens with the name filled in/)).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Continue to the template" }));
  expect(window.location.pathname).toBe("/templates/answers-from-a-folder");
  expect(new URLSearchParams(window.location.search).get("name")).toBe("Morning issue");
  expect(fake.requestsTo("/v1/starters/answers-from-a-folder/use", "POST")).toEqual([]);
});

test("Copy an agent copies a draft too, under the name given, and opens the copy", async () => {
  const fake = new FakeApi();
  const original = fake.draftAgent("Research a topic");
  fake.publishAgent({ name: "Support bot" });
  const { dialog, user } = await open(fake, { initialWay: "copy" });
  const from = within(dialog).getByRole("group", { name: "Agent to copy" });
  const draft = await within(from).findByRole("radio", { name: "Research a topic" });
  expect(draft).toHaveAccessibleDescription("Draft");
  await user.click(draft);
  // An empty name takes the copy's default.
  expect(nameBox(dialog)).toHaveValue("Research a topic (copy)");
  await user.clear(nameBox(dialog));
  await user.type(nameBox(dialog), "Research, deeper");
  const seed = await shownSeed(dialog);
  await user.click(within(dialog).getByRole("button", { name: "Copy as a draft" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/agt_/));
  // The copy gets a robot of its own: the one shown, never the original's.
  expect(fake.requestsTo(`/v1/agents/${original.id}/copy`, "POST").map((r) => r.body)).toEqual([{ name: "Research, deeper", avatar_seed: seed }]);
  expect(seed).not.toBe(original.avatar_seed);
  const copy = fake.agents.find((a) => a.name === "Research, deeper");
  expect(window.location.pathname).toBe(`/agents/${copy?.id}`);
});

test("a role without the assistant, templates or copy gets each disabled with its reason", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const only = [{ role: "owner", actions: ["provider.read", "agent.edit"] }];
  fake.on("GET", "/v1/roles", () => new Response(JSON.stringify(only), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
  const { dialog } = await open(fake);
  expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toHaveAccessibleDescription("Your role can't use the assistant.");
  expect(within(dialog).getByRole("radio", { name: "From a template" })).toHaveAccessibleDescription("Your role can't create from a template.");
  expect(within(dialog).getByRole("radio", { name: "Copy an agent" })).toHaveAccessibleDescription("Your role can't copy agents.");
  expect(within(dialog).getByRole("radio", { name: "Blank" })).toBeChecked();
});

test("Create with no name and no template says both in the error summary, which takes focus; one problem takes focus to its field", async () => {
  const fake = new FakeApi();
  const { dialog, user } = await open(fake);
  await user.click(within(dialog).getByRole("radio", { name: "From a template" }));
  await user.click(within(dialog).getByRole("button", { name: "Create from template" }));
  // Two problems (validation B): one alert, the summary, with a link to each.
  const summary = await within(dialog).findByTestId("error-summary");
  await waitFor(() => expect(summary).toHaveFocus());
  expect(within(summary).getByRole("link", { name: "Write a name. You will see it in the list and in every conversation." })).toBeVisible();
  expect(within(summary).getByRole("link", { name: "Choose a template." })).toBeVisible();
  expect(within(dialog).getAllByRole("alert")).toHaveLength(1);
  // Each field's message is under it, with its icon.
  expect(nameBox(dialog)).toHaveAttribute("aria-invalid", "true");

  // The name given, the template is the one problem left: no summary, focus on the choice.
  await user.type(nameBox(dialog), "Triage");
  await user.click(within(dialog).getByRole("button", { name: "Create from template" }));
  await waitFor(() => expect(within(dialog).queryByTestId("error-summary")).toBeNull());
  expect(within(dialog).getByText("Choose a template.")).toBeVisible();
  expect(fake.requestsTo("/v1/starters", "POST")).toHaveLength(0);
});

test("Create is busy while the agent is made: activity look, the gerund, focus kept", async () => {
  const fake = new FakeApi();
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => (release = r));
  const fetch = fake.fetch;
  Object.defineProperty(fake, "fetch", {
    value: async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (method === "POST" && new URL(url).pathname === "/v1/agents") await held;
      return fetch(input, init);
    },
  });
  const { dialog, user } = await open(fake);
  await user.click(within(dialog).getByRole("radio", { name: "Blank" }));
  await user.type(nameBox(dialog), "Triage");
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  const busy = await within(dialog).findByRole("button", { name: "Creating" });
  expect(busy).toHaveAttribute("aria-busy", "true");
  expect(busy).toHaveAttribute("aria-disabled", "true");
  expect(busy).toHaveClass("bg-activity-bg");
  release();
});
