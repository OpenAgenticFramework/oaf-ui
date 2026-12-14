// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Every model selector lists providers by name and models grouped by maker (the part before `/`),
 * groups and models by name, models with no maker last: the assistant's picker on Home, the
 * workspace's model settings, an agent's AI & Tools tab and Try an agent. The builder's selectors put
 * recommended models in their own group on top. The fake lists them out of order on purpose, so a
 * selector that kept the service's order fails here.
 */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Home from "../home/Home";
import AgentProfile from "../m06/AgentProfile";
import TryAgent from "../m06/TryAgent";
import Workspace from "../settings/Workspace";
import { byName } from "./modelOptions";
import { openSection } from "../m06/agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const LISTED = ["zeta-large", "Alpha-2", "model-10", "beta", "model-2", "anthropic/claude-sonnet-5.5"];
const SORTED = ["Alpha-2", "anthropic/claude-sonnet-5.5", "beta", "model-2", "model-10", "zeta-large"];
/** In a selector: the one model with a maker first (its group), then the rest under "Other". */
const GROUPED = ["anthropic/claude-sonnet-5.5", "Alpha-2", "beta", "model-2", "model-10", "zeta-large"];

function fakeWithModels(): FakeApi {
  const fake = new FakeApi();
  fake.modelNames = LISTED;
  fake.addProvider({ kind: "openrouter", name: "zulu", status: "ok", last_tested_at: new Date().toISOString() });
  fake.addProvider({ kind: "anthropic", name: "Acme", status: "ok", last_tested_at: new Date().toISOString() });
  return fake;
}

async function options(user: ReturnType<typeof userEvent.setup>, combobox: HTMLElement): Promise<(string | null)[]> {
  await user.click(combobox);
  const shown = (await screen.findAllByRole("option")).map((o) => o.textContent);
  await user.keyboard("{Escape}");
  return shown;
}

/** The headings of the open list's groups, in order. */
async function headings(user: ReturnType<typeof userEvent.setup>, combobox: HTMLElement): Promise<(string | null)[]> {
  await user.click(combobox);
  await screen.findAllByRole("option");
  const shown = screen.getAllByRole("group").map((g) => document.getElementById(g.getAttribute("aria-labelledby") ?? "")?.textContent ?? null);
  await user.keyboard("{Escape}");
  return shown;
}

test("byName ignores case and compares numbers as numbers", () => {
  expect([...LISTED].sort(byName)).toEqual(SORTED);
});

test("the assistant's picker on Home lists every provider's models in one list, by name", async () => {
  const fake = fakeWithModels();
  fake.modelDefaults = { assistant_model: null, new_agent_model: null, fallback_order: [], embedding_model: null };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  // No Provider box to switch first: both providers' models are in the one list.
  expect(screen.queryByRole("combobox", { name: "Provider" })).toBeNull();
  const rest = GROUPED.filter((m) => !m.includes("/"));
  expect(await options(user, screen.getByRole("combobox", { name: "Model" }))).toEqual([
    "anthropic/claude-sonnet-5.5 (Acme)",
    "anthropic/claude-sonnet-5.5 (zulu)",
    ...rest.map((m) => `${m} (Acme)`),
    ...rest.map((m) => `${m} (zulu)`),
  ]);
  expect(await headings(user, screen.getByRole("combobox", { name: "Model" }))).toEqual(["Recommended for building", "Acme · Other", "zulu · Other"]);
});

test("the workspace's model settings list models by name", async () => {
  const fake = fakeWithModels();
  fake.providers.splice(1);
  fake.makeAssistantReady();
  // A current choice the list does not have is shown first by design; this one is listed.
  fake.modelDefaults = { ...fake.modelDefaults, assistant_model: { provider_id: fake.providers[0].id, model_name: "beta" }, new_agent_model: null };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Workspace />);
  const section = await screen.findByRole("region", { name: "Models" });
  const name = fake.providers[0].name;
  const expected = GROUPED.map((m) => `${m} (${name})`);
  const assistant = await within(section).findByRole("combobox", { name: "The assistant's model" });
  expect(await options(user, assistant)).toEqual(expected);
  expect(await headings(user, assistant)).toEqual(["Recommended for building", `${name} · Other`]);
  expect(await options(user, within(section).getByRole("combobox", { name: "The model for new agents" }))).toEqual(["No default", ...expected]);
  expect(await headings(user, within(section).getByRole("combobox", { name: "The model for new agents" }))).toEqual([`${name} · anthropic`, `${name} · Other`]);
});

test("an agent's AI & Tools tab lists providers and models by name", async () => {
  const fake = fakeWithModels();
  const agent = fake.draftAgent("Sorter");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} lockRenewMs={40} lockPollMs={25} pollMs={5} />);
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText(/You're editing this draft/);
  await openSection(user, "AI & Tools");
  expect(await options(user, await screen.findByRole("combobox", { name: "Provider" }))).toEqual(["Acme", "zulu"]);
  await user.click(screen.getByRole("combobox", { name: "Provider" }));
  await user.click(await screen.findByRole("option", { name: "zulu" }));
  expect(await options(user, screen.getByRole("combobox", { name: "Model" }))).toEqual(GROUPED);
});

test("Try an agent lists providers and models by name", async () => {
  const fake = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <TryAgent />);
  expect(await screen.findByRole("heading", { name: "Try an agent" })).toBeVisible();
  expect(await options(user, screen.getByRole("combobox", { name: "Provider" }))).toEqual(["Acme", "zulu"]);
  await user.click(screen.getByRole("combobox", { name: "Provider" }));
  await user.click(await screen.findByRole("option", { name: "zulu" }));
  expect(await options(user, screen.getByRole("combobox", { name: "Model" }))).toEqual(GROUPED);
});

test("a long model list opens with a search box that narrows it and keeps the choice", async () => {
  const fake = fakeWithModels();
  fake.modelNames = [...LISTED, ...Array.from({ length: 20 }, (_, i) => `openai/gpt-test-${i}`)];
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <TryAgent />);
  await screen.findByRole("heading", { name: "Try an agent" });
  await user.click(screen.getByRole("combobox", { name: "Provider" }));
  await user.click(await screen.findByRole("option", { name: "zulu" }));
  await user.click(screen.getByRole("combobox", { name: "Model" }));
  await user.type(await screen.findByRole("textbox", { name: "Search models" }), "sonnet");
  const shown = screen.getAllByRole("option").map((o) => o.textContent);
  // The search narrows the list; a model already chosen would stay listed so the select can show it.
  expect(shown).toContain("anthropic/claude-sonnet-5.5");
  expect(shown.some((n) => n?.startsWith("openai/"))).toBe(false);
  expect(shown.length).toBeLessThanOrEqual(2);
});
