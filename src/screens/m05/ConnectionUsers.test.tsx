// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Secret assignments on the screens (OpenAgenticFramework#671 slice 1c), against `FakeApi`: who may use
 * a secret on its page, what an agent or a workflow may use on theirs, and the refusal that names the
 * secret. Every expected text is written out, never read from the catalogue under test.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import type { ApiErrorBody } from "../../api/errors";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { failureOf } from "../m09/runStatus";
import { renderSignedIn } from "../harness";
import ConnectionPage from "./ConnectionPage";
import { ConnectionSetup } from "./ConnectionSetup";
import { TargetConnections } from "./TargetConnections";

function graphNaming(connectionId: string) {
  return {
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" as const },
      { id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { tool: { tool_id: "http.get", schema_version: 1 }, connection_id: connectionId }, position: { x: 280, y: 0 }, mode: "per_item" as const },
    ],
    edges: [{ from_node: "start", from_port: "main", to_node: "fetch", to_port: "main" }],
  };
}

function world(role: "builder" | "admin" = "builder") {
  const fake = new FakeApi();
  fake.me.role = role;
  const agent = fake.publishAgent({ name: "Forecaster" });
  const weather = fake.connections.plant({ name: "Weather API", kind: "http_api_key", status: "ok", assignment_required: true });
  const flow = fake.workflows.draft("Morning report", graphNaming(weather.id));
  const weekly = fake.workflows.draft("Weekly digest", graphNaming(weather.id));
  fake.connections.plantAssignment(weather.id, { target_kind: "workflow", target_id: flow.id });
  return { fake, agent, weather, flow, weekly };
}

const assignmentsOf = (fake: FakeApi, connectionId: string) => (fake.connections.assignments.get(connectionId) ?? []).map((a) => `${a.target_kind}:${a.target_id}`);

test("the creator lists, adds and removes who may use a secret on its page", async () => {
  const { fake, agent, weather, flow } = world();
  await renderSignedIn(fake, () => <ConnectionPage connectionId={weather.id} />);
  const user = userEvent.setup();
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  const list = await block.findByRole("list", { name: "Agents and workflows that may use it" });
  expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([expect.stringMatching(/^Workflow · Morning report.*Not used yet$/)]);

  // Add the agent: one PUT naming it, the row joins the list, the notice says so.
  await user.click(block.getByRole("combobox", { name: "Agent or workflow" }));
  await user.click(await screen.findByRole("option", { name: "Agent: Forecaster" }));
  await user.click(block.getByRole("button", { name: "Let it use this secret" }));
  await waitFor(() => expect(assignmentsOf(fake, weather.id)).toEqual([`workflow:${flow.id}`, `agent:${agent.id}`]));
  expect(fake.requests.filter((r) => r.method === "PUT").map((r) => r.path)).toEqual([`/v1/connections/${weather.id}/assignments/agent/${agent.id}`]);
  expect(await block.findByText("Forecaster may now use Weather API.")).toBeVisible();
  await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(2));

  // Remove the workflow: one DELETE, and only it goes.
  await user.click(block.getByRole("button", { name: "Remove Morning report" }));
  await waitFor(() => expect(assignmentsOf(fake, weather.id)).toEqual([`agent:${agent.id}`]));
  expect(fake.requests.filter((r) => r.method === "DELETE").map((r) => r.path)).toEqual([`/v1/connections/${weather.id}/assignments/workflow/${flow.id}`]);
  expect(await block.findByText("Morning report can no longer use Weather API, from its next call.")).toBeVisible();
  // No secret value was ever in a request or on the page.
  expect(fake.requests.some((r) => JSON.stringify(r.body ?? null).includes("planted"))).toBe(false);
});

