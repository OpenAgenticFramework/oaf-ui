// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentsList, { AGENTS_PAGE } from "./AgentsList";

afterEach(() => window.history.replaceState(null, "", "/"));

/** The agent list's rows, top to bottom. */
function rows(): HTMLElement[] {
  return within(screen.getByRole("list", { name: "Agents" })).getAllByRole("listitem");
}

/** The agent names in the list, top to bottom. */
function names(): string[] {
  return rows().map((row) => within(row).getByRole("link").textContent ?? "");
}

test("test_agents_list_shows_name_state_and_updated_and_opens_an_agent", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Draft helper");
  const live = fake.publishAgent({ name: "Support bot" });
  await renderSignedIn(fake, () => <AgentsList />);

  await waitFor(() => expect(screen.getByRole("list", { name: "Agents" })).toBeVisible());
  // Most recently changed first: the published one was planted second.
  expect(names()).toEqual(["Support bot", "Draft helper"]);
  const [first, second] = rows();
  // The glossary's status: the published one names its version.
  expect(within(first).getByText("Published v1")).toBeVisible();
  expect(within(second).getByText("Draft")).toBeVisible();
  // The updated time is the service's, as a machine-readable `dateTime`.
  expect(second.querySelector("time")?.getAttribute("dateTime")).toBe(draft.updated_at);

  await userEvent.setup().click(within(first).getByRole("link", { name: "Support bot" }));
  expect(window.location.pathname).toBe(`/agents/${live.id}`);
});

test("test_agents_list_pages_forward_and_back_with_the_service_cursor", async () => {
  const fake = new FakeApi();
  for (let i = 1; i <= AGENTS_PAGE + 5; i++) fake.draftAgent(`Agent ${String(i).padStart(2, "0")}`);
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();

  await waitFor(() => expect(names()).toHaveLength(AGENTS_PAGE));
  expect(names()[0]).toBe("Agent 30");
  expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();

  await user.click(screen.getByRole("button", { name: "Next page" }));
  await waitFor(() => expect(names()).toEqual(["Agent 05", "Agent 04", "Agent 03", "Agent 02", "Agent 01"]));
  // The second page was asked for with the cursor the first page answered, not computed here.
  const reads = fake.requestsTo("/v1/agents", "GET");
  expect(reads.at(-1)!.query.get("cursor")).toBe(`acur_${AGENTS_PAGE}`);
  expect(reads.at(-1)!.query.get("limit")).toBe(String(AGENTS_PAGE));
  // The last page has no next.
  expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();

  await user.click(screen.getByRole("button", { name: "Previous page" }));
  await waitFor(() => expect(names()[0]).toBe("Agent 30"));
});

test("test_agents_list_search_is_sent_to_the_service", async () => {
  const fake = new FakeApi();
  fake.draftAgent("Billing helper");
  fake.publishAgent({ name: "Support bot" });
  // A match that is on page two of an unfiltered list: a filter over one page would never find it.
  for (let i = 0; i < AGENTS_PAGE; i++) fake.draftAgent(`Filler ${i}`);
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(names()).toHaveLength(AGENTS_PAGE));
  expect(names()).not.toContain("Billing helper");

  await user.type(screen.getByRole("searchbox", { name: "Search agents" }), "billing");
  await waitFor(() => expect(names()).toEqual(["Billing helper"]));
  expect(fake.requestsTo("/v1/agents", "GET").at(-1)!.query.get("q")).toBe("billing");

  // No match is said as such — with agents in the workspace, so this is not the empty workspace.
  await user.clear(screen.getByRole("searchbox", { name: "Search agents" }));
  await user.type(screen.getByRole("searchbox", { name: "Search agents" }), "nothing like it");
  expect(await screen.findByRole("heading", { name: "No agent matches" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "No agents yet" })).toBeNull();
});

test("test_agents_list_empty_state_offers_new_agent", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <AgentsList />);
  expect(await screen.findByRole("heading", { name: "No agents yet" })).toBeVisible();
  // The page keeps its own title above the empty state, so an empty list is still the Agents page.
  expect(screen.getByRole("heading", { level: 1, name: "Agents" })).toBeVisible();
  // And its one "New agent", in the header, rather than a second copy inside the empty state.
  expect(screen.getAllByRole("button", { name: "New agent" })).toHaveLength(1);
  // It offers the assistant too ("Describe what you want and I'll build it").
  expect(screen.getByText("Describe what you want and I'll build it, or start a new agent yourself.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Ask the assistant" })).toBeVisible();
});

test("new_agent_creates_a_draft_and_opens_its_page_on_edit", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "New agent" }));
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  await user.click(within(dialog).getByRole("radio", { name: "Blank" }));
  // Without a name it says what is missing, by the field, and stays put.
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  expect(within(dialog).getByRole("textbox", { name: /^Name/ })).toHaveAccessibleDescription(/Write a name/);
  expect(within(dialog).getByRole("textbox", { name: /^Name/ })).toHaveFocus();
  expect(fake.agents).toHaveLength(0);
  await user.type(within(dialog).getByRole("textbox", { name: /^Name/ }), "Invoice reader");
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  await waitFor(() => expect(fake.agents).toHaveLength(1));
  expect(fake.agents[0]).toMatchObject({ name: "Invoice reader", state: "draft" });
  await waitFor(() => expect(window.location.pathname).toBe(`/agents/${fake.agents[0].id}`));
  expect(window.location.search).toBe("?tab=edit");
});

