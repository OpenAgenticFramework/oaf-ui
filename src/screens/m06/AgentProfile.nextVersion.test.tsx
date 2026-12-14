// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Changing a published agent through its next version (OpenAgenticFramework#597) over `FakeApi`:
 * Edit and Change with the assistant in the header's action row in every state, Edit next version
 * with no stop or copy prompt, "Published, with unpublished changes", and the Versions tab's live
 * marker, roll back and reconnect.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import ChangeWithAssistantButton from "../m15/ChangeWithAssistant";
import AgentProfile from "./AgentProfile";
import { menuActions, openSection, fillIn } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

// The lock keeps its own timers: none of this file is about the lock, and one renewed every 40 ms adds
// a request and a render of the whole profile each time, which a full suite's load turns into timeouts.
const FAST = { pollMs: 5 };
const actionRow = () => screen.getByRole("group", { name: "Agent actions" });
/** Stopped as `stopAgent` leaves it: a draft again, its last live version remembered. */
function stopAgent(agent: { state: string; current_version?: number | null }) {
  agent.state = "draft";
  agent.current_version = null;
}
const instructions = () => screen.getByLabelText("Instructions") as HTMLTextAreaElement;

// One test per state: three profiles rendered in one test took 1.7 s alone, which a full suite's load
// stretches past the 5 s budget, and a state that fails should say which.
test("edit_and_change_with_the_assistant_are_in_the_action_row_of_a_draft_and_not_in_the_status_box", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const draft = fake.draftAgent("Invoice reader");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  const status = await screen.findByText(/You're viewing this draft/);
  expect(within(status).queryByRole("button")).toBeNull();
  expect(within(actionRow()).getByRole("button", { name: "Edit" })).toBeVisible();
  expect(await within(actionRow()).findByRole("button", { name: "Change with the assistant" })).toBeVisible();
});

test("edit_next_version_and_change_with_the_assistant_are_in_the_action_row_of_a_published_agent", async () => {
  // Edit next version, Unpublish beside it; no read-only dead end.
  const pub = new FakeApi();
  pub.makeAssistantReady();
  const agent = pub.publishAgent({ name: "Triage bot" });
  await renderSignedIn(pub, () => <AgentProfile agentId={agent.id} {...FAST} />);
  // A published agent opens on Chat; its Edit tab holds the lifecycle actions, ⋯ the rest.
  await userEvent.setup().click(await screen.findByRole("tab", { name: "Edit" }));
  expect(await screen.findByText(/Published. The live version keeps serving./)).toBeVisible();
  expect(within(actionRow()).getByRole("button", { name: "Edit next version" })).toBeVisible();
  expect(await within(actionRow()).findByRole("button", { name: "Change with the assistant" })).toBeVisible();
  expect(await menuActions(userEvent.setup())).toContain("Unpublish");
  expect(screen.queryByText(/read-only/)).toBeNull();
});

test("edit_and_change_with_the_assistant_are_in_the_action_row_of_a_stopped_agent", async () => {
  // A draft that was published: Edit again.
  const stopped = new FakeApi();
  stopped.makeAssistantReady();
  const was = stopped.publishAgent({ name: "Old bot" });
  stopAgent(was);
  await renderSignedIn(stopped, () => <AgentProfile agentId={was.id} {...FAST} />);
  expect(await within(await screen.findByRole("group", { name: "Agent actions" })).findByRole("button", { name: "Edit" })).toBeVisible();
  expect(await within(actionRow()).findByRole("button", { name: "Change with the assistant" })).toBeVisible();
});

