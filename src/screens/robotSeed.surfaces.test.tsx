// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Every surface draws an agent's robot from its stored seed (`avatar_seed`, glue OpenAgenticFramework#240), not from
 * its id: one test per family of places, each with an agent whose seed draws another robot than its id would (another
 * hue and another head). The list, a place that knows only the id (the agent directory), the runs (the readable
 * list) and the agent page with its chat.
 *
 * The places that hold the agent's seed themselves (approvals, a connection's users, sub-agents, a Home row, the chat
 * panel's and the Run button's answers) are drawn over a directory that answers a decoy seed for the same agent: an
 * avatar that dropped the seed it was given would find the decoy by id and draw it, so each test fails then.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi, type FakeAgent } from "../api/fake";
import { createQueryClient } from "../api/react";
import { AGENT_DIRECTORY_KEY, AgentAvatarById, AgentStepAvatar, robot, robotFeatures, type DirectoryEntry } from "../ds/avatar";
import { provideQueryClient, renderSignedIn } from "./harness";
import Home from "./home/Home";
import ConnectionPage from "./m05/ConnectionPage";
import { ChildAgents } from "./m06/ChildAgents";
import { RunAgent } from "./m06/RunAgent";
import PendingActions from "./m09/PendingActions";
import AgentProfile from "./m06/AgentProfile";
import AgentsList from "./m06/AgentsList";
import { fillIn } from "./m06/agentPageTest";
import RunsList from "./m09/RunsList";

/** A seed whose robot has another hue and another head than each of `ids`' robots. */
function otherSeed(...ids: string[]): string {
  const theirs = ids.map((id) => robotFeatures(id));
  for (let i = 0; ; i += 1) {
    const seed = `rbt_${i.toString(16).padStart(16, "0")}`;
    const f = robotFeatures(seed);
    if (theirs.every((t) => f.hue !== t.hue && f.head !== t.head)) return seed;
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

/**
 * A cache whose agent directory already answers each of `agents` with a decoy seed (another robot than its seed and
 * its id), so an avatar that lost the seed its place gave it draws the decoy, not the agent's robot.
 */
function decoyDirectory(fake: FakeApi, agents: FakeAgent[]) {
  const client = createQueryClient();
  const entries = new Map<string, DirectoryEntry>(
    agents.map((a) => [a.id, { name: a.name, robotSeed: otherSeed(a.id, a.avatar_seed), pictureFileId: null, published: true, version: 1 }]),
  );
  client.setQueryData(AGENT_DIRECTORY_KEY, entries);
  provideQueryClient(fake, client);
}

test("the approvals list draws what waits with the agent's seed", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Report bot" });
  const seed = seeded(agent);
  fake.plantWaitingRun({ agentId: agent.id, action: { subject: "Send the weekly report" } });
  decoyDirectory(fake, [agent]);
  await renderSignedIn(fake, () => <PendingActions />);
  const meta = await screen.findByTestId("pending-meta", undefined, { timeout: 8_000 });
  await waitFor(() => drawsSeed(within(meta).getByTestId("agent-avatar"), seed, 20), { timeout: 8_000 });
}, 20_000);

test("a connection's users and the agents offered to add are drawn with each agent's seed", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const user = fake.publishAgent({ name: "Forecaster" });
  const offered = fake.publishAgent({ name: "Reporter" });
  const userSeed = seeded(user);
  const offeredSeed = seeded(offered);
  const weather = fake.connections.plant({ name: "Weather API", kind: "http_api_key", status: "ok", assignment_required: true });
  fake.connections.plantAssignment(weather.id, { target_kind: "agent", target_id: user.id });
  decoyDirectory(fake, [user, offered]);
  await renderSignedIn(fake, () => <ConnectionPage connectionId={weather.id} />);
  const block = within(await screen.findByRole("region", { name: "Who may use this" }, { timeout: 8_000 }));
  const list = await block.findByRole("list", { name: "Agents and workflows that may use it" });
  await waitFor(() => drawsSeed(within(within(list).getByText("Forecaster").closest("li")!).getByTestId("agent-avatar"), userSeed, 20), { timeout: 8_000 });
  await userEvent.setup().click(block.getByRole("combobox", { name: "Agent or workflow" }));
  const option = await screen.findByRole("option", { name: "Agent: Reporter" });
  drawsSeed(within(option).getByTestId("agent-avatar"), offeredSeed, 20);
}, 20_000);

