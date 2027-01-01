// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FAKE_ONBOARDING_QUESTIONS, FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import { ShellRoutes } from "../../App";
import Home from "../home/Home";
import { AssistantChat, awaitsAnswer } from "./AssistantChat";
import { CONVERSATION_WAIT } from "./AssistantStopped";
import { WIZARD_WAIT, wizardView } from "./OnboardingWizard";
import { forgetSuggestionPrefills, forgetUnstored, messageText, rawCallOf, textOf, type Turn } from "./assistant";

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
  window.history.replaceState(null, "", "/");
  CONVERSATION_WAIT.pollMs = 2000;
  forgetUnstored();
  forgetSuggestionPrefills(); // the suggestion prefills Build this left
  sessionStorage.clear();
});

function fakeAs(role: "owner" | "admin" | "builder" | "viewer" = "owner"): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  return fake;
}

/** A fake whose assistant is ready, with a finished (or skipped) onboarding when asked. */
function readyFake(opts: { role?: "owner" | "admin" | "builder" | "viewer"; onboarded?: boolean; technical?: string } = {}): FakeApi {
  const fake = fakeAs(opts.role);
  fake.makeAssistantReady();
  const profile = fake.onboardingProfile();
  if (opts.onboarded) profile.completed = true;
  if (opts.technical !== undefined) profile.technical_level = opts.technical;
  return fake;
}

const counter = () => screen.queryByText(/^Question \d of at most 5$/);

async function answer(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(screen.getByLabelText("Your answer"), text);
  await user.click(screen.getByRole("button", { name: "Send" }));
}

test("first_login_without_provider_shows_provider_form_then_chat", async () => {
  const fake = fakeAs("owner");
  fake.modelDefaults = { assistant_model: null, new_agent_model: { provider_id: "prv_keep", model_name: "keep-me" }, fallback_order: [], embedding_model: null };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);

  // No provider: the short form, M04's own, inline — and no model picker yet.
  expect(await screen.findByRole("heading", { name: "Add a provider" })).toBeVisible();
  expect(screen.getByText(/Pick one and paste its key, or point at a local Ollama/)).toBeVisible();
  await user.type(screen.getByLabelText("Name"), "Anthropic main");
  await user.type(screen.getByLabelText("API key"), "sk-test-123");
  await user.click(screen.getByRole("button", { name: "Add provider" }));

  // A working provider and no assistant default is still `needs_provider`: the model comes next.
  expect(await screen.findByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Use this model" }));

  // Then the chat: the onboarding conversation opens with the assistant's first question.
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  expect(counter()).toHaveTextContent("Question 1 of at most 5");
  // The defaults write changed the assistant's model only, sending the rest back as they were.
  const put = fake.requestsTo("/v1/model-defaults", "PUT");
  expect(put).toHaveLength(1);
  expect(put[0].body).toEqual({ assistant_model: { provider_id: fake.providers[0].id, model_name: "model-1" }, new_agent_model: { provider_id: "prv_keep", model_name: "keep-me" }, fallback_order: [] });
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(1);
});

