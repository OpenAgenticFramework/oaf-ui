// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Run button (OpenAgenticFramework#593): with no declared input it offers a free-text Message,
 * sent as `input.message`, and says so when it will run with none; a declared input is a form that
 * refuses to start until its required fields are filled; a role without `agent.run` sees no button; and
 * the service's refusal of an input is shown by its message key.
 *
 * On the agent page (slice C3b) one message in Chat is one run, so the button is only there for an
 * agent with an input form, as "Run…" in the panel's head, named "Run <agent>". The free-text dialog is still `RunAgent`'s
 * own (the builder's page offers it), so those cases render `RunAgent` by itself.
 *
 * The dialog is only the form (decision 20): once the run has an id it closes, and the run shows live
 * beside the button, or, on the agent page, as a turn of the published version in Chat.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FAKE_RUN_ANSWER, FakeApi } from "../../api/fake";
import { createQueryClient } from "../../api/react";
import { provideQueryClient, renderSignedIn } from "../harness";
import { robotFeatures } from "../../ds/avatar";
import AgentProfile from "./AgentProfile";
import { RunAgent } from "./RunAgent";
import { fillIn } from "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

/** The agent as the service shows it, for `RunAgent` rendered by itself. */
const view = (fake: FakeApi, id: string) => ({ ...fake.agents.find((a) => a.id === id)!, lock: null });

/** `RunAgent` by itself, for an agent that declares no input: the free-text Message dialog. */
const renderRun = (fake: FakeApi, id: string) => renderSignedIn(fake, () => <RunAgent agent={view(fake, id)} version={1} inputSchema={null} />);

/** The Run button, once the version it runs has loaded (it waits for the version's declaration). */
async function runButton(name: string | RegExp = "Run") {
  // The page waits for the version to know an input form is declared; a loaded machine is slow at it.
  const button = await screen.findByRole("button", { name }, { timeout: 5000 });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}
const FEED = {
  type: "object",
  properties: { topic: { type: "string", title: "Topic" }, count: { type: "integer", title: "How many" } },
  required: ["topic"],
};

test("an_agent_with_no_declared_input_offers_a_message_and_sends_it_as_the_runs_input", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  const agent = fake.publishAgent({ name: "Website to CSV" });
  // A stored seed other than the id: the robot is the seed's (#339), so a robot drawn from the id would show.
  agent.avatar_seed = "robot-seed-b";
  expect(robotFeatures(agent.avatar_seed).hue).not.toBe(robotFeatures(agent.id).hue);
  await renderRun(fake, agent.id);
  const user = userEvent.setup();
  await user.click(await runButton());
  const dialog = await screen.findByRole("dialog", { name: "Run Website to CSV" });
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
  await user.type(within(dialog).getByLabelText("Message"), "https://news.ycombinator.com");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  // The dialog is only the form: it closes, and the run shows live beside the button, to its answer.
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const live = within(await screen.findByTestId("run-started")).getByTestId("live-run");
  await waitFor(() => expect(live.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("succeeded"), { timeout: 8000 });
  expect(within(live).getByText("Done")).toBeVisible();
  expect(within(live).getByTestId("run-answer")).toHaveTextContent(FAKE_RUN_ANSWER);
  // Who answered: the agent's own avatar before the answer, as in Chat (TOKENS.md "Agent avatars").
  expect(within(live).getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures("robot-seed-b").hue));
  expect(live.querySelector("svg.lucide-bot")).toBeNull();
  const [start] = fake.requestsTo("/v1/runs", "POST");
  expect(start.body).toEqual({
    definition: { kind: "agent", id: agent.id, version: 1 },
    input: { message: "https://news.ycombinator.com" },
    test: false,
  });
  expect(start.headers.get("idempotency-key")).toBeTruthy();
  const link = within(live).getByRole("link", { name: "Open the run" });
  expect(link.getAttribute("href")).toMatch(/^\/runs\/run_/);
}, 15_000);

test("while_the_start_is_out_the_dialog_says_starting_and_announces_it", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  const agent = fake.publishAgent({ name: "Slow starter" });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderRun(fake, agent.id);
  const user = userEvent.setup();
  await user.click(await runButton());
  const dialog = await screen.findByRole("dialog", { name: "Run Slow starter" });
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  // At once, before the service has answered: a busy button, the starting card, and an announcement.
  // Busy (feedback states, saving A): the gerund, aria-busy and aria-disabled, focus kept on it.
  const busy = await within(dialog).findByRole("button", { name: "Starting" });
  expect(busy).toHaveAttribute("aria-busy", "true");
  expect(busy).toHaveAttribute("aria-disabled", "true");
  const starting = within(dialog).getByTestId("run-starting");
  expect(starting).toHaveTextContent(/^Starting/);
  await waitFor(() => expect(within(starting).getByTestId("run-announce")).toHaveTextContent("Run started"));
  release();
  // The id came back: the dialog closes and the run itself shows beside the button.
  const live = within(await screen.findByTestId("run-started")).getByTestId("live-run");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByTestId("run-starting")).toBeNull();
  await waitFor(() => expect(live.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("succeeded"));
  // Read from the event stream, not by polling the list every second.
  expect(fake.requestsTo(`${live.getAttribute("data-run-id") ? `/v1/runs/${live.getAttribute("data-run-id")}/events/stream` : ""}`).length).toBeGreaterThanOrEqual(1);
});

