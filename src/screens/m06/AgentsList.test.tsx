// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import AgentsList, { AGENTS_PAGE } from "./AgentsList";
import { FINE_POINTER_QUERY } from "../shared/cardFacts";

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
});

/** A mouse (`FINE_POINTER_QUERY` matches) or not: jsdom answers every pointer query false, as a touch screen would. */
function mouse(on: boolean) {
  const real = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) =>
    query === FINE_POINTER_QUERY ? ({ ...real(query), matches: on, media: query } as MediaQueryList) : real(query),
  );
}


/** The agent list's rows, top to bottom. */
function rows(): HTMLElement[] {
  return within(screen.getByRole("list", { name: "Agents" })).getAllByRole("listitem");
}

/** The agent names in the list, top to bottom. */
function names(): string[] {
  return rows().map((row) => within(row).getAllByRole("link")[0].textContent ?? "");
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

test("a_search_with_no_match_is_said_once_it_rests_and_clear_search_brings_the_list_back", async () => {
  const fake = new FakeApi();
  fake.draftAgent("Billing helper");
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(names()).toEqual(["Billing helper"]));
  // The polite status is on the page from the start, empty, so a screen reader hears it fill.
  expect(screen.getByTestId("no-match-status")).toBeEmptyDOMElement();

  await user.type(screen.getByRole("searchbox", { name: "Search agents" }), "nothing like it");
  expect(await screen.findByRole("heading", { name: "No agent matches" })).toBeVisible();
  await waitFor(() => expect(screen.getByTestId("no-match-status")).toHaveTextContent('Nothing matches "nothing like it".'));

  await user.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getByRole("searchbox", { name: "Search agents" })).toHaveValue("");
  await waitFor(() => expect(names()).toEqual(["Billing helper"]));
  await waitFor(() => expect(screen.getByTestId("no-match-status")).toBeEmptyDOMElement());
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
  const byName = Object.fromEntries(rows().map((row) => [within(row).getAllByRole("link")[0].textContent, row]));
  // Each card names the fact it shows (a card has no column header): "Created by", then who.
  const authorOf = (row: HTMLElement) => within(row).getByText("Created by").nextElementSibling;
  expect(authorOf(byName["Daily news"])).toHaveTextContent("You");
  await waitFor(() => expect(authorOf(byName["Research a topic"])).toHaveTextContent("Marta Gil"));
  // Somebody no longer in the member list is still somebody, not an id.
  expect(authorOf(byName["Ticket triage"])).toHaveTextContent("A member");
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

test("Mine is sent to the service, so it finds the signed-in person's agents beyond the first page", async () => {
  const fake = new FakeApi();
  // The person's one agent is the oldest: on page two of the unfiltered list, behind a page of others'.
  const own = fake.draftAgent("Email replies");
  for (let i = 0; i < AGENTS_PAGE; i++) fake.draftAgent(`Theirs ${i}`).created_by = "usr_marta";
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(names()).toHaveLength(AGENTS_PAGE));
  expect(names()).not.toContain("Email replies");

  const filter = screen.getByRole("group", { name: "Filter by author" });
  expect(within(filter).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  await user.click(within(filter).getByRole("button", { name: "Mine" }));
  expect(within(filter).getByRole("button", { name: "Mine" })).toHaveAttribute("aria-pressed", "true");
  await waitFor(() => expect(names()).toEqual([own.name]));
  const read = fake.requestsTo("/v1/agents", "GET").at(-1)!;
  expect(read.query.get("created_by")).toBe("me");
  // Back at page one of the filter, and the whole of it: no pager to walk.
  expect(read.query.get("cursor")).toBeNull();
  expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();

  await user.click(within(filter).getByRole("button", { name: "All" }));
  await waitFor(() => expect(names()).toHaveLength(AGENTS_PAGE));
  expect(fake.requestsTo("/v1/agents", "GET").at(-1)!.query.get("created_by")).toBeNull();
});

test("Mine with no agents of the signed-in person says so, rather than the empty workspace", async () => {
  const fake = new FakeApi();
  fake.draftAgent("Research a topic").created_by = "usr_marta";
  await renderSignedIn(fake, () => <AgentsList />);
  const user = userEvent.setup();
  await waitFor(() => expect(names()).toEqual(["Research a topic"]));
  await user.click(screen.getByRole("button", { name: "Mine" }));
  expect(await screen.findByRole("heading", { name: "You have no agents yet" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "No agents yet" })).toBeNull();
});

test("the author and the status come from the listed row, with no read of each agent", async () => {
  const fake = new FakeApi();
  const live = fake.publishAgent({ name: "Daily news" });
  live.prompt = "Changed since publishing";
  fake.draftAgent("Email replies");
  await renderSignedIn(fake, () => <AgentsList />);
  await waitFor(() => expect(within(rows()[0]).getByText("You")).toBeVisible());
  expect(within(rows()[1]).getByText("Unpublished changes")).toBeVisible();
  for (const agent of fake.agents) expect(fake.requestsTo(`/v1/agents/${agent.id}`, "GET")).toHaveLength(0);
});

test("a row without created_by (a service older than oaf-api#125) shows no author and reads no agent", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  fake.on(
    "GET",
    "/v1/agents",
    async (req) => {
      const body = (await (await fake.answerUnheld(req)).json()) as { items: Record<string, unknown>[] };
      for (const item of body.items) {
        delete item.created_by;
        delete item.unpublished_changes;
      }
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    },
    10,
  );
  await renderSignedIn(fake, () => <AgentsList />);
  await waitFor(() => expect(names()).toEqual(["Email replies"]));
  expect(within(rows()[0]).queryByText("You")).toBeNull();
  // No author line at all, rather than an empty one.
  expect(within(rows()[0]).queryByText("Created by")).toBeNull();
  expect(within(rows()[0]).getByText("Draft")).toBeVisible();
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

test("oaf-ui#104: each card says who made it, its last run and when it last changed, in that order", async () => {
  mouse(true);
  const fake = new FakeApi();
  const ran = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: ran.id, outcome: "failed", ended: true });
  fake.draftAgent("Draft helper");
  await renderSignedIn(fake, () => <AgentsList />);
  await waitFor(() => expect(names()).toHaveLength(2));
  const byName = Object.fromEntries(rows().map((row) => [within(row).getAllByRole("link")[0].textContent, row]));
  const bot = byName["Support bot"];
  // The same three facts as a workflow's card, in the same words and order.
  expect([...bot.querySelectorAll("dt")].map((dt) => dt.textContent)).toEqual(["Created by", "Last run", "Last changed"]);
  expect(within(bot).getByText("Created by").nextElementSibling).toHaveTextContent("You");
  expect(await within(bot).findByText("Failed")).toBeVisible();
  expect(await within(byName["Draft helper"]).findByText("No runs yet")).toBeVisible();
  // One read a card, a page of one, filtered by the agent alone: test runs count, as on the Runs tab.
  const reads = fake.requestsTo("/v1/runs", "GET");
  expect(reads).toHaveLength(2);
  expect(reads.map((r) => r.query.get("limit"))).toEqual(["1", "1"]);
  expect(reads.map((r) => [...r.query.keys()].sort().join(","))).toEqual(["agent_id,limit", "agent_id,limit"]);
  expect(reads.map((r) => r.query.get("agent_id"))).toContain(ran.id);
  // With a mouse, the date opens that run: a pointer shortcut, out of the Tab order and the accessibility tree, so the card
  // stays one link to the agent; the same date is said once more as text.
  const shortcut = within(bot).getByTestId("last-run-link");
  expect(shortcut).toHaveAttribute("href", `/runs/${runId}`);
  expect(shortcut).toHaveAttribute("tabindex", "-1");
  expect(shortcut).toHaveAttribute("aria-hidden", "true");
  expect(within(bot).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([`/agents/${ran.id}`]);
  await userEvent.setup().click(shortcut);
  expect(window.location.pathname).toBe(`/runs/${runId}`);
});

test("oaf-ui#104: on a touch screen the date is text, said once, so nothing but the card takes a tap", async () => {
  mouse(false);
  const fake = new FakeApi();
  const ran = fake.publishAgent({ name: "Support bot" });
  fake.plantRun({ agentId: ran.id, outcome: "failed", ended: true });
  await renderSignedIn(fake, () => <AgentsList />);
  await waitFor(() => expect(names()).toEqual(["Support bot"]));
  const bot = rows()[0];
  expect(await within(bot).findByText("Failed")).toBeVisible();
  // No shortcut: no second target under the card's own, and the date is read once, as visible text.
  expect(within(bot).queryByTestId("last-run-link")).toBeNull();
  const lastRun = within(bot).getByText("Last run").nextElementSibling as HTMLElement;
  const dates = lastRun.querySelectorAll("time");
  expect(dates).toHaveLength(1);
  expect(dates[0].closest("a")).toBeNull();
  // jsdom lays out no stretched link: that a tap there opens the card is e2e/card-facts.spec.ts.
});

test("oaf-ui#104: the facts read in Spanish", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = new FakeApi();
    fake.draftAgent("Ayudante");
    await renderSignedIn(fake, () => <AgentsList />);
    const list = await screen.findByRole("list", { name: "Agentes" }, { timeout: 5_000 });
    const card = within(list).getAllByRole("listitem")[0];
    expect([...card.querySelectorAll("dt")].map((dt) => dt.textContent)).toEqual(["Creado por", "Última ejecución", "Último cambio"]);
    expect(within(card).getByText("Creado por").nextElementSibling).toHaveTextContent("Tú");
    expect(await within(card).findByText("Aún sin ejecuciones")).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});