test("a provider added from the model step is selected and its models are offered (oaf-ui#120)", async () => {
  const fake = fakeAs("owner");
  // A working provider none of whose models can use tools: the model step, with nothing to pick.
  const local = fake.addProvider({ kind: "ollama", name: "Local Ollama", base_url: "http://localhost:11434", status: "ok" }, null);
  fake.providersWithoutTools.add(local.id);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);

  expect(await screen.findByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  expect(screen.getByText(/None of your providers has a model that can use tools/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Add another provider" }));
  await user.type(await screen.findByLabelText("Name"), "OpenRouter");
  await user.type(screen.getByLabelText("API key"), "sk-or-123");
  await user.click(screen.getByRole("button", { name: "Add provider" }));

  expect(await screen.findByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  const added = fake.providers.find((p) => p.name === "OpenRouter")!;
  // A model of the provider just added is the one selected, without touching anything…
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Model" })).toHaveTextContent("model-1 (OpenRouter)"));
  // …and the one list offers its models, each with its provider.
  await user.click(screen.getByRole("combobox", { name: "Model" }));
  const offered = (await screen.findAllByRole("option")).map((o) => o.textContent);
  expect(offered).toEqual(["model-1 (OpenRouter)", "model-2 (OpenRouter)", "model-3 (OpenRouter)"]);
  await user.click(screen.getByRole("option", { name: "model-2 (OpenRouter)" }));
  await user.click(screen.getByRole("button", { name: "Use this model" }));
  await waitFor(() => expect(fake.modelDefaults.assistant_model).toEqual({ provider_id: added.id, model_name: "model-2" }));
});

test("while the models of a provider just added are read, the picker says it is loading (OpenAgenticFramework#704)", async () => {
  const fake = fakeAs("owner");
  const local = fake.addProvider({ kind: "ollama", name: "Local Ollama", base_url: "http://localhost:11434", status: "ok" }, null);
  fake.providersWithoutTools.add(local.id);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(/None of your providers has a model that can use tools/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Add another provider" }));
  await user.type(await screen.findByLabelText("Name"), "OpenRouter");
  await user.type(screen.getByLabelText("API key"), "sk-or-123");
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("GET", "/v1/models", async (req) => (await held, fake.answerUnheld(req)), Infinity);
  await user.click(screen.getByRole("button", { name: "Add provider" }));
  expect(await screen.findByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  expect(screen.queryByText(/None of your providers/)).toBeNull();
  // The shared loading line (spinner and words, a polite status).
  expect(await screen.findByText(/^Loading/)).toBeVisible();
  release();
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Model" })).toHaveTextContent("(OpenRouter)"));
});

test("a role without provider.manage is told to ask an admin and shown no form", async () => {
  const fake = fakeAs("builder");
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(/Ask a workspace admin to add an AI provider/)).toBeVisible();
  expect(screen.queryByLabelText("API key")).toBeNull();
  expect(fake.requestsTo("/v1/providers", "GET")).toHaveLength(0);
});

test("a refused key test keeps the form and says so", async () => {
  const fake = fakeAs("owner");
  fake.rejectedKeys.add("sk-bad");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.type(await screen.findByLabelText("Name"), "Bad key");
  await user.type(screen.getByLabelText("API key"), "sk-bad");
  await user.click(screen.getByRole("button", { name: "Add provider" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Bad key was saved, but its key test failed");
  expect(screen.queryByRole("heading", { name: "Choose the assistant's model" })).toBeNull();
});

for (const [lang, words] of [
  ["en", "This model can't use tools, so it can't build for you. Pick another."],
  ["es", "Este modelo no puede usar herramientas, así que no puede construir por ti. Elige otro."],
] as const) {
  test(`model_without_tools_is_refused_in_plain_words_in_en_and_es (${lang})`, async () => {
    await act(async () => {
      await i18n.changeLanguage(lang);
    });
    const fake = fakeAs("owner");
    fake.makeAssistantReady();
    fake.modelsWithoutTools.add("model-1");
    const user = userEvent.setup();
    await renderSignedIn(fake, () => <Home />);

    expect(await screen.findByText(words)).toBeVisible();
    expect(screen.getByText(new RegExp("model-1"))).toBeVisible();
    // The picker offers only models that can use tools, and choosing one makes the place ready.
    await user.click(screen.getByRole("button", { name: lang === "en" ? "Use this model" : "Usar este modelo" }));
    expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
    expect(fake.modelDefaults.assistant_model?.model_name).toBe("model-2");
  });
}

test("a role without provider.manage meets the plain refusal and no picker", async () => {
  const fake = fakeAs("viewer");
  fake.makeAssistantReady();
  fake.modelsWithoutTools.add("model-1");
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("This model can't use tools, so it can't build for you. Pick another.")).toBeVisible();
  expect(screen.getByText(/Ask a workspace admin to pick a model/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Use this model" })).toBeNull();
});

test("wizard_never_shows_a_sixth_question", async () => {
  const fake = readyFake();
  // A model that writes a sixth question although its tool refused to count one.
  fake.assistantIgnoresQuestionLimit = true;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);

  for (let i = 0; i < 5; i++) {
    expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[i])).toBeVisible();
    expect(counter()).toHaveTextContent(`Question ${i + 1} of at most 5`);
    await answer(user, `answer ${i + 1}`);
  }
  // Over after the fifth answer: the suggestion and the choice, and the sixth question nowhere.
  expect(await screen.findByRole("heading", { name: "Start an agent or a workflow" })).toBeVisible();
  expect(fake.turnsOf(fake.assistantConversations[0].id).some((t) => t.message.parts.some((p) => p.type === "text" && p.text === FAKE_ONBOARDING_QUESTIONS[5]))).toBe(true);
  expect(screen.queryByText(FAKE_ONBOARDING_QUESTIONS[5])).toBeNull();
  expect(counter()).toBeNull();
  expect(screen.queryByLabelText("Your answer")).toBeNull();
});

test("wizardView caps the questions at five and ends on the fifth answer", () => {
  const turn = (seq: number, role: "user" | "assistant", text: string): Turn => ({
    id: `atn_${seq}`,
    conversation_id: "asc_1",
    seq,
    run_id: "run_1",
    created_at: "2026-11-18T00:00:00Z",
    message: { role, parts: [{ type: "text", text }] },
  });
  const turns: Turn[] = [];
  for (let i = 1; i <= 6; i++) turns.push(turn(turns.length + 1, "assistant", `q${i}`), turn(turns.length + 2, "user", `a${i}`));
  const view = wizardView(turns, { completed: false, skipped: false });
  expect(view.questions).toBe(5);
  expect(view.shown.map((t) => (t.message.parts[0] as { text: string }).text)).toEqual(["q1", "a1", "q2", "a2", "q3", "a3", "q4", "a4", "q5", "a5"]);
  // Over for the questions, but not done until the profile says so.
  expect(view).toMatchObject({ finished: true, done: false, awaitingAnswer: false });
  // Four answered and a fifth question open: still going, waiting on the person.
  const open = wizardView(turns.slice(0, 9), { completed: false, skipped: false });
  expect(open).toMatchObject({ questions: 5, awaitingAnswer: true, finished: false, done: false });
  // Two messages in a row after the fifth question: the second is never shown as a sixth.
  const doubled = [...turns.slice(0, 9), turn(10, "assistant", "q6")];
  const capped = wizardView(doubled, { completed: false, skipped: false });
  expect(capped.questions).toBe(5);
  expect(capped.shown.map((t) => (t.message.parts[0] as { text: string }).text)).not.toContain("q6");
  expect(capped).toMatchObject({ awaitingAnswer: true, done: false });
  // A completed or skipped profile ends it whatever the turns say.
  expect(wizardView(turns.slice(0, 1), { completed: true, skipped: false }).done).toBe(true);
  expect(wizardView([], { completed: false, skipped: true }).done).toBe(true);
});

test("the wizard opens one onboarding conversation per arrival and picks an open one up", async () => {
  const fake = readyFake();
  const first = await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  // StrictMode mounts the wizard's effect twice: still one conversation.
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(1);
  first.unmount();

  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(1);
});

test("an onboarding conversation opened elsewhere is picked up, not doubled", async () => {
  const fake = readyFake();
  // Another tab, or an earlier visit, opened one.
  const open = fake.plantConversation({ mode: "onboarding", turns: [["assistant", "Asked elsewhere?"]] });
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("Asked elsewhere?")).toBeVisible();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(0);
  expect(fake.assistantConversations.map((c) => c.id)).toEqual([open.id]);
});

test("skip_goes_to_empty_agents", async () => {
  const fake = readyFake();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  const skip = await screen.findByRole("link", { name: "Skip for now" });
  expect(skip).toHaveAttribute("href", "/agents");
  expect(skip).toHaveAccessibleDescription(/Skips the questions and opens Agents/);
  await user.click(skip);
  await waitFor(() => expect(window.location.pathname).toBe("/agents"));
  expect(fake.onboardingProfile().skipped).toBe(true);
  expect(fake.requestsTo("/v1/assistant/profile", "PUT")[0].body).toEqual({ skipped: true, question_asked: false });
});

test("a refused skip stays on Home with the refusal", async () => {
  const fake = readyFake();
  fake.failNext("PUT", "/v1/assistant/profile", 422, "request.validation");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.click(await screen.findByRole("link", { name: "Skip for now" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(window.location.pathname).toBe("/");
  expect(fake.onboardingProfile().skipped).toBe(false);
});

test("after onboarding, New workflow opens the New workflow modal over Home", async () => {
  // Home v2: New workflow opens the modal in place (oaf-ui#121) rather than going to /workflows/build first.
  const fake = readyFake({ onboarded: true });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.click(await screen.findByRole("button", { name: "New workflow" }));
  expect(await screen.findByRole("dialog", { name: "New workflow" })).toBeVisible();
  expect(window.location.pathname).toBe("/");
  // Opening the modal starts nothing: the conversation waits for the sentence.
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toEqual([]);
});

test("after onboarding, New agent opens the New agent modal, whose assistant starts the builder from the description", async () => {
  // oaf-ui#112: Home's own chat showed none of the assistant's requests, so the conversation is had in
  // the builder. Redesign C4a: the builder no longer opens empty (OpenAgenticFramework#52); the modal
  // sends the name and the description as its first message.
  const fake = readyFake({ onboarded: true });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.click(await screen.findByRole("button", { name: "New agent" }));
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  // Nothing is opened until the person starts.
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toEqual([]);
  expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked();
  await user.type(within(dialog).getByRole("textbox", { name: /^Name/ }), "Order answers");
  await user.type(within(dialog).getByRole("textbox", { name: /^Short description/ }), "Answers order questions in Spanish.");
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/build\/./));
  const opened = fake.assistantConversations.filter((c) => c.mode === "build_agent");
  expect(opened).toHaveLength(1);
  expect(window.location.pathname).toBe(`/agents/build/${encodeURIComponent(opened[0].id)}`);
  expect(fake.requestsTo(`/v1/assistant/conversations/${opened[0].id}/messages`, "POST").map((r) => r.body)).toEqual([
    { text: "Build an agent called “Order answers”.\n\nAnswers order questions in Spanish." },
  ]);
  // And no answer box on Home: the conversation is had where its requests can be approved.
  expect(screen.queryByLabelText("Message the assistant")).toBeNull();
});

const REFUND = { kind: "agent" as const, title: "An agent that answers refund questions", request: "Build an agent that answers refund questions." };
const userTurns = (fake: FakeApi, conversationId: string) => fake.turnsOf(conversationId).filter((t) => t.message.role === "user");

test("onboarding ends with one suggestion made from the answers; Build this opens the New agent modal with it, sent only on start (OpenAgenticFramework#569)", async () => {
  const fake = readyFake();
  const user = userEvent.setup();
  const home = await renderSignedIn(fake, () => <Home />);
  const answers = ["I run a small online shop", "Not technical at all", "answering order and shipping questions in Spanish", "Email and Shopify", "Just me"];
  for (let i = 0; i < 5; i++) {
    expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[i])).toBeVisible();
    await answer(user, answers[i]);
  }
  // The wizard's own choice gives way to Home's once the profile is complete: wait for the shown one.
  expect(await screen.findByRole("heading", { name: "Here's something to build first" })).toBeVisible();
  const card = screen.getByTestId("onboarding-suggestion");
  // It names something the person said; the generic choice stays below it.
  expect(within(card).getByText(/order and shipping questions in Spanish/, { selector: "p.font-medium" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Start an agent or a workflow" })).toBeVisible();
  expect(screen.getByRole("button", { name: "New agent" })).toBeEnabled();

  const { title, request } = fake.onboardingProfile().suggestion!;
  await user.click(within(card).getByRole("button", { name: "Build this" }));
  // The New agent modal, carrying the suggestion: a short name from its title (oaf-ui#141, A14), never the
  // whole sentence, and its request as the description.
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  expect(title).toBe("An agent that helps with answering order and shipping questions in Spanish");
  expect(within(dialog).getByRole("textbox", { name: /^Name/ })).toHaveValue("Agent: answering order and shipping");
  expect(within(dialog).getByRole("textbox", { name: /^Short description/ })).toHaveValue(request);
  expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked();
  // Nothing sent on the person's behalf until they start, and still offered.
  expect(fake.assistantConversations.filter((c) => c.mode === "build_agent")).toEqual([]);
  expect(fake.onboardingProfile().suggestion).not.toBeNull();

  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/build\/./));
  const opened = fake.assistantConversations.filter((c) => c.mode === "build_agent");
  expect(opened).toHaveLength(1);
  expect(window.location.pathname).toBe(`/agents/build/${encodeURIComponent(opened[0].id)}`);
  const sent = fake.requestsTo(`/v1/assistant/conversations/${opened[0].id}/messages`, "POST").map((r) => (r.body as { text: string }).text);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain(request);
  // Started: the suggestion is built, so Home no longer offers it.
  await waitFor(() => expect(fake.onboardingProfile().suggestion).toBeNull());
  home.unmount();
}, 30_000);

test("a workflow suggestion opens the workflow builder with its request prefilled, not sent", async () => {
  const fake = readyFake({ onboarded: true });
  fake.enableWorkflowAssistant();
  fake.onboardingProfile().suggestion = { kind: "workflow", title: "A workflow that sorts new support mail", request: "Build a workflow that sorts new support mail by topic." };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.click(await screen.findByRole("button", { name: "Build this" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/./));
  const opened = fake.assistantConversations.filter((c) => c.mode === "build_workflow");
  expect(opened).toHaveLength(1);
  expect(userTurns(fake, opened[0].id)).toHaveLength(0);
});

test("Build this then Cancel keeps the suggestion offered, and opens nothing", async () => {
  const fake = readyFake({ onboarded: true });
  fake.onboardingProfile().suggestion = { ...REFUND };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.click(await screen.findByRole("button", { name: "Build this" }));
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(window.location.pathname).toBe("/");
  expect(screen.getByRole("button", { name: "Build this" })).toBeVisible();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toEqual([]);
  expect(fake.onboardingProfile().suggestion).not.toBeNull();
  expect(screen.queryByRole("link", { name: /^Continue building Answer refund questions$/ })).toBeNull();
});

test("a suggestion is shown first, with an open build's Continue in the drafts", async () => {
  const fake = readyFake({ onboarded: true });
  fake.onboardingProfile().suggestion = { ...REFUND };
  const { conversation } = await builtAgent(fake, "Answer refund questions");
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("button", { name: "Build this" })).toBeVisible();
  expect(await screen.findByRole("link", { name: /^Continue building Answer refund questions$/ })).toHaveAttribute("href", `/agents/build/${encodeURIComponent(conversation.id)}`);
});

test("Dismiss clears the suggestion and leaves the generic choice", async () => {
  const fake = readyFake({ onboarded: true });
  fake.onboardingProfile().suggestion = { ...REFUND };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.click(await screen.findByRole("button", { name: "Dismiss" }));
  expect(await screen.findByRole("heading", { name: "Start an agent or a workflow" })).toBeVisible();
  expect(screen.queryByTestId("onboarding-suggestion")).toBeNull();
  expect(fake.onboardingProfile().suggestion).toBeNull();
  expect(fake.requestsTo("/v1/assistant/profile", "PUT").map((r) => r.body)).toEqual([{ question_asked: false, suggestion: null }]);
});

test("no suggestion (none made, or a run that failed after the save) shows the generic choice alone", async () => {
  const fake = readyFake();
  fake.onboardingSuggests = false;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  for (let i = 0; i < 5; i++) {
    expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[i])).toBeVisible();
    await answer(user, `answer ${i + 1}`);
  }
  expect(await screen.findByRole("heading", { name: "Start an agent or a workflow" })).toBeVisible();
  expect(screen.queryByTestId("onboarding-suggestion")).toBeNull();
  expect(screen.getByRole("button", { name: "New agent" })).toBeEnabled();
}, 20_000);

test("a refused start from Build this is shown in the modal and the generic choice keeps working", async () => {
  const fake = readyFake({ onboarded: true });
  fake.onboardingProfile().suggestion = { ...REFUND };
  fake.failNext("POST", "/v1/assistant/conversations", 409, "assistant.needs_provider");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.click(await screen.findByRole("button", { name: "Build this" }));
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  // Inline in the modal, which stays open with what was written.
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(window.location.pathname).toBe("/");
  expect(within(dialog).getByRole("textbox", { name: /^Name/ })).toHaveValue("Agent: refund questions");
  expect(fake.onboardingProfile().suggestion).not.toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("button", { name: "New agent" })).toBeEnabled();
});

test("a suggestion the person may not build is not offered", async () => {
  const fake = readyFake({ role: "viewer", onboarded: true });
  fake.onboardingProfile().suggestion = { kind: "agent", title: "An agent that answers refund questions", request: "Build an agent." };
  await renderSignedIn(fake, () => <Home />);
  // A viewer may build neither kind: "Welcome back", and no suggestion.
  expect(await screen.findByRole("heading", { name: "Welcome back", level: 1 })).toBeVisible();
  expect(screen.queryByTestId("onboarding-suggestion")).toBeNull();
});

/** A `build_agent` conversation of the person's whose assistant created an agent, as the builder leaves it. */
async function builtAgent(fake: FakeApi, sentence: string) {
  fake.enableAgentAssistant();
  const send = async (path: string, body: unknown) =>
    (await fake.fetch(`${fake.baseUrl}${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${fake.mintToken()}`, "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(body) })).json();
  const conversation = (await send("/v1/assistant/conversations", { mode: "build_agent" })) as { id: string };
  await send(`/v1/assistant/conversations/${conversation.id}/messages`, { text: sentence });
  const agent = fake.agents.find((a) => a.id === fake.agentAssistant.agentOf(conversation.id))!;
  return { conversation, agent };
}

/** Nothing waits on a person: every open request is answered. */
const answerAll = (fake: FakeApi) => {
  for (const action of fake.pendingActions) Object.assign(action, { status: "approved" });
};

test("an open build with an unpublished draft leads back to the agent builder, not to a chat without its requests", async () => {
  const fake = readyFake({ onboarded: true });
  const { conversation } = await builtAgent(fake, "Answer refund questions");
  answerAll(fake); // the draft alone is what is in progress
  fake.plantConversation({ turns: [["user", "Reply with the single word ready"], ["assistant", "ready"]] }); // newer, and nothing to continue
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  const link = await screen.findByRole("link", { name: /^Continue building Answer refund questions$/ });
  expect(link).toHaveAttribute("href", `/agents/build/${encodeURIComponent(conversation.id)}`);
  expect(screen.queryByLabelText("Message the assistant")).toBeNull();
  // Home v2: the draft is a row under Drafts, named; something new is the start beside it.
  expect(within(screen.getByTestId("home-since")).getByText("Answer refund questions, half built")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "New agent" }));
  expect(await screen.findByRole("dialog", { name: "New agent" })).toBeVisible();
});

test("many open conversations cost Home one read of the builds (OpenAgenticFramework#664)", async () => {
  const fake = readyFake({ onboarded: true });
  const { conversation, agent } = await builtAgent(fake, "Answer refund questions");
  answerAll(fake);
  for (let n = 0; n < 60; n++) fake.plantConversation({ turns: [["user", "Reply with the single word ready"], ["assistant", "ready"]] });
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("link", { name: /^Continue building Answer refund questions$/ })).toHaveAttribute("href", `/agents/build/${encodeURIComponent(conversation.id)}`);
  // One read for the place, whatever is open: no list, changes, request or agent read per conversation.
  // (Home v2 reads the open Needs you items once, as a list, for "Since your last visit".)
  expect(fake.requestsTo("/v1/assistant/builds", "GET")).toHaveLength(1);
  expect(fake.requestsTo("/v1/pending-actions", "GET")).toHaveLength(1);
  for (const path of ["/v1/assistant/conversations", "/v1/assistant/changes", `/v1/agents/${agent.id}`]) expect(fake.requestsTo(path, "GET")).toHaveLength(0);
});