test("/agents?new=1 opens the New agent modal and leaves the address", async () => {
  window.history.replaceState(null, "", "/agents?new=1");
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <AgentsList />);
  expect(await screen.findByRole("dialog", { name: "New agent" })).toBeVisible();
  expect(window.location.pathname + window.location.search).toBe("/agents");
});

test("the retired /agents/new is the list with the New agent modal open, at /agents", async () => {
  window.history.replaceState(null, "", "/agents/new");
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <AgentsList openNew />);
  expect(await screen.findByRole("dialog", { name: "New agent" })).toBeVisible();
  await waitFor(() => expect(window.location.pathname).toBe("/agents"));
});

test("new_agent_is_offered_only_to_a_role_that_may_create_one", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  await renderSignedIn(fake, () => <AgentsList />);
  expect(await screen.findByRole("heading", { name: "No agents yet" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New agent" })).toBeNull();
});

test("each agent shows its author: You for the signed-in person, a member's name for anyone else", async () => {
  const fake = new FakeApi();
  fake.members.push({ user_id: "usr_marta", membership_id: "mem_marta", name: "Marta Gil", email: "marta@example.com", role: "builder", language: "en" });
  const theirs = fake.draftAgent("Research a topic");
  theirs.created_by = "usr_marta";
  const stranger = fake.draftAgent("Ticket triage");
  stranger.created_by = "usr_gone";
  fake.publishAgent({ name: "Daily news" });
  await renderSignedIn(fake, () => <AgentsList />);

  await waitFor(() => expect(within(rows()[0]).getByText("You")).toBeVisible());
  const byName = Object.fromEntries(rows().map((row) => [within(row).getByRole("link").textContent, row]));
  expect(byName["Daily news"]).toHaveTextContent("Author: You");
  await waitFor(() => expect(byName["Research a topic"]).toHaveTextContent("Author: Marta Gil"));
  // Somebody no longer in the member list is still somebody, not an id.
  expect(byName["Ticket triage"]).toHaveTextContent("Author: A member");
  expect(byName["Ticket triage"]).not.toHaveTextContent("usr_gone");
});

test("an agent whose draft differs from its published version says Unpublished changes", async () => {
  const fake = new FakeApi();
  const live = fake.publishAgent({ name: "Daily news" });
  live.prompt = "Changed since publishing";
  await renderSignedIn(fake, () => <AgentsList />);
  await waitFor(() => expect(within(rows()[0]).getByText("Unpublished changes")).toBeVisible());
  expect(within(rows()[0]).queryByText("Published v1")).toBeNull();
});

test("Mine narrows the page to the agents the signed-in person created, and All brings the rest back", async () => {
  const fake = new FakeApi();
  const theirs = fake.draftAgent("Research a topic");
  theirs.created_by = "usr_marta";
  fake.draftAgent("Email replies");
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(names()).toEqual(["Email replies", "Research a topic"]));

  const filter = screen.getByRole("group", { name: "Filter by author" });
  expect(within(filter).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  await user.click(within(filter).getByRole("button", { name: "Mine" }));
  expect(within(filter).getByRole("button", { name: "Mine" })).toHaveAttribute("aria-pressed", "true");
  await waitFor(() => expect(names()).toEqual(["Email replies"]));
  // It says it narrows this page, since the service has no filter to send.
  expect(screen.getByText("Showing the agents on this page that you created.")).toBeVisible();

  await user.click(within(filter).getByRole("button", { name: "All" }));
  expect(names()).toEqual(["Email replies", "Research a topic"]);
});

test("Mine with none of the page's agents yours says so, rather than showing an empty list", async () => {
  const fake = new FakeApi();
  const theirs = fake.draftAgent("Research a topic");
  theirs.created_by = "usr_marta";
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(names()).toEqual(["Research a topic"]));
  await user.click(screen.getByRole("button", { name: "Mine" }));
  expect(await screen.findByRole("heading", { name: "None of these are yours" })).toBeVisible();
});

test("an author listed by the service is used as it is, with no read of the agent", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  // The service listing `created_by` (not in the pinned AgentSummary yet): the row reads it directly.
  fake.on(
    "GET",
    "/v1/agents",
    async (req) => {
      const body = (await (await fake.answerUnheld(req)).json()) as { items: Record<string, unknown>[] };
      body.items = body.items.map((item) => ({ ...item, created_by: agent.created_by }));
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    },
    10,
  );
  await renderSignedIn(fake, () => <AgentsList />);
  await waitFor(() => expect(within(rows()[0]).getByText("You")).toBeVisible());
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "GET")).toHaveLength(0);
});

test("the empty state's Ask the assistant opens the New agent modal on the assistant", async () => {
  window.history.replaceState(null, "", "/agents");
  const fake = new FakeApi();
  fake.makeAssistantReady();
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Ask the assistant" }));
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  await waitFor(() => expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked());
  expect(window.location.pathname).toBe("/agents");
});
