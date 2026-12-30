// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The robot chosen before an agent exists, across the ways it is made (review of oaf-ui#348): New agent hands its
 * robot and history to a template's form, the made screen compares against the seed it sent, Copy from the agent's
 * menu shows the robot row too, and a short, empty or failed batch never leaves Another robot spinning.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import { UseStarter } from "../starters/UseStarter";
import { CopyAgent } from "./AgentActions";
import NewAgentDialog from "./NewAgentDialog";
import { RobotRow } from "./RobotChoice";
import { forgetAllRobots, useNewRobot, useRemembered } from "./robotSeeds";

beforeEach(() => forgetAllRobots());
afterEach(async () => {
  window.history.replaceState(null, "", "/");
  sessionStorage.clear();
  await i18n.changeLanguage("en");
});

const seedIn = (root: HTMLElement) => within(root).getByTestId("robot-row-robot").getAttribute("data-seed") ?? "";
const another = (root: HTMLElement) => within(root).getByRole("button", { name: "Another robot" });

/** A template that makes one agent but asks for more than the name, so New agent opens its form. */
function withAboutTemplate(fake: FakeApi) {
  const [, documents] = fake.starters.items;
  const about = { name: "about", kind: "text" as const, label: { en: "About", es: "Acerca de" }, required: true, connection_kinds: [] };
  fake.starters.items = [...fake.starters.items, { ...documents, slug: "answers-about", title: { en: "Answers about a topic", es: "Respuestas sobre un tema" }, fields: [...documents.fields, about] }];
  return "answers-about";
}

test("the robot chosen in New agent, and its history, go on in the template's form", async () => {
  const fake = new FakeApi();
  const slug = withAboutTemplate(fake);
  const user = userEvent.setup();
  const dialogView = await renderSignedIn(fake, () => <NewAgentDialog onClose={vi.fn()} initialWay="template" />);
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  await user.type(within(dialog).getByRole("textbox", { name: /^Name/ }), "Policy answers");
  await user.click(await within(within(dialog).getByRole("group", { name: "Template" })).findByRole("radio", { name: "Answers about a topic" }));
  await waitFor(() => expect(seedIn(dialog)).not.toBe(""), { timeout: 8_000 });
  const first = seedIn(dialog);
  await user.click(another(dialog));
  await waitFor(() => expect(seedIn(dialog)).not.toBe(first));
  const chosen = seedIn(dialog);
  await user.click(within(dialog).getByRole("button", { name: "Continue to the template" }));
  expect(window.location.pathname).toBe(`/templates/${slug}`);
  dialogView.unmount();

  await renderSignedIn(fake, () => <UseStarter slug={slug} />);
  const row = await screen.findByRole("group", { name: "Robot" }, { timeout: 8_000 });
  // The same robot, never a fresh one, and Back still leads to the one before it.
  expect(seedIn(row)).toBe(chosen);
  await user.type(screen.getByRole("textbox", { name: /^About/ }), "Leave policy");
  await user.click(within(row).getByRole("button", { name: "Back to the previous one" }));
  expect(seedIn(row)).toBe(first);
  await user.click(another(row));
  await waitFor(() => expect(seedIn(row)).not.toBe(first));
  const sent = seedIn(row);
  await user.click(screen.getByRole("button", { name: "Create agent" }));
  await screen.findByTestId("new-agent-robot", undefined, { timeout: 8_000 });
  expect(fake.requestsTo(`/v1/starters/${slug}/use`, "POST").map((r) => (r.body as { avatar_seed?: string }).avatar_seed)).toEqual([sent]);
  expect(fake.agents.at(-1)!.avatar_seed).toBe(sent);
  // Stored as sent: no note.
  expect(screen.queryByTestId("robot-taken")).toBeNull();
}, 30_000);