test("an_empty_message_says_the_agent_runs_with_no_input_and_sends_none", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Digest bot" });
  await renderRun(fake, agent.id);
  const user = userEvent.setup();
  await user.click(await runButton());
  const dialog = await screen.findByRole("dialog", { name: "Run Digest bot" });
  const field = within(dialog).getByLabelText("Message");
  expect(field).toHaveAccessibleDescription("Empty, the agent runs with no input.");
  await user.type(field, "x");
  expect(field).not.toHaveAccessibleDescription("Empty, the agent runs with no input.");
  await user.clear(field);
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  expect(within(await screen.findByTestId("run-started")).getByTestId("live-run")).toBeVisible();
  const [start] = fake.requestsTo("/v1/runs", "POST");
  expect(start.body).toEqual({ definition: { kind: "agent", id: agent.id, version: 1 }, test: false });
});

test("a_declared_input_is_a_form_that_refuses_to_start_until_its_required_fields_are_filled", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: FEED });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton("Run Feed reader"));
  const dialog = await screen.findByRole("dialog", { name: "Run Feed reader" });

  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  expect(await within(dialog).findByText("Fill this in to start.")).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);

  await user.type(within(dialog).getByLabelText("Topic (required)"), "Licensing");
  await user.type(within(dialog).getByLabelText("How many"), "4");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  const [start] = await waitFor(() => {
    const sent = fake.requestsTo("/v1/runs", "POST");
    expect(sent).toHaveLength(1);
    return sent;
  });
  expect(start.body).toMatchObject({ definition: { kind: "agent", id: agent.id, version: 1 }, input: { topic: "Licensing", count: 4 } });
  // Decision 20: the dialog closes, and the run is a turn of the published version in Chat, what was
  // sent as the person's words, live with its steps and the way to its page; the diagram follows it.
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const turn = await screen.findByTestId("form-run-turn");
  expect(within(screen.getByRole("list", { name: "Runs with the input form" })).getByTestId("form-run-turn")).toBe(turn);
  expect(screen.getByTestId("chat-published")).toBeVisible();
  expect(turn).toHaveTextContent("You, with the input form");
  expect(turn).toHaveTextContent(/Topic: Licensing\s*How many: 4/);
  const live = within(turn).getByTestId("live-run");
  await waitFor(() => expect(live).toHaveAttribute("data-look", "done"));
  expect(within(live).getByTestId("run-answer")).toHaveTextContent(FAKE_RUN_ANSWER);
  expect(within(live).getByRole("link", { name: "Open the run" })).toHaveAttribute("href", `/runs/${live.getAttribute("data-run-id")}`);
  // After its moment live on the diagram (MIN_LIVE_MS), the path it took.
  await waitFor(() => expect(document.querySelector('.oaf-ad__line[data-run="run"]')).not.toBeNull(), { timeout: 5000 });
  // Not beside the button as well: one place for each thing.
  expect(screen.queryByTestId("run-started")).toBeNull();
});

test("a_form_run_shows_its_steps_compact_in_its_chat_turn", async () => {
  const fake = new FakeApi();
  fake.runOutcome = "tools";
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: FEED });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton("Run Feed reader"));
  const dialog = await screen.findByRole("dialog", { name: "Run Feed reader" });
  await user.type(within(dialog).getByLabelText("Topic (required)"), "Licensing");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  const turn = await screen.findByTestId("form-run-turn");
  await waitFor(() => expect(within(turn).getByTestId("live-run")).toHaveAttribute("data-look", "done"));
  expect(within(within(turn).getByTestId("draft-steps")).getAllByTestId("draft-step")).toHaveLength(5);
});

test("the_services_refusal_of_an_input_is_shown_in_the_form_by_its_message_key", async () => {
  const fake = new FakeApi();
  // The schema lets `message` be a number, which the form sends; the service refuses it, because
  // `message` is a string whatever the schema says (M06 #593 point 3). That refusal is what shows.
  const lax = { type: "object", properties: { message: { type: "integer", title: "Message" } }, required: ["message"] };
  const agent = fake.publishAgent({ name: "Strict", inputSchema: lax });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton("Run Strict"));
  const dialog = await screen.findByRole("dialog");
  await user.type(within(dialog).getByLabelText("Message (required)"), "3");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
  expect(screen.queryByTestId("run-started")).toBeNull();
});

