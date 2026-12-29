// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../../screens/harness";
import { DefaultNodeContent } from "../canvas/Canvas";
import { CATALOGUE_V1 } from "../canvas/fixtures";
import type { WorkflowNode } from "../canvas/graph";
import { agentStepId } from "./AgentStep";

const kindOf = (slug: string) => CATALOGUE_V1.find((k) => k.slug === slug);
const step = (slug: string, settings: Record<string, unknown>): WorkflowNode => ({
  id: "read",
  kind: { slug, version: 1 },
  settings,
  position: { x: 0, y: 0 },
  mode: "per_item",
});
const content = (node: WorkflowNode) => <DefaultNodeContent node={node} kind={kindOf(node.kind.slug)} problems={[]} state={undefined} mode="edit" />;

test("only a published-agent step with an id names an agent", () => {
  expect(agentStepId(step("agent.published", { agent_id: "agt_1" }))).toBe("agt_1");
  expect(agentStepId(step("agent.published", {}))).toBeNull();
  expect(agentStepId(step("agent.published", { agent_id: 7 }))).toBeNull();
  expect(agentStepId(step("agent.quick", { quick_agent: {} }))).toBeNull();
  expect(agentStepId(step("logic.if", { agent_id: "agt_1" }))).toBeNull();
});

test("an agent step shows the agent's robot in its tile; other steps keep their kind's icon", () => {
  render(
    <>
      {content(step("agent.published", { agent_id: "agt_1" }))}
      {content(step("logic.if", { condition: "x" }))}
    </>,
  );
  expect(screen.getAllByTestId("agent-avatar")).toHaveLength(1);
  // Without the API (a gallery), the kind stays as it was.
  expect(screen.getAllByText("Agent").length).toBeGreaterThan(0);
});

test("signed in, the agent step says which agent it runs, by name", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Web researcher" });
  await renderSignedIn(fake, () => content(step("agent.published", { agent_id: agent.id })));
  expect(await screen.findByText(/· Web researcher$/)).toBeInTheDocument();
  expect(screen.getByTestId("agent-avatar")).toHaveAttribute("aria-hidden", "true");
  // Named from the one list read (`listAgents`), never a read of the agent itself.
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "GET")).toHaveLength(0);
});

test("an agent the person may not read, once the list is in, reads \"Agent · not found\" in the warning tone", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Someone's agent" });
  await renderSignedIn(fake, () => content(step("agent.published", { agent_id: "agt_not_listed" })));
  await screen.findByTestId("agent-avatar");
  const missing = await screen.findByText("Agent · not found");
  expect(missing).toHaveClass("text-warning");
  expect(screen.queryByText(/Someone's agent/)).toBeNull();
});

test("a failed list read leaves the bare kind", async () => {
  const fake = new FakeApi();
  fake.failNext("GET", "/v1/agents", 500, "internal");
  await renderSignedIn(fake, () => content(step("agent.published", { agent_id: "agt_1" })));
  await waitFor(() => expect(fake.requests.some((r) => r.method === "GET" && r.path === "/v1/agents")).toBe(true));
  expect(screen.queryByText(/·/)).toBeNull();
});

test("an agent step with no agent yet reads \"Agent · choose one\"", () => {
  render(content(step("agent.published", {})));
  expect(screen.getByText("Agent · choose one")).toHaveClass("text-warning");
  expect(screen.queryByTestId("agent-avatar")).toBeNull();
});

test("an agent with an uploaded picture shows it in its step's tile, from the same list that names it", async () => {
  const realCreate = URL.createObjectURL;
  URL.createObjectURL = (() => "blob:picture-1") as typeof URL.createObjectURL;
  try {
    const fake = new FakeApi();
    const agent = fake.publishAgent({ name: "Web researcher" });
    const file = fake.plantAgentPicture(agent.id);
    await renderSignedIn(fake, () => (
      <>
        {content(step("agent.published", { agent_id: agent.id }))}
        {content({ ...step("agent.published", { agent_id: agent.id }), id: "again" })}
      </>
    ));
    await waitFor(() => expect(screen.getAllByTestId("agent-avatar-picture")).toHaveLength(2));
    for (const picture of screen.getAllByTestId("agent-avatar-picture")) expect(picture).toHaveAttribute("src", "blob:picture-1");
    // Two steps of the same agent: one list read and no read of the agent itself; the picture's size, link
    // and bytes read once each.
    expect(fake.requests.filter((r) => r.method === "GET" && r.path === "/v1/agents")).toHaveLength(1);
    expect(fake.requestsTo(`/v1/agents/${agent.id}`, "GET")).toHaveLength(0);
    expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}`)).toHaveLength(1);
    expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(1);
    expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}/content`)).toHaveLength(1);
  } finally {
    URL.createObjectURL = realCreate;
  }
});
