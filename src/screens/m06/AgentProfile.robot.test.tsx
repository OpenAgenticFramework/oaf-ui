// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The robot on the agent page** (intent 3.5, review of oaf-ui#348): metadata, not draft content. Another robot and
 * Back save at once on their own write with only `avatar_seed`, never as an unpublished change and never held by
 * another field's validation; the head, the diagram and the Picture field draw the same robot; the reads elsewhere
 * follow the saved seed; and only the latest choice moves the page when answers come back late.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi, type RecordedRequest } from "../../api/fake";
import { createQueryClient } from "../../api/react";
import { AGENT_ROBOT_KEY, AgentRobotAvatar } from "../../ds/avatar";
import { provideQueryClient, renderSignedIn } from "../harness";
import { TARGET_NAMES_KEY } from "../m05/data";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, fillIn, openSection } from "./agentPageTest";
import { forgetAllRobots, noteRobotTaken } from "./robotSeeds";

beforeEach(() => forgetAllRobots());
afterEach(() => window.history.pushState(null, "", "/"));

const FAST = { pollMs: 5, ...AUTOSAVE };

async function openAgent(fake: FakeApi, agent: ReturnType<FakeApi["draftAgent"]>, extra?: () => ReactNode) {
  await renderSignedIn(fake, () => (
    <>
      <AgentProfile agentId={agent.id} {...FAST} />
      {extra?.()}
    </>
  ));
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: agent.name });
  await waitFor(() => expect(within(screen.getByTestId("agent-picture-field")).getByRole("button", { name: "Another robot" })).not.toHaveAttribute("aria-busy"), { timeout: 8_000 });
}

const robotWrites = (fake: FakeApi, agentId: string) =>
  fake
    .requestsTo(`/v1/agents/${agentId}`, "PATCH")
    .map((r) => r.body as Record<string, unknown>)
    .filter((body) => "avatar_seed" in body);
/** The Picture field as drawn now (taking the lock draws the section again). */
const pictureField = () => screen.getByTestId("agent-picture-field");
const fieldSeed = () => within(pictureField()).getByTestId("robot-row-robot").getAttribute("data-seed")!;
const pressInField = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(within(pictureField()).getByRole("button", { name }));
/** How an avatar is drawn: its hue and its shapes. */
const drawing = (el: Element) => `${el.getAttribute("data-hue")}|${el.querySelector("svg")?.innerHTML ?? ""}`;
/** The head's robot (the page's h1 row). */
const headAvatar = () => document.querySelector(".oaf-panel-head__leading [data-testid=agent-avatar]")!;

test("another robot saves on its own write, only the seed, and the head, diagram and field draw it", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  await openAgent(fake, agent);
  const first = agent.avatar_seed;
  await pressInField(user, "Another robot");
  await waitFor(() => expect(fieldSeed()).not.toBe(first));
  const picked = fieldSeed();
  await waitFor(() => expect(robotWrites(fake, agent.id)).toEqual([{ avatar_seed: picked }]));
  // Focus stays on the pressed button, also once the change took the lock.
  await waitFor(() => expect(within(pictureField()).getByRole("button", { name: "Another robot" })).toHaveFocus());
  await waitFor(() => expect(fake.agents.find((a) => a.id === agent.id)!.avatar_seed).toBe(picked));
  const shown = drawing(within(within(pictureField()).getByTestId("robot-row-robot")).getByTestId("agent-avatar"));
  expect(drawing(headAvatar())).toBe(shown);
  expect(drawing(document.querySelector('[data-node-id="agent"] [data-testid=agent-avatar]')!)).toBe(shown);
  // Back saves on its own too.
  await pressInField(user, "Back to the previous one");
  await waitFor(() => expect(robotWrites(fake, agent.id)).toEqual([{ avatar_seed: picked }, { avatar_seed: first }]));
}, 20_000);

