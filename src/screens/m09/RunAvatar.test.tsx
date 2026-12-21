// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * An agent's uploaded picture in the runs list and on a run's page (`src/ds/avatar`). Both already read
 * `listAgents` for the names (`readable.ts`), and `AgentSummary` carries `avatar_file_id`, so the picture
 * costs no read of the agent: one size read, one link and one read of the bytes for the session, shared
 * by every row.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import RunsList from "./RunsList";
import RunView from "./RunView";

const realCreate = URL.createObjectURL;
beforeEach(() => {
  let n = 0;
  URL.createObjectURL = (() => `blob:picture-${(n += 1)}`) as typeof URL.createObjectURL;
});
afterEach(() => {
  URL.createObjectURL = realCreate;
});

const agentReads = (fake: FakeApi) => fake.requests.filter((r) => r.method === "GET" && /^\/v1\/agents\/[^/]+$/.test(r.path));

test("runs of an agent with a picture show it in every row, read once; an agent without one keeps its robot", async () => {
  const fake = new FakeApi();
  const pictured = fake.publishAgent({ name: "Support bot" });
  const plain = fake.publishAgent({ name: "Billing bot" });
  const file = fake.plantAgentPicture(pictured.id);
  fake.plantRun({ agentId: pictured.id });
  fake.plantRun({ agentId: pictured.id });
  fake.plantRun({ agentId: plain.id });
  await renderSignedIn(fake, () => <RunsList />);

  await waitFor(() => expect(screen.getAllByTestId("agent-avatar-picture")).toHaveLength(2), { timeout: 8_000 });
  for (const picture of screen.getAllByTestId("agent-avatar-picture")) {
    expect(picture).toHaveAttribute("src", "blob:picture-1");
    expect(picture).toHaveAttribute("alt", "");
    expect(within(picture.closest('[data-testid="run-title"]') as HTMLElement).getByTestId("run-agent")).toHaveTextContent("Support bot");
  }
  const plainTitle = screen.getAllByTestId("run-title").find((title) => within(title).queryByText("Billing bot"));
  expect(plainTitle).toBeDefined();
  expect(within(plainTitle!).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(within(plainTitle!).queryByTestId("agent-avatar-picture")).toBeNull();

  expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}`)).toHaveLength(1);
  expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(1);
  expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}/content`)).toHaveLength(1);
  // The picture's id came with the list: no agent was read by id for it.
  expect(agentReads(fake)).toHaveLength(0);
}, 20_000);

test("a run's page shows the agent's picture on its meta line", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const file = fake.plantAgentPicture(agent.id);
  const runId = fake.plantRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunView runId={runId} pollMs={5} />);

  const picture = await screen.findByTestId("agent-avatar-picture", undefined, { timeout: 8_000 });
  expect(picture).toHaveAttribute("src", "blob:picture-1");
  expect(picture.closest('[data-testid="agent-avatar"]')).toHaveAttribute("aria-hidden", "true");
  expect(await screen.findByTestId("run-agent-link")).toHaveTextContent("Support bot");
  expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}`)).toHaveLength(1);
  expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(1);
}, 20_000);