test("a build that created nothing and waits on an open request is offered", async () => {
  const fake = readyFake({ onboarded: true });
  const { conversationId } = fake.plantAssistantRun({ action: {} });
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("link", { name: "Continue" })).toHaveAttribute("href", `/agents/build/${encodeURIComponent(conversationId)}`);
});

test("a build that created nothing and waits on the person's answer is offered", async () => {
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ turns: [["user", "Build me a helper"], ["assistant", "Which inbox should it read?"]] });
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("link", { name: "Continue" })).toHaveAttribute("href", `/agents/build/${encodeURIComponent(conversation.id)}`);
  expect(screen.getByText("A build waiting for your answer")).toBeVisible();
});

/**
 * Home v2 (the approved mockup) draws a draft as one row with one action, Continue. Discard and "Build
 * something new" are no longer on Home: New agent and New workflow are always beside the list, and Discard
 * is an open question for the user (it was only on Home).
 */
test("a build in progress is a Drafts row with Continue, and Home offers no Discard", async () => {
  const fake = readyFake({ onboarded: true });
  const { conversation } = await builtAgent(fake, "Answer refund questions");
  answerAll(fake);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("link", { name: /^Continue building Answer refund questions$/ })).toHaveAttribute("href", `/agents/build/${encodeURIComponent(conversation.id)}`);
  expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Build something new" })).toBeNull();
});