test("a refusal is said beside the block in the service's words", async () => {
  const { fake, agent, weather } = world();
  fake.targetAccess.set(`agent:${agent.id}`, "read");
  await renderSignedIn(fake, () => <ConnectionPage connectionId={weather.id} />);
  const user = userEvent.setup();
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  await user.click(await block.findByRole("combobox", { name: "Agent or workflow" }));
  await user.click(await screen.findByRole("option", { name: "Agent: Forecaster" }));
  await user.click(block.getByRole("button", { name: "Let it use this secret" }));
  expect(await block.findByRole("alert")).toHaveTextContent(
    "Only the secret's creator or a workspace admin, who may also edit that agent or workflow, can choose who may use it.",
  );
  expect(assignmentsOf(fake, weather.id)).toHaveLength(1);
});

test("a key-made secret shows its list and says only an admin may change it", async () => {
  const { fake, flow } = world();
  const partner = fake.connections.plant({ name: "Partner key", kind: "http_bearer", assignment_required: true, created_by: "key_00000000000000000000000000000007", share: "read" });
  fake.connections.plantAssignment(partner.id, { target_kind: "workflow", target_id: flow.id });
  await renderSignedIn(fake, () => <ConnectionPage connectionId={partner.id} />);
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  expect(await block.findByText("This secret was added with an API key, so only a workspace admin can choose who may use it.")).toBeVisible();
  // The row is drawn by name, so both the list and the names are read: a Remove or an Add that the
  // view did not allow would be here by now.
  expect(await block.findByText("Morning report")).toBeVisible();
  expect(block.queryByRole("combobox")).toBeNull();
  expect(block.queryByRole("button", { name: /Remove/ })).toBeNull();
});

test("an admin may assign a key-made secret", async () => {
  const { fake, agent } = world("admin");
  const partner = fake.connections.plant({ name: "Partner key", kind: "http_bearer", assignment_required: true, created_by: "key_00000000000000000000000000000007" });
  await renderSignedIn(fake, () => <ConnectionPage connectionId={partner.id} />);
  const user = userEvent.setup();
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  await user.click(await block.findByRole("combobox", { name: "Agent or workflow" }));
  await user.click(await screen.findByRole("option", { name: "Agent: Forecaster" }));
  await user.click(block.getByRole("button", { name: "Let it use this secret" }));
  await waitFor(() => expect(assignmentsOf(fake, partner.id)).toEqual([`agent:${agent.id}`]));
});

test("an unrestricted connection says so and asks for no assignment", async () => {
  const { fake } = world();
  const old = fake.connections.plant({ name: "Old key", kind: "http_api_key", status: "ok" });
  await renderSignedIn(fake, () => <ConnectionPage connectionId={old.id} />);
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  expect(block.getByText("Any agent or workflow that you let use this connection may use it. To choose exactly which ones may use a key, add the key again as a new connection.")).toBeVisible();
  // Settled: the page has read the connection, and never its assignments.
  await waitFor(() => expect(fake.requests.some((r) => r.path === `/v1/connections/${old.id}`)).toBe(true));
  expect(fake.requests.filter((r) => r.path.includes("/assignments"))).toEqual([]);
});

test("a workflow's page says which secrets it may use and which it is refused", async () => {
  const { fake, weather, flow } = world();
  const old = fake.connections.plant({ name: "Old key", kind: "http_api_key", status: "ok" });
  const naming = graphNaming(weather.id);
  const both = fake.workflows.draft("Both keys", {
    nodes: [...naming.nodes, { id: "old", kind: { slug: "tool.call", version: 1 }, settings: { connection_id: old.id }, position: { x: 560, y: 0 }, mode: "per_item" }],
    edges: naming.edges,
  });
  const { unmount } = await renderSignedIn(fake, () => <TargetConnections kind="workflow" id={flow.id} />);
  const allowed = await screen.findByRole("listitem");
  expect(allowed).toHaveTextContent("Weather API · Web API (API key)");
  expect(allowed).toHaveTextContent("Allowed");
  expect(within(allowed).getByRole("link", { name: "Open Weather API" })).toHaveAttribute("href", `/connections/services/${weather.id}`);
  unmount();

  await renderSignedIn(fake, () => <TargetConnections kind="workflow" id={both.id} />);
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
  const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
  expect(rows).toEqual(expect.arrayContaining([expect.stringContaining("Weather API"), expect.stringContaining("Old key")]));
  expect(screen.getAllByRole("listitem").find((li) => li.textContent?.includes("Weather API"))).toHaveTextContent("Not allowed");
  expect(screen.getAllByRole("listitem").find((li) => li.textContent?.includes("Old key"))).toHaveTextContent("Any agent or workflow");
});

