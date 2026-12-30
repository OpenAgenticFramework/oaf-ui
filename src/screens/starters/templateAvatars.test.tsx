// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Agent templates show a robot (TOKENS.md "Agent avatars"): the template's own, drawn from its slug, on every
 * template surface (on its Templates card, in LED inside its flow drawing); the agent made from it gets its own, from the seed the service stores for it, shown once it exists.
 * Workflow templates draw no robot for the workflow. No generic bot glyph where an agent template is shown.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { AgentRobotAvatar, type AgentAvatarSize } from "../../ds/avatar";
import { i18n } from "../../i18n";
import NewAgentDialog from "../m06/NewAgentDialog";
import { renderSignedIn } from "../harness";
import { robot, robotFeatures } from "../../ds/avatar/robot";
import { ANSWER, Illustration } from "../../ds/illustration";
import { makesAgents, TEMPLATE_FLOWS, templateRobotId } from "./starters";
import Templates from "./Templates";
import { UseStarter } from "./UseStarter";

const SLOW = { timeout: 5_000 };
const DOCS = "answers-from-documents";

afterEach(async () => {
  await i18n.changeLanguage("en");
  window.history.pushState(null, "", "/");
});

/** What an avatar shows: its hue, its size class and its drawing. */
const face = (el: Element) => `${el.getAttribute("data-hue")} ${[...el.classList].find((c) => c.startsWith("size-"))} ${el.innerHTML}`;

/** The face `AgentRobotAvatar` draws for `id` (with its `seed`) at `size`, drawn apart from the page under test. */
function robotOf(id: string, size: AgentAvatarSize, seed?: string): string {
  const { container, unmount } = render(<AgentRobotAvatar agentId={id} robotSeed={seed} size={size} />, { container: document.createElement("div") });
  const drawn = face(container.querySelector('[data-testid="agent-avatar"]')!);
  unmount();
  return drawn;
}

const avatarEls = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[data-testid="agent-avatar"]')];
/** Every avatar inside `el`, as faces. */
const avatars = (el: HTMLElement) => avatarEls(el).map(face);
const bots = (el: HTMLElement) => el.querySelectorAll("svg.lucide-bot");

test("a template's robot is drawn from its slug, and only the templates that make an agent promise one", () => {
  expect(templateRobotId({ slug: DOCS })).toBe(DOCS);
  expect(makesAgents({ slug: DOCS, kind: "agent" })).toBe(true);
  expect(makesAgents({ slug: "newsletter", kind: "workflow" })).toBe(true);
  // Built with no agent (oaf-api lead_finder.py, market_research.py), and a slug nobody listed.
  expect(makesAgents({ slug: "lead-finder", kind: "workflow" })).toBe(false);
  expect(makesAgents({ slug: "market-research", kind: "workflow" })).toBe(false);
  expect(makesAgents({ slug: "something-new", kind: "workflow" })).toBe(false);
});

test("an agent template's card shows its own robot once, inside its flow drawing; no card has a picture by its title", async () => {
  await renderSignedIn(new FakeApi(), () => <Templates path="/templates" />);
  const agent = (await screen.findByRole("article", { name: "Answers from my documents" }, SLOW)) as HTMLElement;
  // The robot of the drawing is the template's: the same shapes as its avatar's, from the same seed (its slug).
  const drawn = agent.querySelector('[data-illustration="flow"] [data-flow-robot]')!;
  expect(drawn).toHaveAttribute("data-flow-robot", templateRobotId({ slug: DOCS }));
  const avatar = document.createElement("div");
  const { unmount } = render(<AgentRobotAvatar agentId={DOCS} robotSeed={DOCS} size={32} />, { container: avatar });
  expect(drawn.querySelectorAll("path, circle, rect").length).toBe(avatar.querySelectorAll("svg path, svg circle, svg rect").length);
  unmount();
  // Only there (user, 2026-12-30): no avatar and no generic glyph by any title, agent or workflow.
  expect(avatars(agent)).toHaveLength(0);
  expect(bots(agent)).toHaveLength(0);
  for (const name of ["Newsletter", "Lead finder"]) {
    const workflow = screen.getByRole("article", { name }) as HTMLElement;
    expect(avatars(workflow)).toHaveLength(0);
    expect(workflow.querySelector("svg.lucide-workflow, [data-flow-robot]")).toBeNull();
  }
});

