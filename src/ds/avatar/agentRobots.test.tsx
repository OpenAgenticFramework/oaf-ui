// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * An agent known only by id is never drawn with the wrong robot first (`agentRobots.ts`, review of oaf-ui#339): the
 * empty tile until the directory or `lookupAgentRobots` answers, the seed's robot after; one lookup for the ids of
 * one moment; the id's robot only for an id nobody knows.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../../screens/harness";
import { AgentAvatarById } from "./AgentAvatarById";
import { AgentRobotAvatar } from "./AgentRobotAvatar";
import { robotFeatures } from "./robot";

/** A seed whose robot has another hue than `id`'s. */
function otherSeed(id: string): string {
  for (let i = 0; ; i += 1) {
    const seed = `rbt_${i.toString(16).padStart(16, "0")}`;
    if (robotFeatures(seed).hue !== robotFeatures(id).hue) return seed;
  }
}

const LOOKUP = "/v1/agents/robots";

test("while the directory has not answered, the avatar is its empty tile at the same size, then the seed's robot", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  agent.avatar_seed = otherSeed(agent.id);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("GET", "/v1/agents", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <AgentAvatarById agentId={agent.id} size={20} />);
  const tile = screen.getByTestId("agent-avatar");
  expect(tile).toHaveAttribute("data-pending", "true");
  expect(tile).toHaveAttribute("aria-hidden", "true");
  expect(tile).toHaveClass("size-5");
  expect(tile.querySelector("svg")).toBeNull();
  release();
  await waitFor(() => expect(screen.getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures(agent.avatar_seed).hue)), { timeout: 8_000 });
  expect(screen.getByTestId("agent-avatar")).not.toHaveAttribute("data-pending");
  expect(fake.lookupCalls).toHaveLength(0);
}, 20_000);

test("agents the person may not read get their seed from one lookup, the empty tile meanwhile", async () => {
  const fake = new FakeApi();
  fake.foreignRobots.set("agt_11111111111111111111111111111111", otherSeed("agt_11111111111111111111111111111111"));
  fake.foreignRobots.set("agt_22222222222222222222222222222222", otherSeed("agt_22222222222222222222222222222222"));
  await renderSignedIn(fake, () => (
    <>
      <span data-testid="one">
        <AgentAvatarById agentId="agt_11111111111111111111111111111111" />
      </span>
      <span data-testid="two">
        <AgentAvatarById agentId="agt_22222222222222222222222222222222" size={16} />
      </span>
      <span data-testid="again">
        <AgentAvatarById agentId="agt_11111111111111111111111111111111" size={16} />
      </span>
    </>
  ));
  for (const [box, id] of [["one", "agt_11111111111111111111111111111111"], ["two", "agt_22222222222222222222222222222222"], ["again", "agt_11111111111111111111111111111111"]] as const) {
    await waitFor(() => expect(within(screen.getByTestId(box)).getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures(fake.foreignRobots.get(id)!).hue)), { timeout: 8_000 });
  }
  // One request for both ids (asked in the same moment, once the directory said it does not have them), each once.
  expect(fake.lookupCalls).toEqual([["agt_11111111111111111111111111111111", "agt_22222222222222222222222222222222"]]);
  expect(fake.requests.filter((r) => r.path === LOOKUP)).toHaveLength(1);
}, 20_000);

test("an id the lookup does not know, or a lookup that fails, draws the robot of the id", async () => {
  const fake = new FakeApi();
  fake.failNext("POST", LOOKUP, 503, "service.unavailable");
  await renderSignedIn(fake, () => <AgentAvatarById agentId="agt_33333333333333333333333333333333" />);
  await waitFor(() => expect(screen.getByTestId("agent-avatar-robot")).toBeInTheDocument(), { timeout: 8_000 });
  expect(screen.getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures("agt_33333333333333333333333333333333").hue));

  const other = new FakeApi();
  await renderSignedIn(other, () => (
    <span data-testid="unknown">
      <AgentAvatarById agentId="agt_44444444444444444444444444444444" />
    </span>
  ));
  const unknown = within(screen.getByTestId("unknown"));
  await waitFor(() => expect(unknown.getByTestId("agent-avatar-robot")).toBeInTheDocument(), { timeout: 8_000 });
  expect(unknown.getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures("agt_44444444444444444444444444444444").hue));
  expect(other.lookupCalls).toEqual([["agt_44444444444444444444444444444444"]]);
}, 20_000);

test("an id that is not a well-formed agent id is never sent to the lookup, and draws its own robot", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <AgentRobotAvatar agentId="agt_1" robotSeed={null} size={20} />);
  expect(screen.getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures("agt_1").hue));
  expect(fake.requests.filter((r) => r.path === LOOKUP)).toHaveLength(0);
});

test("a place that holds the seed draws it at once and asks nothing", async () => {
  const fake = new FakeApi();
  const seed = otherSeed("agt_7");
  await renderSignedIn(fake, () => <AgentRobotAvatar agentId="agt_7" robotSeed={seed} size={20} />);
  expect(screen.getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures(seed).hue));
  expect(fake.lookupCalls).toHaveLength(0);
  expect(fake.requests.filter((r) => r.path === "/v1/agents")).toHaveLength(0);
});