test("a robot change on a published agent is not an unpublished change", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.publishAgent({ name: "Support bot" });
  await openAgent(fake, agent);
  expect(document.querySelector('[data-flag="draft"]')).toBeNull();
  const first = agent.avatar_seed;
  await pressInField(user, "Another robot");
  await waitFor(() => expect(robotWrites(fake, agent.id)).toHaveLength(1));
  await waitFor(() => expect(fieldSeed()).not.toBe(first));
  await waitFor(() => expect(fake.agents.find((a) => a.id === agent.id)!.avatar_seed).toBe(fieldSeed()));
  expect(document.querySelector('[data-flag="draft"]')).toBeNull();
  expect(screen.queryByTestId("unpublished-changes")).toBeNull();
  // Nothing to publish: the lock the robot took does not offer Publish.
  expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
}, 20_000);

test("a field the screen refuses does not hold the robot's save", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  await openAgent(fake, agent);
  // A name left empty is refused: the draft is not written.
  await fillIn(user, screen.getAllByRole("textbox", { name: "Name" })[0], "");
  await pressInField(user, "Another robot");
  await waitFor(() => expect(robotWrites(fake, agent.id)).toEqual([{ avatar_seed: fieldSeed() }]));
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH").every((r) => !("name" in (r.body as object)))).toBe(true);
}, 20_000);

test("the saved seed reaches the reads elsewhere: the robot by id and a connection's users", async () => {
  const fake = new FakeApi();
  const client = createQueryClient();
  provideQueryClient(fake, client);
  client.setQueryData(TARGET_NAMES_KEY, new Map());
  const user = userEvent.setup();
  // An id the lookup takes (the service's form), so the second surface reads the robot by id.
  const agent = fake.draftAgentWithServiceId("Open draft");
  // A second surface drawing the robot by id, its lookup already warm.
  await openAgent(fake, agent, () => (
    <span data-testid="elsewhere">
      <AgentRobotAvatar agentId={agent.id} size={24} />
    </span>
  ));
  const elsewhere = () => within(screen.getByTestId("elsewhere")).getByTestId("agent-avatar");
  await waitFor(() => expect(elsewhere()).not.toHaveAttribute("data-pending"));
  const before = drawing(elsewhere());
  const first = agent.avatar_seed;
  await pressInField(user, "Another robot");
  await waitFor(() => expect(fieldSeed()).not.toBe(first));
  const picked = fieldSeed();
  await waitFor(() => expect(fake.agents.find((a) => a.id === agent.id)!.avatar_seed).toBe(picked));
  await waitFor(() => expect(client.getQueryData([...AGENT_ROBOT_KEY, agent.id])).toBe(picked));
  await waitFor(() => expect(drawing(elsewhere())).not.toBe(before));
  expect(drawing(elsewhere())).toBe(drawing(headAvatar()));
  await waitFor(() => expect(client.getQueryState(TARGET_NAMES_KEY)?.isInvalidated).toBe(true));
}, 20_000);

test("answers that come back late follow the latest choice: A, then B (replaced), then C", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  await openAgent(fake, agent);
  const a = agent.avatar_seed;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  // B's write is held, then answered with a free robot instead (another agent took B meanwhile).
  fake.on("PATCH", `/v1/agents/${agent.id}`, async (req: RecordedRequest) => {
    await gate;
    fake.robotTakenNext = true;
    return fake.answerUnheld(req);
  });
  // C's write is held too, so the moment between B's answer and C's is seen.
  let releaseC!: () => void;
  const gateC = new Promise<void>((resolve) => (releaseC = resolve));
  fake.on("PATCH", `/v1/agents/${agent.id}`, async (req: RecordedRequest) => {
    await gateC;
    return fake.answerUnheld(req);
  });
  await pressInField(user, "Another robot");
  await waitFor(() => expect(fieldSeed()).not.toBe(a));
  const b = fieldSeed();
  await pressInField(user, "Another robot");
  await waitFor(() => expect(fieldSeed()).not.toBe(b));
  const c = fieldSeed();
  release();
  // Two writes, one after the other (B's, then C's with the revision B's answered).
  await waitFor(() => expect(robotWrites(fake, agent.id)).toHaveLength(2));
  expect(robotWrites(fake, agent.id)[1]).toEqual({ avatar_seed: c });
  // B's answer is in and C's is not: B's replacement says nothing, as C is the choice shown.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fieldSeed()).toBe(c);
  expect(screen.queryByTestId("robot-taken")).toBeNull();
  releaseC();
  await waitFor(() => expect(fake.agents.find((x) => x.id === agent.id)!.avatar_seed).toBe(c));
  // C stays shown throughout, with no note: B's late answer moved nothing.
  expect(fieldSeed()).toBe(c);
  expect(screen.queryByTestId("robot-taken")).toBeNull();
  // B is taken: Back skips it, to A.
  await pressInField(user, "Back to the previous one");
  await waitFor(() => expect(fieldSeed()).toBe(a));
}, 20_000);