test("a_role_without_run_permission_sees_no_run_button_and_an_operator_does", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: FEED });
  fake.me.role = "viewer";
  const first = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { name: "Feed reader" });
  // Once the version is read, so the button would have had its chance to show.
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/versions/1`, "GET").length).toBeGreaterThan(0));
  expect(screen.queryByRole("button", { name: /^Run/ })).toBeNull();
  first.unmount();
  fake.me.role = "operator";
  // A fresh cache, as a new sign-in would have: the role's actions are read once per client.
  provideQueryClient(fake, createQueryClient());
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  expect(await screen.findByRole("button", { name: "Run Feed reader" })).toBeVisible();
});

test("a_draft_agent_has_no_run_button", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Draft bot");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { name: "Draft bot" });
  expect(screen.queryByRole("button", { name: /^Run/ })).toBeNull();
});

test("an_agent_with_no_declared_input_runs_from_chat_and_run_in_the_head_opens_it", async () => {
  const fake = new FakeApi();
  // Memory off (the default): Chat is one run per message, no thread.
  const agent = fake.publishAgent({ name: "Digest bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { name: "Digest bot" });
  const user = userEvent.setup();
  // Once the version is read, Chat knows the version does not remember: one run per message.
  expect(await screen.findByTestId("chat-memory")).toHaveTextContent("Doesn't remember earlier messages");
  // Run in the head opens this Chat (no form): it says "Run", not "Run…".
  const run = await screen.findByRole("button", { name: "Run Digest bot" });
  await waitFor(() => expect(run).toHaveTextContent(/^Run$/));
  const box = screen.getByLabelText("Your message");
  await waitFor(() => expect(box).toBeEnabled());

  await fillIn(user, box, "Today's top stories");
  await user.click(within(screen.getByTestId("composer")).getByRole("button", { name: "Send" }));
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  const [start] = fake.requestsTo("/v1/runs", "POST");
  expect(start.body).toEqual({ definition: { kind: "agent", id: agent.id, version: 1 }, input: { message: "Today's top stories" }, test: false });
  expect(start.headers.get("idempotency-key")).toBeTruthy();
  const turn = await screen.findByTestId("chat-turn");
  expect(turn).toHaveTextContent("Today's top stories");
  const live = await within(turn).findByTestId("live-run");
  await waitFor(() => expect(live).toHaveAttribute("data-look", "done"));
  expect(within(live).getByTestId("run-answer")).toHaveTextContent(FAKE_RUN_ANSWER);
});

test("a_form_sent_with_two_problems_shows_the_summary_and_one_problem_takes_focus_to_its_field", async () => {
  const fake = new FakeApi();
  const both = {
    type: "object",
    properties: { topic: { type: "string", title: "Topic" }, count: { type: "integer", title: "How many" } },
    required: ["topic", "count"],
  };
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: both });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton("Run Feed reader"));
  const dialog = await screen.findByRole("dialog", { name: "Run Feed reader" });

  // Two problems: the summary (validation B) says them once and takes focus; each links to its field.
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  const summary = await within(dialog).findByTestId("error-summary");
  await waitFor(() => expect(summary).toHaveFocus());
  expect(within(summary).getAllByRole("link")).toHaveLength(2);
  // The field messages are not a second alert while the summary speaks.
  expect(within(dialog).getAllByRole("alert")).toHaveLength(1);

  // One problem left: no summary, and focus goes to that field.
  await user.type(within(dialog).getByLabelText("Topic (required)"), "Licensing");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  await waitFor(() => expect(within(dialog).queryByTestId("error-summary")).toBeNull());
  await waitFor(() => expect(within(dialog).getByLabelText("How many (required)")).toHaveFocus());
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
});

test("a_marked_field_loses_its_message_as_soon_as_it_is_fixed_so_nothing_moves_when_it_is_left", async () => {
  // A message that went only on blur moved the checkbox under it while the pointer was on its way, and
  // the click landed on nothing (e2e m06-run). A fix clears it as it is typed; a new problem waits for blur.
  const fake = new FakeApi();
  const schema = {
    type: "object",
    properties: { count: { type: "integer", title: "How many" }, sources: { type: "boolean", title: "Include the sources" } },
  };
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: schema });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton("Run Feed reader"));
  const dialog = await screen.findByRole("dialog", { name: "Run Feed reader" });
  const count = within(dialog).getByLabelText("How many");
  await user.type(count, "2.5");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  expect(await within(dialog).findByText("Enter a whole number.")).toBeVisible();
  await waitFor(() => expect(count).toHaveFocus());
  await user.clear(count);
  // Empty is fine for an optional number: the message goes at once, focus still in the field.
  await waitFor(() => expect(within(dialog).queryByText("Enter a whole number.")).toBeNull());
  expect(count).toHaveFocus();
  // A new problem typed is not said until the field is left.
  await user.type(count, "1.5");
  expect(within(dialog).queryByText("Enter a whole number.")).toBeNull();
  await user.clear(count);
  await user.type(count, "3");
  await user.click(within(dialog).getByLabelText("Include the sources"));
  expect(within(dialog).getByLabelText("Include the sources")).toBeChecked();
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
});