test("an agent that uses nothing says so", async () => {
  const { fake, agent } = world();
  await renderSignedIn(fake, () => <TargetConnections kind="agent" id={agent.id} />);
  expect(await screen.findByText("This agent uses no secret or connection that you can see.")).toBeVisible();
});

async function bodyOf(response: Response): Promise<ApiErrorBody> {
  return (await response.json()) as ApiErrorBody;
}

test("a not-assigned refusal names the secret and the kind, and links to the secret's page", async () => {
  const details = { connection_id: "conn_0007", connection_name: "Weather API", target_kind: "workflow", target_id: "wf_1" };
  const named = await bodyOf(errorResponse(403, "connection.not_assigned", {}, details));
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <ApiErrorMessage error={named} />);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(
    "The secret “Weather API” is not assigned to this workflow. Its creator or a workspace admin can let the workflow use it on the secret's page.",
  );
  expect(within(alert).getByRole("link", { name: "Open the page of Weather API" })).toHaveAttribute("href", "/connections/services/conn_0007");
});

test("without its details the refusal reads the code's own words", async () => {
  const bare = await bodyOf(errorResponse(403, "connection.not_assigned"));
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <ApiErrorMessage error={bare} />);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("This secret is not assigned to this agent or workflow. Ask the secret's creator or an admin to assign it.");
  expect(within(alert).queryByRole("link")).toBeNull();
});

test("a run that failed on an unassigned secret carries the failed event's details", () => {
  const run = { id: "run_1", status: "failed", status_reason: "connection.not_assigned", limit_hit: null } as unknown as Parameters<typeof failureOf>[0];
  const details = { connection_id: "conn_0007", connection_name: "Weather API", target_kind: "agent", target_id: "agt_1" };
  const events = [
    { type: "run.run.started", payload: {} },
    { type: "run.run.failed", payload: { code: "connection.not_assigned", details } },
  ];
  expect(failureOf(run, events)?.error.details).toEqual(details);
  expect(failureOf(run)?.error.details).toEqual({});
  expect(failureOf(run, [{ type: "run.run.failed", payload: { code: "x" } }])?.error.details).toEqual({});
});


test("a new key's set-up ends on who may use it, and an assignment made there is stored", async () => {
  const { fake, agent } = world();
  await renderSignedIn(fake, () => <ConnectionSetup kind="http_api_key" onDone={() => {}} />);
  const user = userEvent.setup();
  await user.clear(await screen.findByLabelText("Name"));
  await user.type(screen.getByLabelText("Name"), "Billing API");
  await user.type(screen.getByLabelText("Address"), "https://billing.example.test");
  await user.type(screen.getByLabelText("API key"), "set-up-key-0123");
  await user.click(screen.getByRole("button", { name: "Save and continue" }));
  await user.click(await screen.findByRole("button", { name: "Test" }));
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  expect(await block.findByText("No agent or workflow you can see may use this secret. Add the ones that need it.")).toBeVisible();
  await user.click(await block.findByRole("combobox", { name: "Agent or workflow" }));
  await user.click(await screen.findByRole("option", { name: "Agent: Forecaster" }));
  await user.click(block.getByRole("button", { name: "Let it use this secret" }));
  const made = fake.connections.connections.find((c) => c.name === "Billing API")!;
  await waitFor(() => expect(assignmentsOf(fake, made.id)).toEqual([`agent:${agent.id}`]));
  // The key went out once, in the create, and in none of the assignment calls.
  expect(fake.requests.filter((r) => JSON.stringify(r.body ?? null).includes("set-up-key-0123")).map((r) => `${r.method} ${r.path}`)).toEqual(["POST /v1/connections"]);
});

