// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Publishing a workflow's agents from the notice (oaf-ui#154): one at a time, a refusal does not hold the others
 * back, the refusal is shown by agent, and the lists are read again whatever happened.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi, errorResponse } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowCanvas.json";
import { renderSignedIn } from "../harness";
import { UnpublishedAgents } from "./UnpublishedAgents";

// The notice's words load with the workflow page, not the first page.
addCatalogue(words);

function twoAgents(fake: FakeApi) {
  fake.me.role = "owner";
  const first = fake.draftAgent("Page reader");
  const second = fake.draftAgent("Table writer");
  const step = (id: string, agentId: string, x: number) => ({
    id,
    kind: { slug: "agent.published", version: 1 },
    settings: { agent_id: agentId },
    position: { x, y: 0 },
    mode: "per_item" as const,
  });
  const graph: WorkflowGraph = {
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      step("read", first.id, 280),
      step("write", second.id, 560),
    ],
    edges: [
      { from_node: "start", from_port: "main", to_node: "read", to_port: "main" },
      { from_node: "read", from_port: "main", to_node: "write", to_port: "main" },
    ],
  };
  return { first, second, graph };
}

test("the first agent refused: the second is still published, the refusal is shown by name and the lists are read again", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { first, second, graph } = twoAgents(fake);
  fake.on("POST", `/v1/agents/${first.id}/publish`, () => errorResponse(409, "agent.tests_failed"));
  await renderSignedIn(fake, () => <UnpublishedAgents graph={graph} />);
  const notice = await screen.findByTestId("run-agent-unpublished", {}, { timeout: 5_000 });
  expect(notice).toHaveTextContent("2 agents of this workflow are not published yet");
  const listsBefore = fake.requestsTo("/v1/agents", "GET").length;
  await user.click(within(notice).getByRole("button", { name: "Publish the agents" }));

  // The second went through, although the first was refused.
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${second.id}/publish`, "POST")).toHaveLength(1), { timeout: 5_000 });
  expect(fake.requestsTo(`/v1/agents/${first.id}/publish`, "POST")).toHaveLength(1);
  // Who went through and who did not.
  expect(await within(notice).findByText("Published: Table writer.")).toBeVisible();
  // The refusal is one alert that names its agent and gives the reason, so a screen reader hears both together.
  const alert = within(notice).getByRole("alert");
  expect(alert).toHaveTextContent("“Page reader” was not published:");
  expect(alert).toHaveTextContent("The agent's tests did not pass, so it was not published.");
  // The notice now names the one left, and the lists were asked again after the failure.
  await waitFor(() => expect(notice).toHaveTextContent("“Page reader” is not published yet"), { timeout: 5_000 });
  expect(fake.requestsTo("/v1/agents", "GET").length).toBeGreaterThan(listsBefore);
  // Both locks were let go.
  expect(fake.requestsTo(`/v1/agents/${first.id}/lock`, "DELETE")).toHaveLength(1);
  expect(fake.requestsTo(`/v1/agents/${second.id}/lock`, "DELETE")).toHaveLength(1);
}, 15_000);

test("every agent refused: each refusal names its agent", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { first, second, graph } = twoAgents(fake);
  fake.on("POST", `/v1/agents/${first.id}/publish`, () => errorResponse(409, "agent.tests_failed"));
  fake.on("POST", `/v1/agents/${second.id}/publish`, () => errorResponse(409, "agent.memory_off"));
  await renderSignedIn(fake, () => <UnpublishedAgents graph={graph} />);
  const notice = await screen.findByTestId("run-agent-unpublished", {}, { timeout: 5_000 });
  await user.click(within(notice).getByRole("button", { name: "Publish the agents" }));
  const alerts = await within(notice).findAllByRole("alert", {}, { timeout: 5_000 });
  expect(alerts).toHaveLength(2);
  expect(alerts[0]).toHaveTextContent("“Page reader” was not published:");
  expect(alerts[0]).toHaveTextContent("The agent's tests did not pass");
  expect(alerts[1]).toHaveTextContent("“Table writer” was not published:");
  expect(alerts[1]).toHaveTextContent("Conversation memory is off");
  expect(within(notice).queryByText(/^Published:/)).toBeNull();
}, 15_000);

test("one agent refused alone keeps the plain message, with no name to tell apart", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { first, graph } = twoAgents(fake);
  fake.on("POST", `/v1/agents/${first.id}/publish`, () => errorResponse(409, "agent.tests_failed"));
  const one: WorkflowGraph = { ...graph, nodes: graph.nodes.filter((n) => n.id !== "write"), edges: graph.edges.slice(0, 1) };
  await renderSignedIn(fake, () => <UnpublishedAgents graph={one} />);
  const notice = await screen.findByTestId("run-agent-unpublished", {}, { timeout: 5_000 });
  await user.click(within(notice).getByRole("button", { name: "Publish the agent" }));
  const alert = await within(notice).findByRole("alert", {}, { timeout: 5_000 });
  expect(alert).toHaveTextContent("The agent's tests did not pass, so it was not published.");
  expect(alert).not.toHaveTextContent("was not published:");
}, 15_000);

test("Publish stays busy until the lists are read again, so a second press cannot publish the same agents twice", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { first, second, graph } = twoAgents(fake);
  fake.on("POST", `/v1/agents/${first.id}/publish`, () => errorResponse(409, "agent.tests_failed"));
  let hold = false;
  let release!: () => void;
  const gate = new Promise<void>((go) => (release = go));
  fake.on("GET", "/v1/agents", async (req) => {
    if (hold) await gate;
    return fake.answerUnheld(req);
  }, 50);
  await renderSignedIn(fake, () => <UnpublishedAgents graph={graph} />);
  const notice = await screen.findByTestId("run-agent-unpublished", {}, { timeout: 5_000 });
  hold = true;
  const publish = within(notice).getByRole("button", { name: "Publish the agents" });
  await user.click(publish);
  // Both attempts are done and the lists are still out: the button waits.
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${second.id}/publish`, "POST")).toHaveLength(1), { timeout: 5_000 });
  await waitFor(() => expect(fake.requestsTo("/v1/agents", "GET").length).toBeGreaterThan(1), { timeout: 5_000 });
  expect(publish).toHaveAttribute("aria-busy", "true");
  await user.click(publish);
  expect(fake.requestsTo(`/v1/agents/${second.id}/publish`, "POST")).toHaveLength(1);
  release();
  await waitFor(() => expect(notice).toHaveTextContent("“Page reader” is not published yet"), { timeout: 5_000 });
  expect(within(notice).getByRole("button", { name: "Publish the agent" })).not.toHaveAttribute("aria-busy", "true");
}, 15_000);

test("when the lists cannot be read again, the refusals stay on screen", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { first, graph } = twoAgents(fake);
  fake.on("POST", `/v1/agents/${first.id}/publish`, () => errorResponse(409, "agent.tests_failed"));
  let down = false;
  fake.on("GET", "/v1/agents", (req) => (down ? Promise.resolve(errorResponse(503, "service.unavailable")) : fake.answerUnheld(req)), 50);
  await renderSignedIn(fake, () => <UnpublishedAgents graph={graph} />);
  const notice = await screen.findByTestId("run-agent-unpublished", {}, { timeout: 5_000 });
  down = true;
  await user.click(within(notice).getByRole("button", { name: "Publish the agents" }));
  const failed = await screen.findByText("Some agents could not be published", {}, { timeout: 5_000 });
  expect(failed).toBeVisible();
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("“Page reader” was not published:");
  expect(alert).toHaveTextContent("The agent's tests did not pass");
  expect(screen.getByText("Published: Table writer.")).toBeVisible();
}, 15_000);
