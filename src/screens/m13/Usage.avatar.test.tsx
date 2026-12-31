// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Settings > Usage names each agent version by the agent's avatar (TOKENS.md "Agent avatars"). An agent that
 * cannot be read (deleted since) keeps its row with its robot and "An agent you can't see": never its raw id.
 */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { robotFeatures } from "../../ds/avatar";
import { renderSignedIn } from "../harness";
import Usage from "./Usage";

test("a readable agent's row links its name after its avatar; an unreadable one shows its robot and no id", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "admin" };
  const provider = fake.addProvider({ kind: "anthropic", name: "Anthropic prod", status: "ok" });
  const agent = fake.publishAgent({ name: "Report bot" });
  // A stored seed other than the id: the row's robot is the seed's (#339), never one drawn from the id.
  agent.avatar_seed = "robot-seed-b";
  expect(robotFeatures(agent.avatar_seed).hue).not.toBe(robotFeatures(agent.id).hue);
  const gone = "agt_0123456789abcdef0123456789abcdef";
  const now = new Date().toISOString();
  fake.plantUsage({ provider_id: provider.id, version_ref: `agent:${agent.id}:1`, at: now, input_tokens: 100, output_tokens: 10, estimated_cost: "0.1" });
  fake.plantUsage({ provider_id: provider.id, version_ref: `agent:${gone}:3`, at: now, input_tokens: 50, output_tokens: 5, estimated_cost: "0.05" });
  await renderSignedIn(fake, () => <Usage />);

  await userEvent.setup().click(await screen.findByRole("tab", { name: "By agent" }));
  const table = await screen.findByRole("table", { name: "Usage by agent version" });
  const rowOf = (key: string) => table.querySelector<HTMLElement>(`tr[data-usage-key="${key}"]`)!;

  const readable = rowOf(`agent:${agent.id}:1`);
  expect(await within(readable).findByRole("link", { name: "Report bot" })).toHaveAttribute("href", `/agents/${agent.id}`);
  expect(within(readable).getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures("robot-seed-b").hue));

  const unreadable = rowOf(`agent:${gone}:3`);
  expect(await within(unreadable).findByText("An agent you can't see")).toBeVisible();
  expect(within(unreadable).getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures(gone).hue));
  expect(within(unreadable).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(unreadable).not.toHaveTextContent(gone);
  expect(within(unreadable).queryByRole("link")).toBeNull();
  expect(unreadable.querySelector("svg.lucide-bot")).toBeNull();
}, 20_000);