test("a sub-agent's row and each agent offered to add are drawn with the agent's seed", async () => {
  const fake = new FakeApi();
  const parent = fake.publishAgent({ name: "Coordinator" });
  const chosen = fake.publishAgent({ name: "Summarizer" });
  const offered = fake.publishAgent({ name: "Translator" });
  const chosenSeed = seeded(chosen);
  const offeredSeed = seeded(offered);
  decoyDirectory(fake, [chosen, offered]);
  await renderSignedIn(fake, () => <ChildAgents agentId={parent.id} chosen={[chosen.id]} frozen={undefined} editable onChange={() => undefined} />);
  const link = await screen.findByRole("link", { name: "Summarizer" }, { timeout: 8_000 });
  await waitFor(() => drawsSeed(within(link.closest("[data-testid=child-agent]") as HTMLElement).getByTestId("agent-avatar"), chosenSeed, 20), { timeout: 8_000 });
  await userEvent.setup().click(screen.getByRole("combobox", { name: "Add an agent" }));
  const option = await screen.findByRole("option", { name: "Translator" });
  drawsSeed(within(option).getByTestId("agent-avatar"), offeredSeed, 20);
}, 20_000);

test("a Home draft row is drawn with the agent's seed", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "owner" };
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  const draft = fake.draftAgent("Email replies");
  const seed = seeded(draft);
  decoyDirectory(fake, [draft]);
  await renderSignedIn(fake, () => <Home />);
  const list = await within(await screen.findByTestId("home-since", undefined, { timeout: 8_000 })).findByRole("list", { name: "Drafts" }, { timeout: 8_000 });
  const row = within(list).getByText("Email replies, half built").closest("li")!;
  await waitFor(() => drawsSeed(within(row).getByTestId("agent-avatar"), seed, 20), { timeout: 8_000 });
}, 20_000);

test("the chat panel's answer to a draft's test run is drawn with the agent's seed", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  const seed = seeded(agent);
  window.localStorage.setItem(`oaf.chatTarget.${agent.id}`, "draft");
  decoyDirectory(fake, [agent]);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} lockRenewMs={40} lockPollMs={25} pollMs={5} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" }, { timeout: 8_000 });
  const composer = screen.getByRole("form", { name: /draft$/ });
  const user = userEvent.setup();
  await fillIn(user, within(composer).getByLabelText("Your message"), "Sort this one.");
  await user.click(within(composer).getByRole("button", { name: "Send" }));
  const card = await within(await screen.findByTestId("draft-turn", undefined, { timeout: 8_000 })).findByTestId("live-run", undefined, { timeout: 8_000 });
  await waitFor(() => drawsSeed(within(card).getByTestId("agent-avatar"), seed, 20), { timeout: 8_000 });
  window.localStorage.removeItem(`oaf.chatTarget.${agent.id}`);
}, 30_000);

test("the Run button's live answer is drawn with the agent's seed", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  const agent = fake.publishAgent({ name: "Website to CSV" });
  const seed = seeded(agent);
  decoyDirectory(fake, [agent]);
  await renderSignedIn(fake, () => <RunAgent agent={{ ...fake.agents.find((a) => a.id === agent.id)!, lock: null }} version={1} inputSchema={null} />);
  const user = userEvent.setup();
  const run = await screen.findByRole("button", { name: "Run" }, { timeout: 8_000 });
  await waitFor(() => expect(run).toBeEnabled());
  await user.click(run);
  const dialog = await screen.findByRole("dialog", { name: "Run Website to CSV" });
  await user.type(within(dialog).getByLabelText("Message"), "https://example.com");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  const live = within(await screen.findByTestId("run-started", undefined, { timeout: 8_000 })).getByTestId("live-run");
  await waitFor(() => drawsSeed(within(live).getByTestId("agent-avatar"), seed, 20), { timeout: 8_000 });
}, 30_000);
