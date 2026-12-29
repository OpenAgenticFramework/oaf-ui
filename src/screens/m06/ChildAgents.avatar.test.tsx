// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agents an agent uses as tools start with their own avatar (TOKENS.md "Agent avatars"): every row,
 * a published version's pinned rows named from the agent directory rather than by their raw id, and
 * every option of the Add choice.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { robotFeatures } from "../../ds/avatar";
import { addCatalogue } from "../../i18n/lazy";
import fieldWords from "../../i18n/lazy/agentFields.json";
import { renderSignedIn } from "../harness";
import { ChildAgents } from "./ChildAgents";

addCatalogue(fieldWords);

const hue = (id: string) => String(robotFeatures(id).hue);

test("a published version's pinned agents are named and start with their avatar, never the raw id", async () => {
  const fake = new FakeApi();
  const parent = fake.publishAgent({ name: "Coordinator" });
  const child = fake.publishAgent({ name: "Research a topic" });
  await renderSignedIn(fake, () => <ChildAgents agentId={parent.id} chosen={[]} frozen={[{ agent_id: child.id, version: 1 }]} editable={false} onChange={() => undefined} />);
  const link = await screen.findByRole("link", { name: "Research a topic" }, { timeout: 8_000 });
  const row = link.closest("[data-testid=child-agent]") as HTMLElement;
  expect(within(row).getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue(child.id));
  expect(row).not.toHaveTextContent(child.id);
}, 20_000);

test("a chosen agent's row and each agent offered to add start with the agent's avatar", async () => {
  const fake = new FakeApi();
  const parent = fake.publishAgent({ name: "Coordinator" });
  const chosen = fake.publishAgent({ name: "Summarizer" });
  const offered = fake.publishAgent({ name: "Translator" });
  await renderSignedIn(fake, () => <ChildAgents agentId={parent.id} chosen={[chosen.id]} frozen={undefined} editable onChange={() => undefined} />);
  const link = await screen.findByRole("link", { name: "Summarizer" }, { timeout: 8_000 });
  expect(within(link.closest("[data-testid=child-agent]") as HTMLElement).getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue(chosen.id));

  await userEvent.setup().click(screen.getByRole("combobox", { name: "Add an agent" }));
  const option = await screen.findByRole("option", { name: "Translator" });
  expect(within(option).getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue(offered.id));
  expect(option.querySelector("svg.lucide-bot")).toBeNull();
}, 20_000);

test("a pinned agent the person may not read shows its robot and words, never its id, and no link", async () => {
  const fake = new FakeApi();
  const parent = fake.publishAgent({ name: "Coordinator" });
  const hidden = "agt_0123456789abcdef0123456789abcdef";
  // Made after seeds: its robot is its seed's, which only the robot lookup answers.
  const seed = "rbt_00000000000000c3";
  expect(hue(seed)).not.toBe(hue(hidden));
  fake.foreignRobots.set(hidden, seed);
  await renderSignedIn(fake, () => <ChildAgents agentId={parent.id} chosen={[]} frozen={[{ agent_id: hidden, version: 2 }]} editable={false} onChange={() => undefined} />);
  const words = await screen.findByText("An agent you can't see", undefined, { timeout: 8_000 });
  const row = words.closest("[data-testid=child-agent]") as HTMLElement;
  await waitFor(() => expect(within(row).getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue(seed)), { timeout: 8_000 });
  expect(within(row).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(row).not.toHaveTextContent(hidden);
  expect(within(row).queryByRole("link")).toBeNull();
}, 20_000);