test("the made screen says the robot was replaced only against the seed it sent, and the ready line says it", async () => {
  const fake = new FakeApi();
  const slug = withAboutTemplate(fake);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <UseStarter slug={slug} />);
  const row = await screen.findByRole("group", { name: "Robot" }, { timeout: 8_000 });
  await waitFor(() => expect(seedIn(row)).not.toBe(""), { timeout: 8_000 });
  const sent = seedIn(row);
  await user.type(screen.getByRole("textbox", { name: /^Name/ }), "Leave answers");
  await user.type(screen.getByRole("textbox", { name: /^About/ }), "Leave policy");
  fake.robotTakenNext = true;
  await user.click(screen.getByRole("button", { name: "Create agent" }));
  const made = await screen.findByTestId("new-agent-robot", undefined, { timeout: 8_000 });
  expect(fake.agents.at(-1)!.avatar_seed).not.toBe(sent);
  expect(within(made).getByTestId("robot-taken")).toHaveTextContent("Another agent took that robot just before.");
  // The ready line takes focus and is read first: it says the replacement too.
  expect(screen.getByText(/is ready|ready/, { selector: "[role=status][tabindex='-1']" })).toHaveTextContent("Another agent took that robot just before.");
}, 30_000);

test("a template's form whose first batch never came sends no seed, and the made screen says nothing of a replacement", async () => {
  const fake = new FakeApi();
  const slug = withAboutTemplate(fake);
  fake.failNext("POST", "/v1/agents/robot-seeds", 503, "service.unavailable");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <UseStarter slug={slug} />);
  const row = await screen.findByRole("group", { name: "Robot" }, { timeout: 8_000 });
  // The read failed: Another robot stays enabled (a press reads again), never busy.
  await waitFor(() => expect(another(row)).not.toHaveAttribute("aria-busy"), { timeout: 8_000 });
  expect(another(row)).toBeEnabled();
  await user.type(screen.getByRole("textbox", { name: /^Name/ }), "Leave answers");
  await user.type(screen.getByRole("textbox", { name: /^About/ }), "Leave policy");
  await user.click(screen.getByRole("button", { name: "Create agent" }));
  await screen.findByTestId("new-agent-robot", undefined, { timeout: 8_000 });
  expect((fake.requestsTo(`/v1/starters/${slug}/use`, "POST")[0].body as { avatar_seed?: string }).avatar_seed).toBeUndefined();
  expect(screen.queryByTestId("robot-taken")).toBeNull();
}, 30_000);

/** Whether `agentId`'s page will say its robot was taken. */
function TakenProbe({ agentId }: { agentId: string }) {
  return <span data-testid="probe">{useRemembered(agentId).taken ? "taken" : "free"}</span>;
}

test("Copy from the agent's menu shows the robot row and sends the robot shown", async () => {
  const fake = new FakeApi();
  const original = fake.draftAgent("Research a topic");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <CopyAgent agent={original} open onOpenChange={() => undefined} />);
  const dialog = await screen.findByRole("dialog");
  const row = within(dialog).getByRole("group", { name: "Robot" });
  expect(within(row).getByText(/No other agent in the workspace has this robot\./)).toBeVisible();
  await waitFor(() => expect(seedIn(row)).not.toBe(""), { timeout: 8_000 });
  const first = seedIn(row);
  await user.click(another(row));
  await waitFor(() => expect(seedIn(row)).not.toBe(first));
  const chosen = seedIn(row);
  fake.robotTakenNext = true;
  await user.click(within(dialog).getByRole("button", { name: "Copy" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/agt_/));
  expect(fake.requestsTo(`/v1/agents/${original.id}/copy`, "POST").map((r) => (r.body as { avatar_seed?: string }).avatar_seed)).toEqual([chosen]);
  const copy = fake.agents.at(-1)!;
  expect(copy.avatar_seed).not.toBe(chosen);
  await renderSignedIn(fake, () => <TakenProbe agentId={copy.id} />);
  expect(screen.getByTestId("probe")).toHaveTextContent("taken");
}, 30_000);

test("a copy of an agent with a picture says the robot shows where there is no picture, in both languages", async () => {
  const fake = new FakeApi();
  const original = fake.draftAgent("Research a topic");
  original.avatar_file_id = fake.plantAgentPicture(original.id);
  const view = await renderSignedIn(fake, () => <CopyAgent agent={original} open onOpenChange={() => undefined} />);
  expect(within(await screen.findByRole("dialog")).getByText("The copy keeps the original's picture. This robot shows where there is no picture; no other agent in the workspace has it.")).toBeVisible();
  view.unmount();
  await i18n.changeLanguage("es");
  await renderSignedIn(fake, () => <CopyAgent agent={original} open onOpenChange={() => undefined} />);
  expect(within(await screen.findByRole("dialog")).getByText("La copia conserva la imagen del original. Este robot se ve donde no hay imagen; ningún otro agente del espacio de trabajo lo tiene.")).toBeVisible();
});