/**
 * `assistant.converse` is `min_role="viewer"` in the kernel's registry, so every built-in role has
 * it; a role grant that gives `assistant.read` without it is the reachable case. Continue is not a write
 * (reading a conversation is `assistant.read`), but Home's Drafts are for people who may build, and
 * building needs `assistant.converse`: such a role reads "Welcome back" and the list, with no Drafts.
 */
test("a role that may read but not converse is offered nothing to build and no Drafts", async () => {
  const fake = readyFake({ onboarded: true });
  await builtAgent(fake, "Answer refund questions");
  answerAll(fake);
  fake.on("GET", "/v1/roles", () => new Response(JSON.stringify([{ role: "owner", actions: ["provider.read", "assistant.read", "agent.edit"] }]), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("heading", { name: "Welcome back", level: 1 })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New agent" })).toBeNull();
  expect(screen.queryByRole("link", { name: /^Continue/ })).toBeNull();
  expect(fake.requestsTo("/v1/assistant/builds", "GET")).toHaveLength(0);
});

test("a chat that created nothing, a published build and a deleted draft are not offered (OpenAgenticFramework#664)", async () => {
  const fake = readyFake({ onboarded: true });
  fake.plantConversation({ turns: [["user", "Reply with the single word ready"], ["assistant", "ready"]] });
  const published = await builtAgent(fake, "Answer refund questions");
  fake.publishDraft(published.agent.id);
  const deleted = await builtAgent(fake, "Sort support mail");
  fake.agents.splice(fake.agents.indexOf(deleted.agent), 1);
  answerAll(fake);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("heading", { name: "Start an agent or a workflow" })).toBeVisible();
  expect(screen.queryByRole("link", { name: /^Continue/ })).toBeNull();
  expect(screen.queryByText(/half built/)).toBeNull();
  // The control: every one of them is still an open conversation.
  expect(fake.assistantConversations.filter((c) => c.state === "open")).toHaveLength(3);
});

test("the onboarding wizard shows the person's answer as its text, not the stored input envelope", async () => {
  const fake = readyFake();
  fake.plantConversation({
    mode: "onboarding",
    turns: [
      ["assistant", "What kind of work do you want help with?"],
      ["user", '{"kind": "message", "text": "Business or operations. Invoices, mostly."}'],
      ["assistant", "Which tools does your team use?"],
    ],
  });
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("Business or operations. Invoices, mostly.")).toBeVisible();
  expect(screen.queryByText(/"kind"/)).toBeNull();
  expect(counter()).toHaveTextContent("Question 2 of at most 5");
});