test("the LED robot of every template is its avatar's face: every shape at the same place and size, ringed eyes ringed", () => {
  // Every agent template's robot (the table's, and an unlisted one's), plus seeds that draw every kind of eye.
  const seeds = [
    ...Object.values(TEMPLATE_FLOWS).flatMap((flow) => flow.steps.flatMap((step) => (step.robotSeed ? [step.robotSeed] : []))),
    templateRobotId({ slug: "brand-new-agent" }),
  ];
  expect(seeds).toEqual(expect.arrayContaining(["seo-check", DOCS]));
  const eyes = new Set<number>();
  for (let i = 0; eyes.size < 8 && i < 500; i++) {
    const seed = `eyes-${i}`;
    if (!eyes.has(robotFeatures(seed).eyes)) {
      eyes.add(robotFeatures(seed).eyes);
      seeds.push(seed);
    }
  }
  expect(eyes.size).toBe(8);
  for (const seed of seeds) {
    const { container, unmount } = render(<Illustration flow={{ tint: "blue", input: "chat", steps: [{ kind: "robot", robotSeed: seed }], output: ANSWER }} draw={false} />);
    const drawn = [...container.querySelectorAll(`defs [data-flow-robot="${seed}"] > *`)];
    const shapes = robot(seed, 32).shapes;
    expect(drawn, seed).toHaveLength(shapes.length);
    shapes.forEach((shape, i) => {
      const el = drawn[i];
      const at = `${seed} #${i} ${shape.tag}:${shape.tone}`;
      expect(el.tagName, at).toBe(shape.tag);
      if (shape.tag === "circle") expect([el.getAttribute("cx"), el.getAttribute("cy"), el.getAttribute("r")], at).toEqual([String(shape.cx), String(shape.cy), String(shape.r)]);
      if (shape.tag === "rect") expect([el.getAttribute("x"), el.getAttribute("y"), el.getAttribute("width"), el.getAttribute("height")], at).toEqual([String(shape.x), String(shape.y), String(shape.width), String(shape.height)]);
      if (shape.tag === "path") expect(el.getAttribute("d"), at).toBe(shape.d);
    });
    // A ringed eye (a hole with a pupil in it, as SEO check's) keeps its ring around a solid pupil: never one dot.
    const marks = drawn.map((el) => el.getAttribute("data-robot-mark"));
    if (robotFeatures(seed).eyes === 5) {
      expect(marks.filter((m) => m === "ring"), seed).toHaveLength(2);
      expect(drawn.filter((el) => el.getAttribute("data-robot-mark") === "ring").every((el) => !el.classList.contains("nd")), seed).toBe(true);
    }
    unmount();
  }
  expect(robotFeatures("seo-check").eyes).toBe(5);
});