test("the taken notice shows beside the robot in the head of the page the person lands on", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Open draft");
  noteRobotTaken(agent.id, "rbt_0000000000000001");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: agent.name });
  const head = document.querySelector(".oaf-panel-head")!;
  expect(within(head as HTMLElement).getByTestId("robot-taken")).toHaveTextContent("Another agent took that robot just before. This free one was saved instead.");
});

test("the head says the robot was taken once, on arrival, and only the Picture field's note is a live region", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Open draft");
  noteRobotTaken(agent.id, "rbt_0000000000000001");
  const first = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: agent.name });
  const head = document.querySelector(".oaf-panel-head") as HTMLElement;
  expect(within(head).getByTestId("robot-taken")).toBeVisible();
  // With the Picture field open the sentence is there twice, but read as a status once.
  const notes = screen.getAllByTestId("robot-taken");
  expect(notes).toHaveLength(2);
  expect(notes.filter((note) => note.getAttribute("role") === "status")).toHaveLength(1);
  expect(within(pictureField()).getByTestId("robot-taken")).toHaveAttribute("role", "status");
  first.unmount();
  // A later visit: the head says nothing more.
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: agent.name });
  expect(within(document.querySelector(".oaf-panel-head") as HTMLElement).queryByTestId("robot-taken")).toBeNull();
}, 20_000);

test("a lock taken only for the robot's write is given back after it, so nobody else is left read-only", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  await openAgent(fake, agent);
  const first = agent.avatar_seed;
  await pressInField(user, "Another robot");
  await waitFor(() => expect(fieldSeed()).not.toBe(first));
  await waitFor(() => expect(fake.agents.find((a) => a.id === agent.id)!.avatar_seed).toBe(fieldSeed()));
  await waitFor(() => expect(fake.lockCalls.release).toBeGreaterThanOrEqual(1));
  expect(fake.agentLocks.has(agent.id)).toBe(false);
  // The person can still edit: typing takes the lock again and saves.
  await fillIn(user, screen.getAllByRole("textbox", { name: "Name" })[0], "Renamed draft");
  await waitFor(() => expect(fake.agents.find((a) => a.id === agent.id)!.name).toBe("Renamed draft"), { timeout: 8_000 });
}, 20_000);

test("a lock held for edits already is kept after the robot's write", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  const agent = fake.draftAgent("Open draft");
  await openAgent(fake, agent);
  await fillIn(user, screen.getAllByRole("textbox", { name: "Name" })[0], "Renamed draft");
  await waitFor(() => expect(fake.agents.find((a) => a.id === agent.id)!.name).toBe("Renamed draft"), { timeout: 8_000 });
  const released = fake.lockCalls.release;
  const first = agent.avatar_seed;
  await pressInField(user, "Another robot");
  await waitFor(() => expect(fake.agents.find((a) => a.id === agent.id)!.avatar_seed).not.toBe(first));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fake.lockCalls.release).toBe(released);
  expect(fake.agentLocks.has(agent.id)).toBe(true);
}, 20_000);
