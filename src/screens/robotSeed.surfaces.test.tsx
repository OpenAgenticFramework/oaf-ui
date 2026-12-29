// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Every surface draws an agent's robot from its stored seed (`avatar_seed`, glue OpenAgenticFramework#240), not from
 * its id: one test per family of places, each with an agent whose seed draws another robot than its id would (another
 * hue and another head). The list, a place that knows only the id (the agent directory), the runs (the readable
 * list) and the agent page with its chat.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi, type FakeAgent } from "../api/fake";
import { AgentAvatarById, AgentStepAvatar, robot, robotFeatures } from "../ds/avatar";
import { renderSignedIn } from "./harness";
import AgentProfile from "./m06/AgentProfile";
import AgentsList from "./m06/AgentsList";
import "./m06/agentPageTest";
import RunsList from "./m09/RunsList";

/** A seed whose robot has another hue and another head than `id`'s. */
function otherSeed(id: string): string {
  const mine = robotFeatures(id);
  for (let i = 0; ; i += 1) {
    const seed = `rbt_${i.toString(16).padStart(16, "0")}`;
    const f = robotFeatures(seed);
    if (f.hue !== mine.hue && f.head !== mine.head) return seed;
  }
}

/** The agent, planted with a seed of its own. */
function seeded(agent: FakeAgent): string {
  const seed = otherSeed(agent.id);
  agent.avatar_seed = seed;
  return seed;
}

/** Whether the avatar draws `seed`'s robot at `size`: its hue and every path of the drawing. */
function drawsSeed(avatar: HTMLElement, seed: string, size: number) {
  expect(avatar).toHaveAttribute("data-hue", String(robotFeatures(seed).hue));
  const paths = [...avatar.querySelectorAll("path")].map((p) => p.getAttribute("d"));
  expect(paths).toEqual(robot(seed, size).shapes.flatMap((s) => (s.tag === "path" ? [s.d] : [])));
}

test("the agents list draws each card's robot from the agent's seed", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const seed = seeded(agent);
  await renderSignedIn(fake, () => <AgentsList />);
  const link = await screen.findByRole("link", { name: "Support bot" }, { timeout: 8_000 });
  const card = screen.getAllByRole("listitem").find((item) => item.contains(link))!;
  drawsSeed(within(card).getByTestId("agent-avatar"), seed, 32);
}, 20_000);

test("a place that knows only the id draws the seed from the agent directory, the id's robot until then", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const seed = seeded(agent);
  await renderSignedIn(fake, () => (
    <>
      <span data-testid="by-id">
        <AgentAvatarById agentId={agent.id} size={20} />
      </span>
      <span data-testid="step">
        <AgentStepAvatar agentId={agent.id} size={16} />
      </span>
    </>
  ));
  await waitFor(() => drawsSeed(within(screen.getByTestId("by-id")).getByTestId("agent-avatar"), seed, 20), { timeout: 8_000 });
  drawsSeed(within(screen.getByTestId("step")).getByTestId("agent-avatar"), seed, 16);
}, 20_000);

test("the runs list draws an agent's run with the agent's seed", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const seed = seeded(agent);
  fake.plantRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunsList />);
  const title = await screen.findByTestId("run-title", undefined, { timeout: 8_000 });
  await waitFor(() => drawsSeed(within(title).getByTestId("agent-avatar"), seed, 20), { timeout: 8_000 });
}, 20_000);

test("the agent page draws the seed in its head, its diagram node and each answer in chat", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  const seed = seeded(agent);
  fake.threadAnswer = () => "Lima.";
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} lockRenewMs={40} lockPollMs={25} pollMs={5} />);
  const head = await waitFor(
    () => {
      const el = document.querySelector<HTMLElement>('.oaf-panel-head [data-testid="agent-avatar"]');
      expect(el).not.toBeNull();
      return el!;
    },
    { timeout: 8_000 },
  );
  drawsSeed(head, seed, 32);
  drawsSeed(document.querySelector<HTMLElement>('[data-node-id="agent"] [data-testid="agent-avatar"]')!, seed, 28);

  const box = (await screen.findByLabelText("Your message", undefined, { timeout: 8_000 })) as HTMLTextAreaElement;
  await waitFor(() => expect(box.disabled).toBe(false), { timeout: 8_000 });
  await userEvent.type(box, "Where is Lima?");
  const send = screen.getByRole("button", { name: "Send" });
  await waitFor(() => expect(send.hasAttribute("disabled")).toBe(false), { timeout: 8_000 });
  await userEvent.click(send);
  const answer = await waitFor(
    () => {
      const el = document.querySelector<HTMLElement>('li[data-role="assistant"] [data-testid="agent-avatar"]');
      expect(el).not.toBeNull();
      return el!;
    },
    { timeout: 8_000 },
  );
  drawsSeed(answer, seed, 20);
}, 30_000);
