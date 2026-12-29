// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The engine's provider warning covers the workspace's fallback list, as the profile wires it.
 * Publish checks every model that may answer, and `use_tenant` (the default) resolves to the
 * workspace's order, so a mismatch there must be named before the save, not only refused at publish.
 */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import words from "../../i18n/lazy/agentFields.json";
import AgentProfile from "./AgentProfile";
import { openSection } from "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

function seed(tenantFallbackKind: "anthropic" | "openrouter") {
  const fake = new FakeApi();
  const main = fake.addProvider({ kind: "openai", name: "Main" });
  const backup = fake.addProvider({ kind: tenantFallbackKind, name: "Backup" });
  fake.modelDefaults = { ...fake.modelDefaults, fallback_order: [{ provider_id: backup.id, model_name: "backup-1" }] };
  fake.engines.push({
    engine_id: "engine_a.opencode", version: "0.1.0", can_resume: false, needs_git_checkout: false, needs_workspace: true,
    optional_events: [], supported_settings: [], supported_provider_protocols: ["openai_chat"],
  });
  const agent = fake.draftAgent("Coder");
  agent.model = { provider_id: main.id, model_name: "main-1" };
  agent.engine = { engine_id: "engine_a.opencode", version: "0.1.0" };
  agent.fallback = "use_tenant";
  return { fake, agent };
}

async function openAiTab() {
  await openSection(userEvent.setup(), "AI & Tools");
}

test("a workspace fallback model the engine cannot use is warned about", async () => {
  const { fake, agent } = seed("anthropic");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openAiTab();
  expect((await screen.findByRole("alert")).textContent).toBe(words.en.agents.profile.engine_provider_mismatch);
});

test("a workspace fallback model the engine can use gives no warning", async () => {
  const { fake, agent } = seed("openrouter");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openAiTab();
  await screen.findByLabelText("Engine that runs it");
  expect(screen.queryByText(words.en.agents.profile.engine_provider_mismatch)).toBeNull();
});
