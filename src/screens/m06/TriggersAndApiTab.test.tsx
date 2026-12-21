// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Triggers & API tab and the Runs tab (oaf-ui#17, phase 3 Task 7a) over `FakeApi`.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { createApiClient } from "../../api/client";
import { FakeApi } from "../../api/fake";
import { createQueryClient } from "../../api/react";
import { provideQueryClient, renderSignedIn } from "../harness";
import { AgentRunsTab } from "./AgentRunsTab";
import { exampleBody } from "./ApiExample";
import { McpNameRow } from "./McpNameRow";
import { TriggersAndApiTab } from "./TriggersAndApi";
import { TRIGGERS_TAB } from "./TriggersAndApiTab";

/** A runs row's way in, by the run it opens: its words are the run's title, not its id. */
function runLinkIn(container: HTMLElement, runId: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`a[href="/runs/${encodeURIComponent(runId)}"]`);
}

afterEach(() => window.history.pushState(null, "", "/"));

function published(fake: FakeApi, opts: { memory?: boolean } = {}) {
  return fake.publishAgent({ name: "Triage bot", memory: opts.memory });
}

/** The agent as `getAgent` answers it, which is what the profile hands the tab. */
const view = (fake: FakeApi, id: string) => ({ ...fake.agents.find((a) => a.id === id)!, lock: null });

test("webhook_copy_and_test_start_a_run", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  await user.click(await screen.findByRole("button", { name: "Add a webhook" }));
  const created = fake.requestsTo("/v1/triggers", "POST")[0].body as Record<string, unknown>;
  expect(created.target).toEqual({ kind: "agent", id: agent.id, version: 1 });

  const card = await screen.findByTestId("webhook-card");
  const url = fake.triggers[0].url!;
  expect(within(card).getByTestId("webhook-url")).toHaveTextContent(url);
  await user.click(within(card).getByRole("button", { name: "Copy the address" }));
  expect(await navigator.clipboard.readText()).toBe(url);
  expect(within(card).getByRole("button", { name: "Copied" })).toBeVisible();

  await user.clear(within(card).getByLabelText("Test message"));
  await user.type(within(card).getByLabelText("Test message"), "Ping from the test");
  await user.click(within(card).getByRole("button", { name: "Test" }));
  expect(await within(card).findByText("The test run started.")).toBeVisible();
  expect(fake.triggerTests).toEqual([{ triggerId: fake.triggers[0].id, input: { message: "Ping from the test" } }]);
  const runId = [...fake.runs.keys()].at(-1)!;
  expect(within(card).getByRole("link", { name: "Open it" })).toHaveAttribute("href", `/runs/${runId}`);
  expect(fake.runs.get(runId)!.run.trigger).toMatchObject({ kind: "webhook", id: fake.triggers[0].id });
});

test("the_webhook_secret_is_shown_once_and_never_again", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  const user = userEvent.setup();
  const { unmount } = await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  await user.click(await screen.findByRole("button", { name: "Add a webhook" }));
  expect(await screen.findByTestId("webhook-secret")).toHaveValue("whsec_once_1");
  await user.click(screen.getByRole("button", { name: "I've saved it" }));
  expect(screen.queryByTestId("webhook-secret")).toBeNull();
  expect(document.body.textContent).not.toContain("whsec_once_1");
  unmount();
  // Opened again: the list carries no secret, so none can be shown.
  await renderSignedIn(fresh(fake), () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  await screen.findByTestId("webhook-card");
  expect(screen.queryByTestId("webhook-secret")).toBeNull();
  expect(document.body.textContent).not.toContain("whsec_");

  // A new secret is shown once too.
  await user.click(screen.getByRole("button", { name: "New secret" }));
  expect(await screen.findByTestId("webhook-secret")).toHaveValue("whsec_rotated_2");
});

test("api_example_runs_as_shown", async () => {
  const fake = new FakeApi();
  const agent = published(fake, { memory: true });
  const { session } = await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  const text = (await screen.findByTestId("api-example")).textContent!;
  // A placeholder, never a key, and no version: the live one is run.
  expect(text).toContain('-H "Authorization: Bearer $OAF_API_KEY"');
  expect(text).toContain(`curl -X POST ${fake.baseUrl}/v1/runs`);
  const body = JSON.parse(/-d '([\s\S]*)'$/.exec(text)![1]) as Record<string, unknown>;
  expect(body).toEqual(exampleBody(view(fake, agent.id), "What can you help me with?"));
  expect((body.definition as Record<string, unknown>).version).toBeUndefined();
  expect(body.thread_key).toBe("customer-42");
  // Sent as shown (with this test's session in place of the key), it is accepted.
  const client = createApiClient(fake.baseUrl, session);
  const { data, response } = await client.POST("/v1/runs", { body: body as never });
  expect(response.status).toBe(202);
  expect(data?.definition).toMatchObject({ kind: "agent", id: agent.id, version: 1 });
});