test("edit_next_version_takes_the_lock_saves_the_draft_shows_unpublished_changes_and_publish_makes_version_2", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  expect(await screen.findByText("Published v1")).toBeVisible();
  expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "POST")).toHaveLength(0);

  await user.click(screen.getByRole("tab", { name: "Edit" }));
  await user.click(within(actionRow()).getByRole("button", { name: "Edit next version" }));
  await screen.findByText(/You're editing this draft/);
  expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "POST")).toHaveLength(1);
  // No stop, no copy: the live version keeps serving.
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(agent.state).toBe("published");

  await openSection(user, "Configuration");
  await user.clear(instructions());
  await fillIn(user, instructions(), "Sort tickets by urgency.");
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByTestId("unpublished-changes")).toHaveTextContent("Published, with unpublished changes");
  expect(agent.current_version).toBe(1);

  await user.click(screen.getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(agent.current_version).toBe(2));
  expect(agent.state).toBe("published");
  // The publish ended the edit and brought the panel back to Chat; the lock is given back and the next
  // version is offered again on Edit.
  await waitFor(() => expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true"));
  await user.click(screen.getByRole("tab", { name: "Edit" }));
  expect(await within(actionRow()).findByRole("button", { name: "Edit next version" })).toBeVisible();
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/lock`, "DELETE").length).toBeGreaterThanOrEqual(1));
  await waitFor(() => expect(screen.queryByTestId("unpublished-changes")).toBeNull());
});

test("change_with_the_assistant_opens_a_change_agent_conversation_about_this_agent_in_the_builder", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("tab", { name: "Edit" }));
  await user.click(await within(await screen.findByRole("group", { name: "Agent actions" })).findByRole("button", { name: "Change with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/build\/asc_/));
  const started = fake.requestsTo("/v1/assistant/conversations", "POST");
  expect(started).toHaveLength(1);
  expect(started[0].body).toEqual({ mode: "change_agent", target_id: agent.id });
});

test("change_with_the_assistant_and_edit_next_version_are_hidden_from_a_viewer", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.me.role = "viewer";
  const agent = fake.publishAgent({ name: "Triage bot" });
  const page = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  // A viewer has no Edit tab at all (decision 15), so neither action is anywhere on the page.
  await screen.findByRole("tab", { name: "Chat" });
  expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Edit next version" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Change with the assistant" })).toBeNull();
  page.unmount();

  // The button itself, rendered directly (on the page it loads lazily, so an absence there could be
  // a module still on its way): nothing for a viewer, the button for a builder.
  const viewer = await renderSignedIn(fake, () => <ChangeWithAssistantButton target={{ kind: "agent", id: agent.id }} />);
  expect(screen.queryByRole("button", { name: "Change with the assistant" })).toBeNull();
  viewer.unmount();
  const builder = new FakeApi();
  builder.makeAssistantReady();
  builder.me.role = "builder";
  await renderSignedIn(builder, () => <ChangeWithAssistantButton target={{ kind: "agent", id: agent.id }} />);
  expect(await screen.findByRole("button", { name: "Change with the assistant" })).toBeVisible();
});

test("versions_mark_the_live_one_make_another_live_and_reconnect_the_live_ones_entry_points", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.publishDraft(agent.id);
  expect(agent.current_version).toBe(2);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("tab", { name: "Versions" }));
  const table = await screen.findByRole("table", { name: "Versions" });
  const row = (n: number) => within(table).getByRole("row", { name: new RegExp(`^Version ${n}(?!\\d)`) });
  await waitFor(() => expect(within(row(2)).getByText("Live")).toBeVisible());
  expect(within(row(1)).queryByText("Live")).toBeNull();
  expect(within(row(2)).queryByRole("button", { name: "Make this version live" })).toBeNull();

  // Reconnect: a roll back to the live version, which changes nothing.
  await user.click(within(row(2)).getByRole("button", { name: "Reconnect entry points" }));
  expect(await within(row(2)).findByText("The entry points are connected to the live version again.")).toBeVisible();
  expect(fake.requestsTo(`/v1/agents/${agent.id}/rollback`, "POST").map((r) => r.body)).toEqual([{ version: 2 }]);
  expect(agent.current_version).toBe(2);

  // Make version 1 live, asked first.
  await user.click(within(row(1)).getByRole("button", { name: "Make this version live" }));
  const dialog = await screen.findByRole("dialog", { name: "Make version 1 live?" });
  await user.click(within(dialog).getByRole("button", { name: "Make this version live" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/agents/${agent.id}/rollback`, "POST").map((r) => r.body)).toEqual([{ version: 2 }, { version: 1 }]);
  expect(agent.current_version).toBe(1);
  await waitFor(() => expect(within(row(1)).getByText("Live")).toBeVisible());
  expect(within(row(2)).queryByText("Live")).toBeNull();
});

test("a_stopped_agent_offers_no_roll_back_and_a_refused_one_is_shown", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.publishDraft(agent.id);
  const view = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("tab", { name: "Versions" }));
  const table = await screen.findByRole("table", { name: "Versions" });
  // Stopped behind the screen: the service refuses the roll back, and the refusal shows in the dialog.
  stopAgent(agent);
  await user.click(within(table).getAllByRole("button", { name: "Make this version live" })[0]);
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Make this version live" }));
  expect(await within(dialog).findByText("This agent is not published, so it cannot be run.")).toBeVisible();
  view.unmount();

  // Opened stopped: nothing to roll back, and nothing marked live.
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await user.click(await screen.findByRole("tab", { name: "Versions" }));
  await screen.findByRole("table", { name: "Versions" });
  expect(screen.queryByRole("button", { name: "Make this version live" })).toBeNull();
  expect(screen.queryByText("Live")).toBeNull();
});

test("a_draft_agent_page_offers_test_and_publish_and_publish_takes_the_lock_and_gives_it_back", async () => {
  // OpenAgenticFramework#643: a draft was only publishable from inside the builder.
  const fake = new FakeApi();
  fake.me.role = "owner";
  const draft = fake.draftAgent("Invoice reader");
  draft.model = { provider_id: fake.providers[0]?.id ?? "prv_1", model_name: "model-1" };
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  const user = userEvent.setup();
  await screen.findByText(/You're viewing this draft/);
  expect(await within(actionRow()).findByRole("button", { name: "Test" })).toBeVisible();
  await user.click(within(actionRow()).getByRole("button", { name: "Test" }));
  const dialog = await screen.findByRole("dialog");
  await fillIn(user, within(dialog).getByLabelText("Message"), "hello");
  await user.click(within(dialog).getByRole("button", { name: "Run" }));
  expect(await screen.findByTestId("agent-test-run-link")).toBeVisible();
  expect(fake.requestsTo(`/v1/agents/${draft.id}/test-runs`, "POST")).toHaveLength(1);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // Publish is the head's one primary, not in the action row; no test run is needed first.
  await user.click(screen.getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(screen.getByText("Published v1")).toBeVisible());
  expect(fake.requestsTo(`/v1/agents/${draft.id}/lock`, "POST")).toHaveLength(1);
  expect(fake.requestsTo(`/v1/agents/${draft.id}/publish`, "POST")).toHaveLength(1);
  expect(fake.requestsTo(`/v1/agents/${draft.id}/lock`, "DELETE").length).toBeGreaterThanOrEqual(1);
  // Published: Run replaces Test and Publish.
  expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
  expect(await screen.findByRole("button", { name: "Run" })).toBeVisible();
});

test("inside the builder a published agent opens on Configuration, not a second chat (OpenAgenticFramework#643)", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} liveFill={{ reloadKey: 0 }} {...FAST} />);
  expect(await screen.findByRole("tab", { name: "Configuration" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByLabelText("Your message")).toBeNull();
});