test("the agent template's form shows the same robot, a template badge and the agent's own robot above Create", async () => {
  await renderSignedIn(new FakeApi(), () => <UseStarter slug={DOCS} />);
  const create = await screen.findByRole("button", { name: "Create agent" }, SLOW);
  const head = screen.getByRole("heading", { level: 1, name: "Answers from my documents" }).parentElement!;
  expect(avatars(head)).toEqual([robotOf(DOCS, 32)]);
  expect(within(head).getByText("Agent template")).toBeVisible();
  expect(head.querySelector("svg.lucide-layout-template")).not.toBeNull();
  expect(bots(document.body)).toHaveLength(0);
  // The agent's own robot, a free one, changeable before it is made: not the template's.
  const row = screen.getByRole("group", { name: "Robot" });
  await waitFor(() => expect(within(row).getByTestId("robot-row-robot").getAttribute("data-seed")).not.toBe(""));
  const seed = within(row).getByTestId("robot-row-robot").getAttribute("data-seed")!;
  expect(avatars(row)).toEqual([robotOf("", 48, seed)]);
  expect(avatars(row)[0]).not.toBe(robotOf(DOCS, 48));
  expect(within(row).getByRole("button", { name: "Another robot" })).toBeVisible();
  expect(row.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("a workflow template's form draws no robot, and promises one per agent only when it makes agents", async () => {
  await renderSignedIn(new FakeApi(), () => <UseStarter key="n" slug="newsletter" />);
  await screen.findByRole("button", { name: "Create workflow" }, SLOW);
  expect(avatars(document.body)).toHaveLength(0);
  expect(screen.getByText("Each new agent in this workflow gets its own robot.")).toBeVisible();
  expect(screen.queryByRole("group", { name: "Robot" })).toBeNull();
});

test("a workflow template that makes no agent promises no robot", async () => {
  await renderSignedIn(new FakeApi(), () => <UseStarter slug="lead-finder" />);
  await screen.findByRole("button", { name: "Create workflow" }, SLOW);
  expect(screen.queryByText(/own robot/)).toBeNull();
});

test("once made, the new agent's own robot is presented, and its row and Open button show that same robot", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <UseStarter slug={DOCS} />);
  const create = await screen.findByRole("button", { name: "Create agent" }, SLOW);
  const shown = screen.getByTestId("robot-row-robot");
  await waitFor(() => expect(shown.getAttribute("data-seed")).not.toBe(""));
  const seed = shown.getAttribute("data-seed")!;
  await user.click(create);
  const next = (await screen.findByRole("region", { name: "What was made" })) as HTMLElement;
  const made = fake.agents.at(-1)!;
  // The robot the form showed is the one sent and stored, and no note says otherwise.
  expect(made.avatar_seed).toBe(seed);
  expect(fake.starters.lastSeed).toBe(seed);
  expect(screen.queryByTestId("robot-taken")).toBeNull();
  const presented = screen.getByTestId("new-agent-robot");
  expect(avatars(presented)).toHaveLength(1);
  // The agent's robot, at 48, from the seed it was given: not the template's.
  expect(avatars(presented)).toEqual([robotOf(made.id, 48, made.avatar_seed)]);
  expect(avatars(presented)[0]).not.toBe(robotOf(DOCS, 48));
  expect(within(presented).getByText(`This is ${made.name}'s robot.`)).toBeVisible();
  expect(within(presented).getByText("You will see it on every screen it appears on: cards, chat, runs and workflows.")).toBeVisible();
  const row = within(next).getByRole("link", { name: made.name }).closest("li")!;
  expect(avatars(row)).toEqual([robotOf(made.id, 24, made.avatar_seed)]);
  const open = within(next).getByRole("button", { name: "Open the agent" });
  expect(avatars(open)).toEqual([robotOf(made.id, 16, made.avatar_seed)]);
  // The template's robot stays in the page head, beside the agent's own (the user's choice).
  const head = screen.getByRole("heading", { level: 1 }).parentElement!;
  expect(avatars(head)).toEqual([robotOf(DOCS, 32)]);
  expect(bots(document.body)).toHaveLength(0);
});

test("a workflow's made screen shows each new agent's robot, and an agent that was there keeps its own", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.connections.plant({ name: "News mailbox", kind: "gmail" });
  const mine = fake.publishAgent({ name: "Old news: feed reader" });
  fake.starters.existing = mine;
  await renderSignedIn(fake, () => <UseStarter slug="newsletter" />);
  await user.click(await screen.findByLabelText(/^RSS feeds/, {}, SLOW));
  await user.paste("https://a.example/rss");
  await user.click(screen.getByLabelText(/^Send to/));
  await user.paste("ana@example.com");
  await user.click(await screen.findByRole("combobox", { name: /^Email account/ }));
  await user.click(await screen.findByRole("option", { name: "News mailbox" }));
  await user.click(screen.getByRole("button", { name: "Create workflow" }));
  const next = (await screen.findByRole("region", { name: "What was made" })) as HTMLElement;
  const row = within(next).getByRole("link", { name: "Old news: feed reader" }).closest("li")!;
  expect(avatars(row)).toEqual([robotOf(mine.id, 24)]);
  expect(screen.queryByTestId("new-agent-robot")).toBeNull();
  expect(within(next).getByText("An agent you already had keeps its own.")).toBeVisible();
  expect(within(next).queryByText(/Each new agent has its own robot/)).toBeNull();
  expect(bots(next)).toHaveLength(0);
});

