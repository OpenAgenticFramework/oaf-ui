// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent cards show an agent's uploaded picture (`src/ds/avatar`): `listAgents` carries each agent's
 * `avatar_file_id`, so no agent is read by id for it. The robot shows first and stays for an agent
 * without a picture; each picture is one size read, one link and one read of its bytes for the session,
 * however often it is drawn.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentsList from "./AgentsList";

const realCreate = URL.createObjectURL;
beforeEach(() => {
  let n = 0;
  URL.createObjectURL = (() => `blob:picture-${(n += 1)}`) as typeof URL.createObjectURL;
});
afterEach(() => {
  URL.createObjectURL = realCreate;
  window.history.replaceState(null, "", "/");
});

const card = (name: string) => screen.getAllByRole("listitem").find((item) => within(item).queryByRole("link", { name }))!;

test("a card shows the agent's uploaded picture once loaded, the robot before and for agents without one", async () => {
  const fake = new FakeApi();
  const pictured = fake.publishAgent({ name: "Support bot" });
  fake.publishAgent({ name: "Billing bot" });
  const file = fake.plantAgentPicture(pictured.id);
  await renderSignedIn(fake, () => <AgentsList />);

  await waitFor(() => expect(screen.getByRole("list", { name: "Agents" })).toBeVisible());
  const picture = await within(card("Support bot")).findByTestId("agent-avatar-picture", undefined, { timeout: 8_000 });
  expect(picture).toHaveAttribute("src", "blob:picture-1");
  expect(picture).toHaveAttribute("alt", "");
  // Until the picture has loaded, the robot holds the tile.
  expect(within(card("Support bot")).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  fireEvent.load(picture);
  await waitFor(() => expect(within(card("Support bot")).queryByTestId("agent-avatar-robot")).toBeNull());
  // The link's name is still only the agent's name.
  expect(within(card("Support bot")).getByRole("link", { name: "Support bot" })).toBeVisible();

  expect(within(card("Billing bot")).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(within(card("Billing bot")).queryByTestId("agent-avatar-picture")).toBeNull();

  expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}`)).toHaveLength(1);
  expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(1);
  expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}/content`)).toHaveLength(1);
  expect(fake.requests.filter((r) => r.method === "GET" && /^\/v1\/agents\/[^/]+$/.test(r.path))).toHaveLength(0);
}, 20_000);
