// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Home v2 (the approved mockup): the start, "Since your last visit" and its states. The rules
 * behind the counts are tested one by one in `sinceData.test.ts`.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import Home from "./Home";
import { lastVisitKey } from "./sinceData";

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
  window.history.replaceState(null, "", "/");
  sessionStorage.clear();
  localStorage.clear();
});

function readyFake(role: "owner" | "viewer" = "owner"): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  return fake;
}

/** Overrides the role's actions (`listRoles`), as a custom role grants them. */
function withActions(fake: FakeApi, actions: string[]) {
  fake.on("GET", "/v1/roles", () => new Response(JSON.stringify([{ role: fake.me.role, actions }]), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
}

const panel = () => screen.getByTestId("home-since");
const now = () => new Date().toISOString();

test("the start leads: heading, line, New agent (primary) then New workflow, four examples, and no glow or icon tiles", async () => {
  const fake = readyFake();
  await renderSignedIn(fake, () => <Home />);
  const heading = await screen.findByRole("heading", { name: "Start an agent or a workflow", level: 1 });
  expect(heading).toHaveClass("text-display");
  const agent = screen.getByRole("button", { name: "New agent" });
  const workflow = screen.getByRole("button", { name: "New workflow" });
  expect(agent.compareDocumentPosition(workflow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const examples = within(screen.getByRole("list", { name: "Or start from an example" })).getAllByRole("button");
  expect(examples.map((b) => b.querySelector(".home-example__title")?.textContent)).toEqual(["Summarize the news", "Answer emails", "Triage tickets", "Meeting notes to tasks"]);
  // Each card leads with its own decorative drawing: blue for an agent, white-grey for a workflow; never in the name.
  expect(examples.map((b) => b.querySelector("[data-illustration]")?.getAttribute("data-illustration"))).toEqual(["exampleNews", "exampleEmail", "exampleTriage", "exampleNotes"]);
  expect(examples.map((b) => b.querySelector("[data-illustration]")?.getAttribute("data-tint"))).toEqual(["blue", "blue", "line", "line"]);
  for (const b of examples) {
    expect(b.querySelector("[data-illustration]")).toHaveAttribute("aria-hidden", "true");
    // Home is seen often: the four never draw in; phones keep them as a thumbnail (the approved mockup).
    expect(b.querySelector("[data-illustration] mask")).toBeNull();
    expect(b.querySelector("[data-illustration]")).not.toHaveClass("oaf-illustration--wide-only");
    expect(b.querySelector("[data-illustration]")).toHaveAttribute("data-size", "band");
  }
  expect(examples[0]).toHaveAccessibleName(/^Summarize the news/);
  // The old hero's soft accent glow and the accent-filled icon tiles are gone (TOKENS.md rule 5).
  expect(document.querySelector(".blur-xl, .bg-accent-subtle")).toBeNull();
  // The start comes before the list in reading order.
  expect(heading.compareDocumentPosition(panel()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Home's own width (LAYOUT.md: list, Home only).
  expect(heading.closest("[data-page]")).toHaveAttribute("data-width", "list");
});

test("the ready Home names the tab \"Home\", not the page it came from (WCAG 2.4.2)", async () => {
  document.title = "Runs - OpenAgenticFramework";
  const fake = readyFake();
  await renderSignedIn(fake, () => <Home />);
  await screen.findByRole("heading", { name: "Start an agent or a workflow", level: 1 });
  await waitFor(() => expect(document.title).toBe("Home - OpenAgenticFramework"));
});

test("an agent example opens the New agent modal with its words, the assistant chosen, and sends nothing", async () => {
  const fake = readyFake();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.click(await screen.findByRole("button", { name: /^Summarize the news/ }));
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  expect(within(dialog).getByRole("textbox", { name: /^Name/ })).toHaveValue("Summarize the news");
  expect(within(dialog).getByRole("textbox", { name: /^Short description/ })).toHaveValue("Every morning, read a few sources and email a short summary.");
  expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toEqual([]);
});

test("a workflow example opens the New workflow modal with its sentence", async () => {
  const fake = readyFake();
  fake.enableWorkflowAssistant();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  await user.click(await screen.findByRole("button", { name: /^Triage tickets/ }));
  const dialog = await screen.findByRole("dialog", { name: "New workflow" });
  expect(within(dialog).getByDisplayValue("Sort new support tickets by topic and urgency, then route them.")).toBeVisible();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toEqual([]);
});

test("nothing new is a calm line with a way to past runs, not an empty box", async () => {
  const fake = readyFake();
  await renderSignedIn(fake, () => <Home />);
  const calm = await within(await screen.findByTestId("home-since")).findByTestId("home-calm");
  expect(within(calm).getByText("All quiet. Nothing is waiting for you.")).toBeVisible();
  expect(within(calm).getByRole("link", { name: "See past runs" })).toHaveAttribute("href", "/runs");
  // A new browser: the list covers the last 24 hours.
  expect(screen.getByTestId("home-since-when")).toHaveTextContent("In the last 24 hours");
});

test("a browser that kept a last visit says when it was, and keeps this one for next time", async () => {
  const fake = readyFake();
  const last = new Date(Date.now() - 3 * 3_600_000).toISOString();
  localStorage.setItem(lastVisitKey(fake.me.user_id), last);
  await renderSignedIn(fake, () => <Home />);
  const when = await screen.findByTestId("home-since-when");
  expect(when).not.toHaveTextContent("In the last 24 hours");
  expect(when.textContent).toMatch(/\d/);
  expect(Date.parse(localStorage.getItem(lastVisitKey(fake.me.user_id))!)).toBeGreaterThan(Date.parse(last));
  // The runs are asked since that visit, by start time (answer 2).
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "GET").length).toBeGreaterThan(0));
  expect(fake.requestsTo("/v1/runs", "GET").every((r) => r.query.get("started_after") === last)).toBe(true);
});

test("Needs you shows every open item under the one solid marker, with its count, each opening its request", async () => {
  const fake = readyFake();
  const a = fake.plantPendingAction({ subject: "Send the summary to the team" });
  fake.plantPendingAction({ subject: "Publish the newsletter" });
  fake.plantPendingAction({ subject: "Old one", status: "approved" });
  await renderSignedIn(fake, () => <Home />);
  const group = await within(await screen.findByTestId("home-since")).findByRole("list", { name: /Needs you/ });
  expect(within(group).getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByTestId("home-needs-count")).toHaveTextContent("2");
  // The solid marker is on the group's title, never on a row.
  expect(document.querySelectorAll(".home-needs")).toHaveLength(1);
  expect(within(group).getAllByRole("link").every((l) => /^Open: /.test(l.getAttribute("aria-label") ?? ""))).toBe(true);
  expect(within(group).getAllByRole("link").map((l) => l.getAttribute("href"))).toContain(`/runs/pending/${a}`);
  expect(fake.requestsTo("/v1/pending-actions", "GET")[0].query.get("status")).toBe("open");
});

test("at most 5 rows; with no run since, See all runs opens Runs unfiltered", async () => {
  const fake = readyFake();
  for (let n = 0; n < 7; n++) fake.plantPendingAction({ subject: `Request ${n + 1}` });
  await renderSignedIn(fake, () => <Home />);
  const since = await screen.findByTestId("home-since");
  await waitFor(() => expect(within(since).getAllByRole("listitem")).toHaveLength(5));
  // Needs you items are not runs: the link does not count them.
  expect(within(since).getByRole("link", { name: "See all runs" })).toHaveAttribute("href", "/runs");
  expect(within(since).getByText("Showing 5 of 7")).toBeVisible();
  expect(screen.getByTestId("home-needs-count")).toHaveTextContent("7");
});

test("the link names the moment, with no count, and opens Runs since the last visit", async () => {
  const fake = readyFake();
  const last = new Date(Date.now() - 3 * 3_600_000).toISOString();
  localStorage.setItem(lastVisitKey(fake.me.user_id), last);
  const triage = fake.publishAgent({ name: "Ticket triage" });
  fake.plantRun({ agentId: triage.id, outcome: "failed", startedAt: now(), ended: true });
  fake.plantRun({ agentId: triage.id, outcome: "succeeded", startedAt: now(), ended: true });
  fake.plantRun({ agentId: triage.id, outcome: "succeeded", startedAt: now(), ended: true });
  // A test run and a Needs you item are in the reads but are not runs Home counts; Runs lists the test run, so no number is promised.
  fake.runs.get(fake.plantRun({ agentId: triage.id, outcome: "succeeded", startedAt: now(), ended: true }))!.run.test = true;
  fake.plantPendingAction({ subject: "Send the summary to the team" });
  await renderSignedIn(fake, () => <Home />);
  const link = await within(await screen.findByTestId("home-since")).findByRole("link", { name: /^See runs since / });
  expect(link).not.toHaveTextContent(/\d+ runs/);
  expect(link).toHaveAttribute("href", `/runs?since=${encodeURIComponent(last)}`);
});

test("one run since opens the same link", async () => {
  const fake = readyFake();
  const triage = fake.publishAgent({ name: "Ticket triage" });
  fake.plantRun({ agentId: triage.id, outcome: "succeeded", startedAt: now(), ended: true });
  await renderSignedIn(fake, () => <Home />);
  const link = await within(await screen.findByTestId("home-since")).findByRole("link", { name: /^See runs since / });
  expect(link.getAttribute("href")).toMatch(/^\/runs\?since=/);
});

test("runs are grouped per agent with failed first, and test runs are left out", async () => {
  const fake = readyFake();
  const triage = fake.publishAgent({ name: "Ticket triage" });
  const notes = fake.publishAgent({ name: "Meeting notes" });
  fake.plantRun({ agentId: triage.id, outcome: "failed", startedAt: now(), ended: true });
  fake.plantRun({ agentId: triage.id, outcome: "succeeded", startedAt: now(), ended: true });
  fake.plantRun({ agentId: notes.id, outcome: "succeeded", startedAt: now(), ended: true });
  fake.plantRun({ agentId: notes.id, outcome: "cancelled", startedAt: now(), ended: true });
  // A run from before the last 24 hours is not asked for.
  fake.plantRun({ agentId: notes.id, outcome: "failed", startedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), ended: true });
  await renderSignedIn(fake, () => <Home />);
  const list = await within(await screen.findByTestId("home-since")).findByRole("list", { name: "Runs" });
  const rows = within(list).getAllByRole("listitem");
  expect(rows.map((r) => r.querySelector("p")?.textContent)).toEqual(["Ticket triage: 1 of 2 runs failed", "Meeting notes ran 2 times, 1 done"]);
  expect(within(rows[0]).getByRole("link", { name: "See run: Ticket triage" }).getAttribute("href")).toMatch(/^\/runs\/run_/);
  expect(within(rows[1]).getByRole("link", { name: "See runs: Meeting notes" })).toHaveAttribute("href", `/agents/${notes.id}?tab=runs`);
});

test("an agent's runs row offers Run again before See runs, for a role that may run it", async () => {
  const fake = readyFake();
  const notes = fake.publishAgent({ name: "Meeting notes" });
  fake.plantRun({ agentId: notes.id, outcome: "succeeded", startedAt: now(), ended: true });
  await renderSignedIn(fake, () => <Home />);
  const list = await within(await screen.findByTestId("home-since")).findByRole("list", { name: "Runs" });
  const links = within(within(list).getAllByRole("listitem")[0]).getAllByRole("link");
  expect(links.map((l) => l.getAttribute("aria-label"))).toEqual(["Run again: Meeting notes", "See runs: Meeting notes"]);
  // The agent's page on Chat, Run asked for once (`?start=run`): its box focused, or its input form.
  expect(links[0]).toHaveAttribute("href", `/agents/${notes.id}?tab=chat&start=run`);
});

test("a viewer's runs row has no Run again", async () => {
  const fake = readyFake("viewer");
  const notes = fake.publishAgent({ name: "Meeting notes" });
  fake.plantRun({ agentId: notes.id, outcome: "succeeded", startedAt: now(), ended: true });
  await renderSignedIn(fake, () => <Home />);
  const list = await within(await screen.findByTestId("home-since")).findByRole("list", { name: "Runs" });
  expect(within(list).queryByRole("link", { name: /^Run again/ })).toBeNull();
});

/** Serves `/v1/runs` as a workspace where one kind's first page is full and has more behind it (the cap). */
function fullPageOfRuns(fake: FakeApi, rows: (n: number) => Record<string, unknown>) {
  fake.on(
    "GET",
    "/v1/runs",
    (req) => {
      const agents = req.query.get("definition_kind") === "agent";
      const items = agents && !req.query.get("cursor") ? Array.from({ length: 200 }, (_, n) => rows(n)) : [];
      return new Response(JSON.stringify({ items, next_cursor: items.length > 0 ? "more" : null }), { status: 200, headers: { "content-type": "application/json" } });
    },
    Infinity,
  );
}

function runRow(n: number, over: Record<string, unknown>) {
  return {
    id: `run_cap_${n}`,
    kind: "agent",
    definition: { kind: "agent", id: "agt_busy", version: 1 },
    status: "succeeded",
    trigger_id: null,
    parent_run_id: null,
    test: false,
    started_at: new Date(Date.now() - n * 1000).toISOString(),
    ended_at: null,
    started_by: { kind: "user", id: "usr_1" },
    ...over,
  };
}

test("when the cap is hit the Runs count is of the runs Home counts, marked partial, with a line saying so", async () => {
  const fake = readyFake();
  const agent = fake.publishAgent({ name: "Lead scoring" });
  // 200 rows read: 120 are test runs (not counted), 80 are the agent's own runs.
  fullPageOfRuns(fake, (n) => runRow(n, { definition: { kind: "agent", id: agent.id, version: 1 }, test: n < 120 }));
  await renderSignedIn(fake, () => <Home />);
  const list = await within(await screen.findByTestId("home-since")).findByRole("list", { name: /^Runs/ });
  // Not "200+": that counted the test runs too. 80 were counted, and the "+" says the newest rows were all that was read.
  expect(screen.getByTestId("home-runs-capped")).toHaveTextContent("80+");
  expect(within(list.parentElement!).getByTestId("home-runs-partial")).toHaveTextContent("Only the newest runs were counted, so these numbers can be higher.");
  expect(within(list).getByText("Lead scoring ran 80 times, all done")).toBeVisible();
  // The link has no count to be partial.
  expect(screen.getByTestId("home-see-all")).toHaveTextContent(/^See runs since /);
});

test("an uncut list of runs shows no partial mark", async () => {
  const fake = readyFake();
  const agent = fake.publishAgent({ name: "Lead scoring" });
  fake.plantRun({ agentId: agent.id, outcome: "succeeded", startedAt: now(), ended: true });
  await renderSignedIn(fake, () => <Home />);
  await within(await screen.findByTestId("home-since")).findByRole("list", { name: "Runs" });
  expect(screen.queryByTestId("home-runs-capped")).toBeNull();
  expect(screen.queryByTestId("home-runs-partial")).toBeNull();
});

test("Drafts: my assistant builds and my hand-made agent drafts, each with Continue", async () => {
  const fake = readyFake();
  const mine = fake.draftAgent("Email replies");
  await renderSignedIn(fake, () => <Home />);
  const list = await within(await screen.findByTestId("home-since")).findByRole("list", { name: "Drafts" });
  expect(within(list).getByText("Email replies, half built")).toBeVisible();
  expect(within(list).getByRole("link", { name: "Continue building Email replies" })).toHaveAttribute("href", `/agents/${mine.id}?tab=edit`);
  const asked = fake.requestsTo("/v1/agents", "GET").find((r) => r.query.get("state") === "draft");
  expect(asked?.query.get("created_by")).toBe("me");
  // Hand-made workflow drafts are not asked for (answer 7).
  expect(fake.requestsTo("/v1/workflows", "GET").some((r) => r.query.get("state") === "draft")).toBe(false);
});

test("a role that may build agents but not workflows is told so, and offered only New agent", async () => {
  const fake = readyFake();
  withActions(fake, ["provider.read", "assistant.read", "assistant.converse", "agent.edit", "agent.read"]);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("Your role can't build workflows. Ask a workspace admin for builder access.")).toBeVisible();
  expect(screen.getByRole("button", { name: "New agent" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New workflow" })).toBeNull();
  // Only the agent examples.
  expect(screen.queryByRole("button", { name: /^Triage tickets/ })).toBeNull();
  expect(screen.getByRole("button", { name: /^Answer emails/ })).toBeVisible();
});

test("a role that may build neither reads Welcome back, the lock line, the list, and no Drafts", async () => {
  const fake = readyFake("viewer");
  fake.draftAgent("Email replies");
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("heading", { name: "Welcome back", level: 1 })).toBeVisible();
  expect(screen.getByText(/Your role can't build agents/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "New agent" })).toBeNull();
  expect(screen.queryByRole("list", { name: "Or start from an example" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Change model" })).toBeNull();
  await within(panel()).findByTestId("home-calm");
  expect(fake.requestsTo("/v1/assistant/builds", "GET")).toHaveLength(0);
  expect(screen.getByRole("heading", { name: "Welcome back" }).closest("[data-build]")).toHaveAttribute("data-build", "none");
});

test("Home in Spanish", async () => {
  await act(async () => {
    await i18n.changeLanguage("es");
  });
  const fake = readyFake();
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("heading", { name: "Empieza un agente o un flujo de trabajo", level: 1 })).toBeVisible();
  expect(screen.getByRole("button", { name: "Nuevo agente" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Desde tu última visita" })).toBeVisible();
  expect(await screen.findByText("Todo tranquilo. Nada te espera.")).toBeVisible();
});

test("when every read of the panel fails it says so, not All quiet", async () => {
  const fake = readyFake("viewer");
  const refused = () => errorResponse(503, "service.unavailable");
  fake.on("GET", "/v1/pending-actions", refused, Infinity);
  fake.on("GET", "/v1/runs", refused, Infinity);
  await renderSignedIn(fake, () => <Home />);
  expect(await within(await screen.findByTestId("home-since")).findByText("Some of what happened since your last visit could not be read.")).toBeVisible();
  expect(within(panel()).queryByTestId("home-calm")).toBeNull();
});

test("a Needs you item with a deadline says when it is due after its kind; one without says its kind alone", async () => {
  // Pinned clock: the date is shown in full only when it is not today, so the wall clock would pick the wording.
  vi.setSystemTime(new Date(2026, 11, 29, 12, 0, 0));
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const fake = readyFake();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const due = new Date(2026, 11, 31, 15, 0, 0);
  fake.plantPendingAction({ subject: "Send the summary", run_id: fake.plantRun({ agentId: agent.id }), deadline: due.toISOString() });
  const late = fake.plantRun({ agentId: agent.id });
  fake.plantPendingAction({ subject: "Publish the newsletter", run_id: late });
  // The row without a deadline gets its run well after the other: neither line may be read before its own run.
  fake.on("GET", `/v1/runs/${late}`, async (req) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <Home />);
  const group = await within(await screen.findByTestId("home-since")).findByRole("list", { name: /Needs you/ });
  const meta = (subject: string) => within(group).getAllByRole("listitem").find((li) => li.textContent?.includes(subject))?.querySelector("p.text-caption")?.textContent;
  const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(due);
  expect(date).toMatch(/^Dec 31, 2026/);
  // Each row reads its own run, so each line is awaited on its own.
  await waitFor(() => expect(meta("Send the summary")).toBe(`Agent · Due ${date}`));
  await waitFor(() => expect(meta("Publish the newsletter")).toBe("Agent"), { timeout: 4000 });
});