test("a workflow that made a new agent says it has its own robot", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.connections.plant({ name: "News mailbox", kind: "gmail" });
  await renderSignedIn(fake, () => <UseStarter slug="newsletter" />);
  await user.click(await screen.findByLabelText(/^RSS feeds/, {}, SLOW));
  await user.paste("https://a.example/rss");
  await user.click(screen.getByLabelText(/^Send to/));
  await user.paste("ana@example.com");
  await user.click(await screen.findByRole("combobox", { name: /^Email account/ }));
  await user.click(await screen.findByRole("option", { name: "News mailbox" }));
  await user.click(screen.getByRole("button", { name: "Create workflow" }));
  const next = (await screen.findByRole("region", { name: "What was made" })) as HTMLElement;
  const reader = fake.agents.at(-1)!;
  const row = within(next).getByRole("link", { name: reader.name }).closest("li")!;
  expect(avatars(row)).toEqual([robotOf(reader.id, 24, reader.avatar_seed)]);
  expect(within(next).getByText("Each new agent has its own robot.")).toBeVisible();
  expect(within(next).queryByText(/already had keeps/)).toBeNull();
});

test("New agent's template choices show each template's robot, and the agent's own robot is shown apart", async () => {
  const user = userEvent.setup();
  await renderSignedIn(new FakeApi(), () => <NewAgentDialog onClose={() => undefined} initialWay="template" />);
  const dialog = await screen.findByRole("dialog", {}, SLOW);
  const group = within(dialog).getByRole("group", { name: "Template" });
  const choice = (await within(group).findByRole("radio", { name: /Answers from my documents/ }, SLOW)).closest("label")!;
  expect(avatars(choice)).toEqual([robotOf(DOCS, 24)]);
  await user.click(within(group).getByRole("radio", { name: /Answers from my documents/ }));
  const row = within(dialog).getByRole("group", { name: "Robot" });
  expect(avatars(row)[0]).not.toBe(robotOf(DOCS, 48));
  expect(bots(group)).toHaveLength(0);
});

test("the notices follow the language chosen here", async () => {
  await i18n.changeLanguage("es");
  const user = userEvent.setup();
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <UseStarter slug={DOCS} />);
  expect(await screen.findByText(/Ningún otro agente del espacio de trabajo tiene este robot\./, {}, SLOW)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Crear agente" }));
  const presented = await screen.findByTestId("new-agent-robot");
  expect(within(presented).getByText(`Este es el robot de ${fake.agents.at(-1)!.name}.`)).toBeVisible();
  expect(within(presented).getByText("Lo verás en cada pantalla donde aparezca: tarjetas, conversación, ejecuciones y flujos.")).toBeVisible();
});

test("a robot another agent took just before is replaced, and the made screen says so beside the new robot", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <UseStarter slug={DOCS} />);
  const create = await screen.findByRole("button", { name: "Create agent" }, SLOW);
  await waitFor(() => expect(screen.getByTestId("robot-row-robot").getAttribute("data-seed")).not.toBe(""));
  const sent = screen.getByTestId("robot-row-robot").getAttribute("data-seed")!;
  fake.robotTakenNext = true;
  await user.click(create);
  const presented = await screen.findByTestId("new-agent-robot");
  const made = fake.agents.at(-1)!;
  expect(made.avatar_seed).not.toBe(sent);
  expect(avatars(presented)).toEqual([robotOf(made.id, 48, made.avatar_seed)]);
  expect(within(presented).getByTestId("robot-taken")).toHaveTextContent("Another agent took that robot just before. This free one was saved instead.");
});
