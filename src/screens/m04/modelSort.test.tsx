// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Every model selector lists models, and providers, by the name shown, ignoring case: the assistant's
 * picker on Home, the workspace's model settings, an agent's AI & Tools tab and Try an agent. The
 * fake lists them out of order on purpose, so a selector that kept the service's order fails here.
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

afterEach(() => window.history.pushState(null, "", "/"));

const LISTED = ["zeta-large", "Alpha-2", "model-10", "beta", "model-2", "anthropic/claude-sonnet-5.5"];
const SORTED = ["Alpha-2", "anthropic/claude-sonnet-5.5", "beta", "model-2", "model-10", "zeta-large"];
/** The builder's selectors mark the recommended model, in place: the order is still by name. */
const MARKED = (m: string) => (m === "anthropic/claude-sonnet-5.5" ? `${m}Recommended for building` : m);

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

test("byName ignores case and compares numbers as numbers", () => {
  expect([...LISTED].sort(byName)).toEqual(SORTED);
});

test("the assistant's picker on Home lists providers and models by name", async () => {
  const fake = fakeWithModels();
  fake.modelDefaults = { assistant_model: null, new_agent_model: null, fallback_order: [], embedding_model: null };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  expect(await options(user, screen.getByRole("combobox", { name: "Provider" }))).toEqual(["Acme", "zulu"]);
  expect(await options(user, screen.getByRole("combobox", { name: "Model" }))).toEqual(SORTED.map(MARKED));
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
  const expected = SORTED.map((m) => `${m} (${name})`);
  expect(await options(user, await within(section).findByRole("combobox", { name: "The assistant's model" }))).toEqual(SORTED.map((m) => (MARKED(m) === m ? `${m} (${name})` : `${m} (${name})Recommended for building`)));
  expect(await options(user, within(section).getByRole("combobox", { name: "The model for new agents" }))).toEqual(["No default", ...expected]);
});

test("an agent's AI & Tools tab lists providers and models by name", async () => {
  const fake = fakeWithModels();
  const agent = fake.draftAgent("Sorter");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} lockRenewMs={40} lockPollMs={25} pollMs={5} />);
  await user.click(await screen.findByRole("button", { name: "Edit" }));
  await screen.findByText(/You're editing this draft/);
  await user.click(screen.getByRole("tab", { name: "AI & Tools" }));
  expect(await options(user, await screen.findByRole("combobox", { name: "Provider" }))).toEqual(["Acme", "zulu"]);
  await user.click(screen.getByRole("combobox", { name: "Provider" }));
  await user.click(await screen.findByRole("option", { name: "zulu" }));
  expect(await options(user, screen.getByRole("combobox", { name: "Model" }))).toEqual(SORTED);
});

test("Try an agent lists providers and models by name", async () => {
  const fake = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <TryAgent />);
  expect(await screen.findByRole("heading", { name: "Try an agent" })).toBeVisible();
  expect(await options(user, screen.getByRole("combobox", { name: "Provider" }))).toEqual(["Acme", "zulu"]);
  await user.click(screen.getByRole("combobox", { name: "Provider" }));
  await user.click(await screen.findByRole("option", { name: "zulu" }));
  expect(await options(user, screen.getByRole("combobox", { name: "Model" }))).toEqual(SORTED);
});