test("an_agent_without_memory_gets_no_thread_key_in_the_example", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  expect((await screen.findByTestId("api-example")).textContent).not.toContain("thread_key");
});

test("a_schedule_is_added_with_its_time_zone_and_a_refusal_is_shown_by_key", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  await user.click(await screen.findByRole("button", { name: "Add a schedule" }));
  const form = screen.getByRole("form", { name: "Add a schedule" });
  await user.clear(within(form).getByLabelText("Every how many minutes"));
  await user.type(within(form).getByLabelText("Every how many minutes"), "30");
  await user.click(within(form).getByRole("button", { name: "Add the schedule" }));
  const row = await screen.findByTestId("schedule-row");
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  expect(row).toHaveTextContent(`Every 30 minutes (${zone})`);
  expect((fake.requestsTo("/v1/triggers", "POST")[0].body as { schedule: unknown }).schedule).toEqual({
    time_zone: zone,
    missed: "run_once",
    every_minutes: 30,
    daily_at: null,
    cron: null,
  });

  await user.click(screen.getByRole("button", { name: "Add a schedule" }));
  const second = screen.getByRole("form", { name: "Add a schedule" });
  await user.click(within(second).getByLabelText("On a cron expression"));
  await user.clear(within(second).getByLabelText("Cron expression"));
  await user.type(within(second).getByLabelText("Cron expression"), "every day");
  await user.click(within(second).getByRole("button", { name: "Add the schedule" }));
  expect(await within(second).findByRole("alert")).toHaveTextContent("The schedule is not valid.");
  // Two forms filled by keystroke: a budget of its own, as the repository's other long flows have.
}, 15_000);

test("a_trigger_is_switched_off_and_deleted", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  await user.click(await screen.findByRole("button", { name: "Add a webhook" }));
  const card = await screen.findByTestId("webhook-card");
  await user.click(within(card).getByLabelText("On"));
  await waitFor(() => expect(fake.triggers[0].enabled).toBe(false));
  // Off: a test would be refused, so it is held, and says why.
  expect(within(card).getByRole("button", { name: "Test" })).toHaveAttribute("aria-disabled", "true");
  expect(within(card).getByText("Turn this webhook on to test it.")).toBeVisible();
  await user.click(within(card).getByRole("button", { name: "Delete this webhook" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(fake.triggers).toHaveLength(0));
  expect(screen.queryByTestId("webhook-card")).toBeNull();
});

test("a_draft_lists_its_triggers_and_cannot_add_one", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Half built");
  await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  expect(await screen.findByText(/Publish this agent to start it from a webhook or a schedule/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Add a webhook" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Add a schedule" })).toBeNull();
});

test.each([
  // [role, can see triggers, can add, can test]
  ["viewer", true, false, false],
  ["operator", true, false, true],
  ["builder", true, true, true],
] as const)("controls_follow_the_role (%s)", async (role, _read, add, testable) => {
  const fake = new FakeApi();
  const agent = published(fake);
  fake.me.role = "owner";
  const client = createApiClient(fake.baseUrl, (await renderSignedIn(fake, () => null)).session);
  await client.POST("/v1/triggers", { body: { target: { kind: "agent", id: agent.id, version: 1 }, webhook: { auth_mode: "signature", response_mode: "at_once", timeout_s: 30 }, max_running: 10, max_starts_per_minute: 60 } });
  document.body.innerHTML = "";
  fake.me.role = role;
  const shared = fresh(fake);
  await renderSignedIn(shared, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  const card = await screen.findByTestId("webhook-card");
  expect(screen.queryByRole("button", { name: "Add a webhook" }) !== null).toBe(add);
  expect(within(card).queryByRole("button", { name: "Test" }) !== null).toBe(testable);
  expect(within(card).getByLabelText("On")).toHaveProperty("disabled", !add);
  expect(within(card).queryByRole("button", { name: "New secret" }) !== null).toBe(add);
});

test("adding_a_trigger_also_needs_the_run_permission", async () => {
  // A role that may edit triggers but not run the agent (oaf-triggers#29 asks for `agent.run` at create).
  const fake = new FakeApi();
  const agent = published(fake);
  fake.on("GET", "/v1/roles", () => new Response(JSON.stringify([{ role: "owner", actions: ["trigger.read", "trigger.edit", "trigger.test"] }]), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
  await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  await screen.findByText("No webhooks yet.");
  expect(screen.queryByRole("button", { name: "Add a webhook" })).toBeNull();
});

test("runs_tab_lists_only_this_agent", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  const other = fake.publishAgent({ name: "Other" });
  const mine = fake.plantRun({ agentId: agent.id });
  const theirs = fake.plantRun({ agentId: other.id });
  await renderSignedIn(fake, () => <AgentRunsTab agent={{ id: agent.id }} />);
  const table = await screen.findByRole("table", { name: "Runs" });
  await waitFor(() => expect(runLinkIn(table, mine)).toHaveAttribute("href", `/runs/${mine}`));
  expect(runLinkIn(table, theirs)).toBeNull();
  expect(fake.requestsTo("/v1/runs", "GET").at(-1)!.query.get("agent_id")).toBe(agent.id);
});

test("runs_tab_with_no_runs_says_how_one_starts", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  await renderSignedIn(fake, () => <AgentRunsTab agent={{ id: agent.id }} />);
  expect(await screen.findByTestId("agent-runs-empty")).toHaveTextContent("No runs yet");
});

test("the_mcp_name_row_appears_only_with_an_mcp_server", () => {
  const agent = { id: "agt_0190f6a1b2c3d4e5", name: "Lead Scorer (ES)" };
  const { container, rerender } = render(<McpNameRow agent={agent} mcpServer={null} />);
  expect(container.textContent).toBe("");
  rerender(<McpNameRow agent={agent} mcpServer="https://oaf.example/mcp" />);
  expect(screen.getByTestId("mcp-name")).toHaveTextContent("MCP tool name: lead_scorer_es_c3d4e5");
});

/** A fresh query cache for `fake`'s next render, so it reads the service again (`listRoles`, the list). */
function fresh(fake: FakeApi): FakeApi {
  provideQueryClient(fake, createQueryClient());
  return fake;
}

/** Answers the next `method path` only when the returned `release` is called: a request held in flight. */
function hold(fake: FakeApi, method: string, path: string): { release(): void } {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  fake.on(method, path, async (req) => {
    await gate;
    return fake.answerUnheld(req);
  });
  return { release: () => release() };
}

test("add_webhook_is_one_request_at_a_time_and_its_secret_is_kept", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  const held = hold(fake, "POST", "/v1/triggers");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  const add = await screen.findByRole("button", { name: "Add a webhook" });
  await user.click(add);
  // Pending: the button is busy (aria-busy, focus kept), and a second press sends nothing.
  await waitFor(() => expect(add).toHaveAttribute("aria-busy", "true"));
  add.click();
  expect(fake.requestsTo("/v1/triggers", "POST")).toHaveLength(1);
  held.release();
  expect(await screen.findByTestId("webhook-secret")).toHaveValue("whsec_once_1");
  expect(add).not.toHaveAttribute("aria-busy");
  expect(fake.triggers).toHaveLength(1);
});