test("assignments the viewer may not see are never read as nothing using the secret", async () => {
  const { fake, agent, weather, flow } = world();
  // Assigned only to an agent this person may not see: the service lists none of it.
  fake.connections.assignments.set(weather.id, []);
  fake.connections.plantAssignment(weather.id, { target_kind: "agent", target_id: agent.id });
  fake.targetAccess.set(`agent:${agent.id}`, "hidden");
  void flow;
  await renderSignedIn(fake, () => <ConnectionPage connectionId={weather.id} />);
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  expect(await block.findByText("No agent or workflow you can see may use this secret. Add the ones that need it.")).toBeVisible();
  expect(block.getByText("Only the agents and workflows you can see are listed; others may use it too.")).toBeVisible();
});

test("when the agents and workflows cannot be read, the block says so and tries again", async () => {
  const { fake, weather } = world();
  fake.failNext("GET", "/v1/agents", 503, "platform.unavailable");
  await renderSignedIn(fake, () => <ConnectionPage connectionId={weather.id} />);
  const user = userEvent.setup();
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  const alert = await block.findByRole("alert");
  expect(alert).toHaveTextContent("The agents and workflows could not be read, so none can be added.");
  expect(block.queryByRole("combobox")).toBeNull();
  await user.click(within(alert).getByRole("button", { name: "Try again" }));
  expect(await block.findByRole("combobox", { name: "Agent or workflow" })).toBeVisible();
  expect(block.queryByRole("alert")).toBeNull();
});

test("Add waits for the list it leaves out of the picker: unread, nothing can be added", async () => {
  const { fake, weather } = world();
  fake.failNext("GET", `/v1/connections/${weather.id}/assignments`, 503, "platform.unavailable");
  await renderSignedIn(fake, () => <ConnectionPage connectionId={weather.id} />);
  const user = userEvent.setup();
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  expect(await block.findByText("The list could not be read. Try again.")).toBeVisible();
  await user.click(await block.findByRole("combobox", { name: "Agent or workflow" }));
  await user.click(await screen.findByRole("option", { name: "Agent: Forecaster" }));
  expect(block.getByRole("button", { name: "Let it use this secret" })).toBeDisabled();
  expect(fake.requests.filter((r) => r.method === "PUT")).toEqual([]);
});

test("an assigned agent the viewer cannot list shows its robot and words, never its id, in the row and the notice", async () => {
  const { fake, weather } = world();
  const hidden = "agt_0123456789abcdef0123456789abcdef";
  // The service answers an assignment to an agent the viewer's agent list leaves out (deleted or out of
  // reach since): the fake hides those, so this one read is answered by hand.
  fake.on("GET", `/v1/connections/${weather.id}/assignments`, () =>
    Response.json({ items: [{ target_kind: "agent", target_id: hidden, assigned_by: fake.me.user_id, assigned_at: "2026-11-12T09:00:00Z", first_used_at: null }], next_cursor: null }),
  );
  await renderSignedIn(fake, () => <ConnectionPage connectionId={weather.id} />);
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  const list = await block.findByRole("list", { name: "Agents and workflows that may use it" });
  const row = (await within(list).findByText("An agent you can't see", { exact: false })).closest("li") as HTMLElement;
  expect(within(row).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(row).not.toHaveTextContent(hidden);

  await userEvent.setup().click(within(row).getByRole("button", { name: "Remove An agent you can't see" }));
  expect(await block.findByText("An agent you can't see can no longer use Weather API, from its next call.")).toBeVisible();
  expect(screen.queryByText(hidden, { exact: false })).toBeNull();
});