test("messageText unwraps only the message envelope", () => {
  expect(messageText('{"kind": "message", "text": "Hola"}')).toBe("Hola");
  expect(messageText('  {"kind":"message","text":"a\\nb"}\n')).toBe("a\nb");
  // Anything else is what the person typed, shown as it is.
  for (const typed of ['{"kind": "other", "text": "x"}', '{"text": "x"}', '{"kind": "message", "text": 3}', "{not json}", "[1]", "plain words", '["kind"]'])
    expect(messageText(typed)).toBe(typed);
});

test("messageText drops the run input a conversation's first message is stored behind", () => {
  // oaf-ui#116: `{"mode": …}{"kind": "message", …}`, as the workflow and agent builders' first turn.
  expect(messageText('{"mode": "build_workflow", "model": {"id": "m"}, "target_id": null}{"kind": "message", "text": "When a webhook fires"}')).toBe("When a webhook fires");
  expect(messageText('{"mode":"build_agent","target_id":null}\n{"kind":"message","text":"a } { b"}')).toBe("a } { b");
  // Anything that is not exactly run input and message envelopes is what the person typed.
  for (const typed of ['{"mode": "build_agent"}', '{"a": 1}{"kind": "message", "text": "x"}', '{"mode": "x"} and {"kind": "message", "text": "x"}', '{"mode": "x"}{"kind": "message", "text": "x"', '{"mode": "x"}}{'])
    expect(messageText(typed)).toBe(typed);
});