test("rotate_is_one_request_at_a_time_and_shows_only_its_own_secret", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <TriggersAndApiTab agent={view(fake, agent.id)} />);
  await user.click(await screen.findByRole("button", { name: "Add a webhook" }));
  await user.click(await screen.findByRole("button", { name: "I've saved it" }));
  const id = fake.triggers[0].id;
  const held = hold(fake, "POST", `/v1/triggers/${id}/rotate-secret`);
  const rotate = screen.getByRole("button", { name: "New secret" });
  await user.click(rotate);
  await waitFor(() => expect(rotate).toHaveAttribute("aria-busy", "true"));
  rotate.click();
  expect(fake.requestsTo(`/v1/triggers/${id}/rotate-secret`, "POST")).toHaveLength(1);
  held.release();
  expect(await screen.findByTestId("webhook-secret")).toHaveValue("whsec_rotated_2");
  expect(rotate).not.toHaveAttribute("aria-busy");
});

test("the_latest_request_guard_refuses_a_second_request_while_one_is_pending", async () => {
  const { renderHook, act } = await import("@testing-library/react");
  const { useLatestRequest } = await import("./entryPoints");
  const { result } = renderHook(() => useLatestRequest());
  let finish: (v: string) => void = () => undefined;
  let sent = 0;
  let first: Promise<string | null> = Promise.resolve(null);
  let second: Promise<string | null> = Promise.resolve(null);
  act(() => {
    first = result.current.run(() => {
      sent += 1;
      return new Promise<string>((r) => (finish = r));
    });
    second = result.current.run(async () => {
      sent += 1;
      return "second";
    });
  });
  expect(await second).toBeNull();
  expect(sent).toBe(1);
  await act(async () => finish("first"));
  expect(await first).toBe("first");
});

test("the_profile_tab_takes_the_mcp_server_from_the_installation_and_hides_the_row_without_one", async () => {
  const fake = new FakeApi();
  const agent = published(fake);
  const withHex = { ...view(fake, agent.id), id: "agt_0190f6a1b2c3d4e5", name: "Lead Scorer (ES)" };
  // Through the profile: no API reports an MCP server yet, so the row is not drawn.
  const { unmount } = await renderSignedIn(fake, () => <>{TRIGGERS_TAB.render({ agent: withHex } as never)}</>);
  await screen.findByTestId("api-example");
  expect(screen.queryByTestId("mcp-name")).toBeNull();
  unmount();
  // Given a server, the tab draws it.
  await renderSignedIn(fresh(fake), () => <TriggersAndApiTab agent={withHex} mcpServer="https://oaf.example/v1/mcp" />);
  expect(await screen.findByTestId("mcp-name")).toHaveTextContent("lead_scorer_es_c3d4e5");
});