/** A robot row for an agent not made yet, as New agent draws it. */
function NewRow() {
  const robot = useNewRobot();
  return <RobotRow agentId="" idle="hint" {...robot} />;
}

test("an empty batch stops the busy state and disables Another robot with the reason", async () => {
  const fake = new FakeApi();
  fake.on("POST", "/v1/agents/robot-seeds", () => new Response(JSON.stringify({ seeds: [] }), { status: 200, headers: { "content-type": "application/json" } }));
  await renderSignedIn(fake, () => <NewRow />);
  const row = screen.getByTestId("robot-row");
  await waitFor(() => expect(another(row)).not.toHaveAttribute("aria-busy"), { timeout: 8_000 });
  expect(another(row)).toBeDisabled();
  expect(another(row)).toHaveAccessibleDescription("No other free robot right now.");
});

test("a short batch is used as it is: the last robot taken, a press reads again, and nothing spins", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  fake.on("POST", "/v1/agents/robot-seeds", async (req) => {
    const answer = (await (await fake.answerUnheld({ ...req, body: { count: 2 } })).json()) as { seeds: string[] };
    return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
  });
  fake.on("POST", "/v1/agents/robot-seeds", () => new Response(JSON.stringify({ seeds: [] }), { status: 200, headers: { "content-type": "application/json" } }), 5);
  await renderSignedIn(fake, () => <NewRow />);
  const row = screen.getByTestId("robot-row");
  await waitFor(() => expect(seedIn(row)).not.toBe(""), { timeout: 8_000 });
  const first = seedIn(row);
  await user.click(another(row));
  await waitFor(() => expect(seedIn(row)).not.toBe(first));
  // The batch is spent and the next one is empty: disabled, with the reason, not busy.
  await waitFor(() => expect(another(row)).toBeDisabled(), { timeout: 8_000 });
  expect(another(row)).not.toHaveAttribute("aria-busy");
  expect(within(row).getByText("No other free robot right now.")).toBeVisible();
}, 20_000);

test("a failed read leaves Another robot enabled, and a press reads again and moves on", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  fake.failNext("POST", "/v1/agents/robot-seeds", 503, "service.unavailable");
  await renderSignedIn(fake, () => <NewRow />);
  const row = screen.getByTestId("robot-row");
  await waitFor(() => expect(another(row)).not.toHaveAttribute("aria-busy"), { timeout: 8_000 });
  expect(another(row)).toBeEnabled();
  expect(seedIn(row)).toBe("");
  // No robot yet: the first press reads a batch, and the robot comes in.
  await user.click(another(row));
  await waitFor(() => expect(seedIn(row)).toMatch(/^rbt_/), { timeout: 8_000 });
  expect(within(row).queryByRole("button", { name: "Back to the previous one" })).toBeNull();
}, 20_000);

test("each reroll and each Back is announced again, in alternating regions", async () => {
  const fake = new FakeApi();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <NewRow />);
  const row = screen.getByTestId("robot-row");
  await waitFor(() => expect(seedIn(row)).not.toBe(""), { timeout: 8_000 });
  const a = within(row).getByTestId("robot-said-a");
  const b = within(row).getByTestId("robot-said-b");
  await user.click(another(row));
  await waitFor(() => expect(a).toHaveTextContent("You picked another robot."));
  expect(b).toBeEmptyDOMElement();
  await user.click(another(row));
  await waitFor(() => expect(b).toHaveTextContent("You picked another robot."));
  expect(a).toBeEmptyDOMElement();
  await user.click(within(row).getByRole("button", { name: "Back to the previous one" }));
  await waitFor(() => expect(a).toHaveTextContent("Back to the previous robot."));
  expect(b).toBeEmptyDOMElement();
}, 20_000);