test("a role without agent.edit is not offered New agent", async () => {
  const fake = readyFake({ role: "viewer", onboarded: true });
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(/Your role can't build agents/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "New agent" })).toBeNull();
  expect(screen.queryByRole("button", { name: "New workflow" })).toBeNull();
});

for (const [level, open] of [
  ["technical", true],
  ["non-technical", false],
  [null, false],
] as const) {
  test(`technical_level_switches_default_views (${level ?? "unset"})`, async () => {
    const fake = readyFake({ onboarded: true, technical: level ?? undefined });
    fake.enableAgentAssistant();
    // A build whose run created an agent: its steps are the builder log's (OpenAgenticFramework#600).
    const token = fake.mintToken();
    const post = async (path: string, body: unknown) =>
      (await (await fake.fetch(`${fake.baseUrl}${path}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) })).json()) as { id: string };
    const conversation = await post("/v1/assistant/conversations", { mode: "build_agent" });
    await post(`/v1/assistant/conversations/${conversation.id}/messages`, { text: "Build me a helper" });
    // Through the signed-in routes, which give every page the profile's technical level; the
    // conversation is read in the agent builder (oaf-ui#112).
    await renderSignedIn(fake, () => <ShellRoutes path={`/agents/build/${conversation.id}`} />);

    // The builder reads more than this conversation as it mounts (the workspace's assistant
    // settings among them), so the first render can take longer than the default second on a
    // loaded runner.
    // The steps are in the builder's Steps tab, opened from its last-step line (redesign C4b, oaf-ui#101).
    fireEvent.click(await screen.findByTestId("builder-last-step", {}, { timeout: 10_000 }));
    await waitFor(() => expect(document.querySelector('[data-testid="builder-log-line"][data-tool="agents.create"]')).not.toBeNull(), { timeout: 10_000 });
    const step = document.querySelector<HTMLElement>('[data-testid="builder-log-line"][data-tool="agents.create"]')!;
    expect(step.querySelector("span")).toHaveTextContent("Created the agent");
    // Words in both views, never the tool id; the technical view opens the raw call by default.
    expect(step).not.toHaveTextContent("agents.create");
    const toggle = within(step).getByRole("button");
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", String(open)));
    // The detail is the call: the request that was made and what came back (oaf-ui#57). No event on
    // the stream names the operation, so the path is what identifies it.
    const shown = /"path": "\/v1\/agents"/;
    if (open) expect(within(step).getByText(shown)).toBeVisible();
    else expect(within(step).queryByText(shown)).toBeNull();
  }, 15_000);
}

test("somebody else's conversation is read without an answer box, as an admin may", async () => {
  const fake = readyFake({ role: "admin" });
  const theirs = fake.plantConversation({ userId: "usr_2", turns: [["user", "Private question"], ["assistant", "Private answer"]] });
  await renderSignedIn(fake, () => <AssistantChat conversation={theirs} />);
  expect(await screen.findByText("Private answer")).toBeVisible();
  const line = screen.getByText(/You're reading someone else's conversation/);
  expect(line).toBeVisible();
  // The blocked look (feedback states, blocked B): the lock in the blocked tone beside the words.
  expect(line.querySelector("[data-lock]")).toHaveClass("text-blocked");
  expect(screen.queryByLabelText("Message the assistant")).toBeNull();
});

const RAW_CALL = '{"connection_kind":"public_https_address","cursor":"0","effect":"read","limit":10,"q":"hacker news api","source":"built_in"}';

test("a reply that is only a tool call's arguments is a line that says so, its JSON behind Show details, not the assistant's words (oaf-ui#379)", async () => {
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ turns: [["user", "Find a news API"], ["assistant", RAW_CALL], ["assistant", "I found one."]] });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  expect(await screen.findByText("I found one.")).toBeVisible();
  // Never drawn as a reply: the one answer is the real one.
  expect(screen.getAllByTestId("assistant-answer")).toHaveLength(1);
  expect(screen.queryByText(/hacker news api/)).toBeNull();
  // Not a step either: nothing ran. Its own words, closed, with the arguments one click away.
  expect(screen.queryByTestId("assistant-tool-call")).toBeNull();
  const line = screen.getByTestId("assistant-raw-request");
  expect(line).toHaveTextContent("The assistant wrote a request instead of answering");
  await user.click(within(line).getByRole("button", { name: /Show details/ }));
  expect(within(line).getByText(/"q": "hacker news api"/)).toBeVisible();
  // An answer follows, so nothing is missing.
  expect(screen.queryByTestId("assistant-no-reply")).toBeNull();
});

test("a turn that ends on such a request says the assistant did not reply, and Retry sends the last message again (oaf-ui#379)", async () => {
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ turns: [["user", "Find a news API"], ["assistant", RAW_CALL]] });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  const none = await screen.findByTestId("assistant-no-reply");
  expect(none).toHaveTextContent("The assistant did not reply");
  expect(screen.getByTestId("conversation-status")).toHaveTextContent("The assistant did not reply");
  // The wait is over: no working line, no answer drawn.
  expect(screen.queryByText("The assistant is working")).toBeNull();
  expect(screen.queryByTestId("assistant-answer")).toBeNull();
  expect(screen.getByTestId("assistant-raw-request")).toBeVisible();
  const path = `/v1/assistant/conversations/${conversation.id}/messages`;
  expect(fake.requestsTo(path, "POST")).toHaveLength(0);
  await user.click(within(none).getByRole("button", { name: "Retry" }));
  // The person's own last message, again, in this conversation; the line gives way to the reply due.
  await waitFor(() => expect(fake.requestsTo(path, "POST")).toHaveLength(1));
  expect(fake.requestsTo(path, "POST")[0].body).toEqual({ text: "Find a news API" });
  await waitFor(() => expect(screen.queryByTestId("assistant-no-reply")).toBeNull());
  // The button went with the line: focus is in the message box, never the page's body.
  await waitFor(() => expect(screen.getByLabelText("Message the assistant")).toHaveFocus());
  // And the status region is cleared with the line.
  expect(screen.getByTestId("conversation-status")).toBeEmptyDOMElement();
});

test("no Retry when the last thing the person did was an approval (oaf-ui#379)", async () => {
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ turns: [["user", "Find a news API"], ["user", '{"approved_action_id":"pa_gone"}'], ["assistant", RAW_CALL]] });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  const none = await screen.findByTestId("assistant-no-reply");
  expect(within(none).queryByRole("button", { name: "Retry" })).toBeNull();
});

test("a conversation that has ended offers no Retry line: its own ended state says so (oaf-ui#379)", async () => {
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ state: "closed", turns: [["user", "Find a news API"], ["assistant", RAW_CALL]] });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  expect(await screen.findByTestId("assistant-raw-request")).toBeVisible();
  expect(screen.getByText("This conversation has ended.")).toBeVisible();
  expect(screen.queryByTestId("assistant-no-reply")).toBeNull();
});

test("a builder shows the request the assistant wrote, with no step log line for it, and says it did not reply (oaf-ui#379)", async () => {
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ turns: [["user", "Find a news API"], ["assistant", RAW_CALL]] });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} onShowSteps={() => undefined} built={null} />);
  expect(await screen.findByTestId("assistant-raw-request")).toHaveTextContent("The assistant wrote a request instead of answering");
  expect(screen.getByTestId("assistant-no-reply")).toBeVisible();
  expect(screen.queryByTestId("assistant-steps")).toBeNull();
  expect(screen.queryByText(/hacker news api/)).toBeNull();
});

test("the request line and the no-reply line are in Spanish for a person who reads Spanish (oaf-ui#379)", async () => {
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ turns: [["user", "Busca una API de noticias"], ["assistant", RAW_CALL]] });
  await act(async () => {
    await i18n.changeLanguage("es");
  });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  expect(await screen.findByText("El asistente escribió una petición en vez de responder")).toBeVisible();
  expect(within(screen.getByTestId("assistant-no-reply")).getByText("El asistente no respondió")).toBeVisible();
  expect(screen.getByTestId("conversation-status")).toHaveTextContent("El asistente no respondió");
  expect(screen.getByRole("button", { name: "Reintentar" })).toBeVisible();
  expect(screen.getByRole("button", { name: /Mostrar detalles/ })).toBeVisible();
});

test("a reply that is only a tool call's arguments ends the wait: no working line when it is the last thing (oaf-ui#379)", async () => {
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ turns: [["user", "Find a news API"], ["assistant", RAW_CALL]] });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  expect(await screen.findByTestId("assistant-raw-request")).toBeVisible();
  expect(screen.queryByText("The assistant is working")).toBeNull();
  // The builders' busy panel reads the same rule.
  const turn = (seq: number, role: "user" | "assistant", text: string) => ({ seq, message: { role, parts: [{ type: "text", text }] } }) as Turn;
  expect(awaitsAnswer([turn(1, "user", "Find a news API"), turn(2, "assistant", RAW_CALL)], undefined)).toBe(false);
  expect(awaitsAnswer([turn(1, "user", "Find a news API")], undefined)).toBe(true);
});

test("a real tool call with the same arguments written as text is one step line and no request line (oaf-ui#379)", async () => {
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({
    turns: [
      ["user", "Find a news API"],
      ["assistant", [{ type: "text", text: RAW_CALL }, { type: "tool_call", id: "call_1", name: "tools.find", arguments: JSON.parse(RAW_CALL) }] as Turn["message"]["parts"]],
      ["assistant", "I found one."],
    ],
  });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  expect(await screen.findByText("I found one.")).toBeVisible();
  expect(screen.getAllByTestId("assistant-tool-call")).toHaveLength(1);
  expect(screen.queryByTestId("assistant-raw-request")).toBeNull();
  expect(screen.getAllByTestId("assistant-answer")).toHaveLength(1);
});

test("only a whole reply of JSON objects is a call's arguments: prose around it, a fenced block and a person's JSON stay words", () => {
  const turn = (role: "user" | "assistant", text: string) => ({ seq: 1, message: { role, parts: [{ type: "text", text }] } }) as Turn;
  expect(rawCallOf(turn("assistant", RAW_CALL))).toEqual([JSON.parse(RAW_CALL)]);
  expect(rawCallOf(turn("assistant", ` ${RAW_CALL}\n${RAW_CALL} `))).toHaveLength(2);
  expect(textOf(turn("assistant", RAW_CALL))).toBe("");
  for (const said of [`I will search: ${RAW_CALL}`, "```json\n" + RAW_CALL + "\n```", "{not json}", "[1, 2]", "Done."]) {
    expect(rawCallOf(turn("assistant", said))).toBeNull();
    expect(textOf(turn("assistant", said))).toBe(said);
  }
  // A person's own JSON is shown as typed.
  expect(rawCallOf(turn("user", RAW_CALL))).toBeNull();
  expect(textOf(turn("user", RAW_CALL))).toBe(RAW_CALL);
});

test("an onboarding reply that is only a tool call's arguments is not one of the questions (oaf-ui#379)", () => {
  const turn = (seq: number, role: "user" | "assistant", text: string) => ({ seq, message: { role, parts: [{ type: "text", text }] } }) as Turn;
  const view = wizardView([turn(1, "assistant", RAW_CALL), turn(2, "assistant", "What do you do?")], { completed: false, skipped: false });
  expect(view.questions).toBe(1);
  expect(view.shown.map((t) => textOf(t))).toEqual(["What do you do?"]);
});

test("the wizard reads a JSON-only last reply as the end of the turn: the chat's no-reply line, and Retry sends the last answer again (oaf-ui#379)", async () => {
  CONVERSATION_WAIT.pollMs = 50;
  const fake = readyFake();
  const open = fake.plantConversation({ mode: "onboarding", turns: [["assistant", "What do you do?"], ["user", "I run a shop"], ["assistant", RAW_CALL]] });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  const none = await screen.findByTestId("assistant-no-reply");
  expect(none).toHaveTextContent("The assistant did not reply");
  expect(screen.getByTestId("wizard-status")).toHaveTextContent("The assistant did not reply");
  // Not waiting, not slow, and the JSON is not a question.
  expect(screen.queryByText("The assistant is working")).toBeNull();
  expect(screen.queryByText(/hacker news api/)).toBeNull();
  expect(screen.getByText("Question 1 of at most 5")).toBeVisible();
  const path = `/v1/assistant/conversations/${open.id}/messages`;
  expect(fake.requestsTo(path, "POST")).toHaveLength(0);
  await user.click(within(none).getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(fake.requestsTo(path, "POST")).toHaveLength(1));
  expect(fake.requestsTo(path, "POST")[0].body).toEqual({ text: "I run a shop" });
  await waitFor(() => expect(screen.queryByTestId("assistant-no-reply")).toBeNull());
  // The line went with the button: focus is in the conversation, never the page's body.
  await waitFor(() => expect(screen.getByRole("list", { name: "Conversation with the assistant" })).toHaveFocus());
});

test("a wizard whose first reply is only JSON has nothing to retry, so it offers Start again (oaf-ui#379)", async () => {
  const fake = readyFake();
  fake.plantConversation({ mode: "onboarding", turns: [["assistant", RAW_CALL]] });
  await renderSignedIn(fake, () => <Home />);
  const none = await screen.findByTestId("assistant-no-reply");
  expect(within(none).queryByRole("button", { name: "Retry" })).toBeNull();
  expect(within(none).getByRole("button", { name: "Start again" })).toBeVisible();
});

test("a question followed by JSON is still a question waiting: no no-reply line (oaf-ui#379)", async () => {
  const fake = readyFake();
  fake.plantConversation({ mode: "onboarding", turns: [["assistant", "What do you do?"], ["assistant", RAW_CALL]] });
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("What do you do?")).toBeVisible();
  expect(screen.queryByTestId("assistant-no-reply")).toBeNull();
  const turn = (seq: number, role: "user" | "assistant", text: string) => ({ seq, message: { role, parts: [{ type: "text", text }] } }) as Turn;
  const none = { completed: false, skipped: false };
  expect(wizardView([turn(1, "assistant", "Q1"), turn(2, "user", "A1"), turn(3, "assistant", RAW_CALL)], none).noReply).toBe(true);
  expect(wizardView([turn(1, "assistant", "Q1"), turn(2, "assistant", RAW_CALL)], none).noReply).toBe(false);
  expect(wizardView([turn(1, "assistant", "Q1"), turn(2, "user", "A1")], none).noReply).toBe(false);
});

test("a closed conversation says so and offers a new one", async () => {
  const fake = readyFake({ onboarded: true });
  const closed = fake.plantConversation({ state: "closed", turns: [["user", "Hi"]] });
  let asked = 0;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AssistantChat conversation={closed} onNew={() => (asked += 1)} />);
  expect(await screen.findByText("This conversation has ended.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Start a new conversation" }));
  expect(asked).toBe(1);
});

test("a conversation whose run fails while the assistant is working says it stopped and why (oaf-api#599)", async () => {
  CONVERSATION_WAIT.pollMs = 50;
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ turns: [["user", "Build me an agent"]] });
  let asked = 0;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AssistantChat conversation={{ ...conversation }} onNew={() => (asked += 1)} />);
  expect(await screen.findByText("The assistant is working")).toBeVisible();
  // The run fails at its claim; the service's run-end job closes the conversation.
  fake.assistantRunFails(conversation.id, "platform.unavailable");
  expect(await screen.findByText("The assistant stopped before it could finish.")).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("The service is not available right now. Try again shortly.");
  expect(screen.queryByText("The assistant is working")).toBeNull();
  expect(screen.queryByLabelText("Message the assistant")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Start a new conversation" }));
  expect(asked).toBe(1);
});

test("an onboarding run that fails with an error this build cannot name says to choose Start again, not Try again", async () => {
  CONVERSATION_WAIT.pollMs = 50;
  const fake = readyFake();
  const stuck = fake.plantConversation({ mode: "onboarding" });
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("The assistant is working")).toBeVisible();
  fake.assistantRunFails(stuck.id, "made.up_failure");
  expect(await screen.findByText("The assistant stopped before it could finish.")).toBeVisible();
  expect(screen.getByTestId("unknown-error-next")).toHaveTextContent(/^Choose Start again\./);
  expect(screen.getByRole("button", { name: "Start again" })).toBeVisible();
});

test("an onboarding run that fails before its first question offers to start again (oaf-api#599)", async () => {
  CONVERSATION_WAIT.pollMs = 50;
  const fake = readyFake();
  const stuck = fake.plantConversation({ mode: "onboarding" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  // The one working look (feedback states, working A): the gerund with dots, never "thinking…".
  expect(await screen.findByText("The assistant is working")).toBeVisible();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(0);
  fake.assistantRunFails(stuck.id, "platform.unavailable");
  expect(await screen.findByText("The assistant stopped before it could finish.")).toBeVisible();
  expect(screen.queryByText("The assistant is working")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Start again" }));
  // A new onboarding conversation, whose run asks its first question.
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(1);
  expect(screen.queryByText("The assistant stopped before it could finish.")).toBeNull();
});

test("an installation with no oaf/assistant package says so instead of running the wizard (glue#725)", async () => {
  const fake = readyFake();
  // What a release pinning no platform root leaves behind: neither platform package is stored, so
  // every assistant run is refused `platform.unavailable` before an engine is assigned.
  fake.connections.packages.length = 0;
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("The assistant isn't part of this version")).toBeVisible();
  expect(screen.getByText(/Nothing is wrong with your installation and there is nothing to retry/)).toBeVisible();
  // The wizard never ran, so no conversation was started and no retry is offered for something
  // that cannot succeed.
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(0);
  expect(screen.queryByText("Let's get you started")).toBeNull();
  expect(screen.queryByRole("button", { name: "Start again" })).toBeNull();
  expect(screen.queryByText("The service is not available right now. Try again shortly.")).toBeNull();
  // And the way forward the wizard already had is still here.
  expect(screen.getByRole("link", { name: "Skip for now" })).toBeVisible();
});

test("a package list that cannot be read leaves the wizard alone, never claims the version lacks it (glue#725)", async () => {
  CONVERSATION_WAIT.pollMs = 50;
  const fake = readyFake();
  fake.connections.packages.length = 0; // so an `absent` reading would be the tempting one
  const real = fake.fetch;
  // A refused read says nothing about this installation. This is the control that separates
  // "not installed" from "I could not look": without it a 503 here would print a permanent verdict.
  (fake as unknown as { fetch: typeof real }).fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(typeof input === "string" ? input : input instanceof URL ? input.href : input.url).includes("/v1/extension-packages")) {
      return new Response(JSON.stringify({ error: { code: "platform.unavailable", message: "no" } }), { status: 503, headers: { "content-type": "application/json" } });
    }
    return real(input, init);
  };
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  expect(screen.queryByText("The assistant isn't part of this version")).toBeNull();
});

test("a run that ends after the fifth answer finishes the wizard, never says it stopped (oaf-api#599)", async () => {
  CONVERSATION_WAIT.pollMs = 50;
  const fake = readyFake();
  fake.onboardingSaveAfterReads = 10_000; // the profile save has not landed yet
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  for (const [i, question] of FAKE_ONBOARDING_QUESTIONS.slice(0, 5).entries()) {
    expect(await screen.findByText(question)).toBeVisible();
    await answer(user, `answer ${i + 1}`);
  }
  expect(await screen.findByText("Saving your answers…")).toBeVisible();
  const [onboarding] = fake.assistantConversations.filter((c) => c.mode === "onboarding");
  // The run ends (a successful end closes the conversation too) before any profile save.
  const reads = () => fake.requestsTo(`/v1/assistant/conversations/${onboarding.id}`, "GET").length;
  const readsBefore = reads();
  fake.assistantRunFails(onboarding.id, "platform.unavailable");
  // The page reads the conversation once more and learns the run ended. Waited for, not slept for: the count
  // before the end already passed a "more than none" check, and a loaded machine's poll can come late.
  await waitFor(() => expect(reads()).toBeGreaterThan(readsBefore), { timeout: 5_000 });
  // Then, for a moment, it still never says it stopped (a check that nothing happens, so a fixed wait).
  await new Promise((r) => setTimeout(r, 300));
  expect(screen.queryByText("The assistant stopped before it could finish.")).toBeNull();
  expect(screen.queryByRole("button", { name: "Start again" })).toBeNull();
});

test("the stopped message is in Spanish too", async () => {
  await act(async () => {
    await i18n.changeLanguage("es");
  });
  const fake = readyFake({ onboarded: true });
  const conversation = fake.plantConversation({ turns: [["user", "Hola"]] });
  fake.assistantRunFails(conversation.id, "platform.unavailable");
  await renderSignedIn(fake, () => <AssistantChat conversation={{ ...conversation, state: "open" }} onNew={() => undefined} />);
  expect(await screen.findByText("El asistente se detuvo antes de terminar.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Iniciar una conversación nueva" })).toBeVisible();
});

test("a role without assistant.read reads Welcome back and its list, and nothing of M15", async () => {
  // Home v2: the no-permission state (mockup "no-permission") replaces the teaching empty state.
  const fake = fakeAs("viewer");
  fake.on("GET", "/v1/roles", () => new Response(JSON.stringify([{ role: "viewer", actions: ["provider.read"] }]), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("heading", { name: "Welcome back", level: 1 })).toBeVisible();
  expect(screen.getByText(/Your role can't build agents/)).toBeVisible();
  expect(screen.getByRole("heading", { name: "Since your last visit" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New agent" })).toBeNull();
  expect(screen.queryByRole("button", { name: "New workflow" })).toBeNull();
  expect(fake.requests.filter((r) => r.path.startsWith("/v1/assistant/"))).toHaveLength(0);
});

test("an accepted answer is read back before the answer box opens again", async () => {
  const fake = readyFake();
  // The service accepts the message before the run has stored it: two reads see nothing new.
  fake.assistantLagReads = 2;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  await answer(user, "I run a bakery");
  // Accepted, not yet stored: the box stays closed and the turns are read again.
  await waitFor(() => expect(screen.getByLabelText("Your answer")).toBeDisabled());
  expect(screen.queryByText("I run a bakery")).toBeNull();
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[1], undefined, { timeout: 6000 })).toBeVisible();
  expect(screen.getByText("I run a bakery")).toBeVisible();
  expect(screen.getByLabelText("Your answer")).toBeEnabled();
  expect(fake.requestsTo(`/v1/assistant/conversations/${fake.assistantConversations[0].id}/turns`).length).toBeGreaterThanOrEqual(3);
});

test("after the fifth answer the wizard waits for the profile to be saved", async () => {
  const fake = readyFake();
  fake.onboardingSaveAfterReads = 2;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  for (let i = 0; i < 5; i++) {
    expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[i])).toBeVisible();
    await answer(user, `answer ${i + 1}`);
  }
  expect(await screen.findByText("Saving your answers…")).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Start an agent or a workflow" })).toBeNull();
  // The late save carries the suggestion, and it is shown with the choice below it.
  expect(await screen.findByRole("heading", { name: "Start an agent or a workflow" }, { timeout: 8000 })).toBeVisible();
  expect(screen.getByRole("button", { name: "Build this" })).toBeEnabled();
  expect(fake.onboardingProfile().completed).toBe(true);
  expect(screen.queryByText(/weren't saved yet/)).toBeNull();
}, 20_000);

test("a profile save that never lands ends the wizard with a message after the bound", async () => {
  const fake = readyFake();
  fake.onboardingSaveAfterReads = null;
  const saved = WIZARD_WAIT.profileMs;
  WIZARD_WAIT.profileMs = 2500;
  try {
    const user = userEvent.setup();
    await renderSignedIn(fake, () => <Home />);
    for (let i = 0; i < 5; i++) {
      expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[i])).toBeVisible();
      await answer(user, `answer ${i + 1}`);
    }
    expect(await screen.findByText("Saving your answers…")).toBeVisible();
    expect(await screen.findByText(/Your answers weren't saved yet/, undefined, { timeout: 8000 })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Start an agent or a workflow" })).toBeVisible();
  } finally {
    WIZARD_WAIT.profileMs = saved;
  }
}, 20_000);

test("a conversation whose last message has no reply resumes waiting after a reload", async () => {
  const fake = readyFake({ onboarded: true });
  // What a reload finds: the person's message stored, the assistant's reply not yet.
  const conversation = fake.plantConversation({ turns: [["user", "Make me a helper"]] });
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  expect(await screen.findByText("The assistant is working")).toBeVisible();
  // Send is held, and says why (feedback states, 7a: aria-disabled with the reason, never only greyed out).
  expect(screen.getByRole("button", { name: "Send" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("The assistant reads a new message once it has answered this one.")).toBeVisible();
  fake.assistantSays(conversation.id, "Here is your helper.");
  expect(await screen.findByText("Here is your helper.", undefined, { timeout: 4000 })).toBeVisible();
  expect(screen.queryByText("The assistant is working")).toBeNull();
});

test("a later message's reply appears without a reload, though the run stores its turns late", async () => {
  const fake = readyFake({ onboarded: true });
  // Answered once already, as the builder's conversation is once it has built the agent: more turns
  // than the person has sent messages, so a message's input number and the turn seqs part ways.
  const conversation = fake.plantConversation({ turns: [["user", "Make me a helper"], ["assistant", "Done."], ["assistant", "Anything else?"]] });
  // The service accepts the message before the run has stored it: two reads see nothing new.
  fake.assistantLagReads = 2;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AssistantChat conversation={conversation} />);
  expect(await screen.findByText("Anything else?")).toBeVisible();
  await user.type(screen.getByLabelText("Message the assistant"), "Add a guideline");
  await user.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("I'll build that: Add a guideline", undefined, { timeout: 6000 })).toBeVisible();
  expect(fake.requestsTo(`/v1/assistant/conversations/${conversation.id}/turns`).length).toBeGreaterThanOrEqual(3);
});
