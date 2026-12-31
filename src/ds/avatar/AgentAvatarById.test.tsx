// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** `AgentAvatarById` and the sizes of `AgentStepAvatar`: an agent's avatar from its id alone. */
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../../screens/harness";
import { AgentAvatarById } from "./AgentAvatarById";
import { AgentStepAvatar } from "./AgentStep";
import { robotFeatures } from "./robot";

const realCreate = URL.createObjectURL;
beforeEach(() => {
  URL.createObjectURL = (() => "blob:picture") as typeof URL.createObjectURL;
});
afterEach(() => {
  URL.createObjectURL = realCreate;
});

test("without an API it draws the agent's robot from the id, at the size asked, and reads nothing", () => {
  render(<AgentAvatarById agentId="agt_42" size={20} />);
  const avatar = screen.getByTestId("agent-avatar");
  expect(avatar).toHaveAttribute("data-hue", String(robotFeatures("agt_42").hue));
  expect(avatar).toHaveAttribute("aria-hidden", "true");
  expect(avatar).toHaveClass("size-5");
  expect(screen.getByTestId("agent-avatar-robot")).toBeInTheDocument();
});

test("with an API it finds the agent's uploaded picture in the agent directory", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  // A stored seed other than the id: the robot under the picture is the seed's (#339).
  agent.avatar_seed = "robot-seed-b";
  expect(robotFeatures(agent.avatar_seed).hue).not.toBe(robotFeatures(agent.id).hue);
  fake.plantAgentPicture(agent.id);
  await renderSignedIn(fake, () => <AgentAvatarById agentId={agent.id} />);
  const picture = await screen.findByTestId("agent-avatar-picture", undefined, { timeout: 8_000 });
  expect(picture).toHaveAttribute("src", "blob:picture");
  expect(screen.getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures("robot-seed-b").hue));
  expect(screen.getByTestId("agent-avatar")).toHaveClass("size-5");
}, 20_000);

test("an agent the person may not read keeps its robot, with no read by id", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <AgentAvatarById agentId="agt_hidden" size={16} />);
  await waitFor(() => expect(fake.requests.some((r) => r.method === "GET" && r.path === "/v1/agents")).toBe(true));
  // Its seed comes from the robot lookup (an id it does not know draws the id's robot), never from a read of the agent.
  await waitFor(() => expect(screen.getByTestId("agent-avatar-robot")).toBeInTheDocument(), { timeout: 8_000 });
  expect(screen.queryByTestId("agent-avatar-picture")).toBeNull();
  expect(fake.requests.filter((r) => r.method === "GET" && r.path.startsWith("/v1/agents/"))).toHaveLength(0);
});

test("a workflow step's avatar keeps 32 px by default and takes 16 or 20 inline", () => {
  const { rerender } = render(<AgentStepAvatar agentId="agt_1" />);
  expect(screen.getByTestId("agent-avatar")).toHaveClass("size-8");
  rerender(<AgentStepAvatar agentId="agt_1" size={16} />);
  expect(screen.getByTestId("agent-avatar")).toHaveClass("size-4");
  rerender(<AgentStepAvatar agentId="agt_1" size={20} className="extra" />);
  expect(screen.getByTestId("agent-avatar")).toHaveClass("size-5", "extra");
});
