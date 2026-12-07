// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentsList, { AGENTS_PAGE } from "./AgentsList";

/** The agent names in the table, top to bottom. */
function names(): string[] {
  const table = screen.getByRole("table", { name: "Agents" });
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0].textContent ?? "");
}

test("test_agents_list_shows_name_state_and_updated_and_opens_an_agent", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Draft helper");
  const live = fake.publishAgent({ name: "Support bot" });
  await renderSignedIn(fake, () => <AgentsList />);

  await waitFor(() => expect(screen.getByRole("table", { name: "Agents" })).toBeVisible());
  // Most recently changed first: the published one was planted second.
  expect(names()).toEqual(["Support bot", "Draft helper"]);
  const rows = within(screen.getByRole("table", { name: "Agents" })).getAllByRole("row").slice(1);
  expect(within(rows[0]).getByText("Published")).toBeVisible();
  expect(within(rows[1]).getByText("Draft")).toBeVisible();
  // The updated time is the service's, as a machine-readable `dateTime`.
  expect(rows[1].querySelector("time")?.getAttribute("dateTime")).toBe(draft.updated_at);

  await userEvent.setup().click(within(rows[0]).getByRole("link", { name: "Support bot" }));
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

test("new_agent_creates_a_draft_and_opens_its_profile", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "New agent" }));
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  // Nothing to create without a name.
  expect(within(dialog).getByRole("button", { name: "Create draft" })).toBeDisabled();
  await user.type(within(dialog).getByLabelText("Name"), "Invoice reader");
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  await waitFor(() => expect(fake.agents).toHaveLength(1));
  expect(fake.agents[0]).toMatchObject({ name: "Invoice reader", state: "draft" });
  expect(window.location.pathname).toBe(`/agents/${fake.agents[0].id}`);
});

test("new_agent_is_offered_only_to_a_role_that_may_create_one", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  await renderSignedIn(fake, () => <AgentsList />);
  expect(await screen.findByRole("heading", { name: "No agents yet" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New agent" })).toBeNull();
});
