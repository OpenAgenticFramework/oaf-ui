// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Choosing an agent's engine (oaf-ui#20). */
import { screen, within } from "@testing-library/react";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import words from "../../i18n/lazy/agentFields.json";
import { EngineSettings } from "./EngineSettings";
import { draftChange, draftValues, type DraftValues } from "./draft";
import type { Agent } from "./agents";

const agent: Agent = {
  id: "agt_1", avatar_seed: "agt_1", name: "Bot", prompt: "Be useful.", guidelines: null, state: "draft", unpublished_changes: false, revision: 1,
  created_at: "2026-11-21T00:00:00Z", created_by: "usr_1", updated_at: "2026-11-21T00:00:00Z",
  current_version: null, model: { provider_id: "prv_1", model_name: "m" },
  memory: { conversation: false, notes: false, notes_scope: "agent" },
  engine: { engine_id: "minimal", version: "0.4.0" }, engine_settings: { other: 1 }, tools: [],
  child_agents: [], max_run_time: null, allowed_hosts: [], connections: [], examples: [],
  fallback: "use_tenant", long_lived: false, runner_labels: [], summary_only: false,
};

function withOpencode(fake: FakeApi) {
  fake.engines.push(
    { engine_id: "minimal", version: "0.3.0", can_resume: true, needs_git_checkout: true, needs_workspace: true,
      optional_events: [], supported_settings: ["git", "memory.conversation"], supported_provider_protocols: ["openai_chat", "anthropic_messages", "gemini"] },
    { engine_id: "engine_a.opencode", version: "0.1.0", can_resume: false, needs_git_checkout: false, needs_workspace: true,
      optional_events: [], supported_settings: [], supported_provider_protocols: ["openai_chat"] },
    { engine_id: "engine_a.qwen_code", version: "0.30.0", can_resume: false, needs_git_checkout: false, needs_workspace: true,
      optional_events: [], supported_settings: [], supported_provider_protocols: ["openai_chat"] },
    { engine_id: "engine_a.pi", version: "1.11.0", can_resume: false, needs_git_checkout: false, needs_workspace: true,
      optional_events: [], supported_settings: [], supported_provider_protocols: ["openai_chat"] },
    { engine_id: "engine_a.claude_code", version: "0.117.1", can_resume: false, needs_git_checkout: false, needs_workspace: true,
      optional_events: [], supported_settings: [], supported_provider_protocols: ["anthropic_messages"] },
  );
}

function Holder({ subject, protocol, fallbackProtocols = [], onValues }: {
  subject: Agent; protocol: string | null; fallbackProtocols?: string[]; onValues: (v: DraftValues) => void;
}) {
  const [values, setValues] = useState<DraftValues>(draftValues(subject));
  onValues(values);
  return (
    <EngineSettings agent={subject} version={undefined} values={values} setValues={setValues} editable
      technicalLevel="non-technical" providerProtocol={protocol} fallbackProtocols={fallbackProtocols} />
  );
}

async function harness(protocol: string | null = "openai_chat", subject: Agent = agent, fallbackProtocols: string[] = []) {
  const fake = new FakeApi();
  withOpencode(fake);
  let held = draftValues(subject);
  await renderSignedIn(fake, () => (
    <Holder subject={subject} protocol={protocol} fallbackProtocols={fallbackProtocols} onValues={(v) => { held = v; }} />
  ));
  return { values: () => held };
}

test("offers each engine the release lists, newest version only", async () => {
  await harness();
  await userEvent.click(await screen.findByLabelText("Engine that runs it"));
  const names = within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
  expect(names).toEqual(["Standard", "plain", "Coding (opencode)", "Coding (Qwen Code)", "Coding (Pi)", "Coding (Claude Code)"]);
});

test("the default stays minimal", async () => {
  await harness();
  expect((await screen.findByLabelText("Engine that runs it")).textContent).toContain("Standard");
});

test("picking opencode sends engine on the draft change and keeps other engine_settings", async () => {
  const { values } = await harness();
  await userEvent.click(await screen.findByLabelText("Engine that runs it"));
  await userEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Coding (opencode)" }));
  expect(values().engine).toEqual({ engine_id: "engine_a.opencode", version: "0.1.0" });
  const change = draftChange(agent, values());
  expect(change.engine).toEqual({ engine_id: "engine_a.opencode", version: "0.1.0" });
  expect(change.engine_settings).toBeUndefined();
});

test("an Anthropic provider with opencode says what to do", async () => {
  await harness("anthropic_messages", { ...agent, engine: { engine_id: "engine_a.opencode", version: "0.1.0" } });
  expect((await screen.findByRole("alert")).textContent).toBe(words.en.agents.profile.engine_provider_mismatch);
  expect(words.es.agents.profile.engine_provider_mismatch).not.toBe(words.en.agents.profile.engine_provider_mismatch);
  expect(words.es.agents.profile.engine_provider_mismatch.length).toBeGreaterThan(20);
});

test("an OpenAI-format provider with Claude Code asks for an Anthropic model", async () => {
  await harness("openai_chat", { ...agent, engine: { engine_id: "engine_a.claude_code", version: "0.117.1" } });
  expect((await screen.findByRole("alert")).textContent).toBe(words.en.agents.profile.engine_provider_mismatch_anthropic);
  expect(words.es.agents.profile.engine_provider_mismatch_anthropic).not.toBe(words.en.agents.profile.engine_provider_mismatch_anthropic);
});

test("a provider the engine speaks shows no warning", async () => {
  await harness("openai_chat", { ...agent, engine: { engine_id: "engine_a.opencode", version: "0.1.0" } });
  await screen.findByLabelText("Engine that runs it");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a published agent shows the engine and offers no choice", async () => {
  const fake = new FakeApi();
  withOpencode(fake);
  const published = { ...agent, state: "published" as const };
  await renderSignedIn(fake, () => (
    <EngineSettings agent={published} version={{ definition: { engine_id: "minimal", engine_version: "0.4.0", engine_settings: {},
      memory: { conversation: false, notes: false, notes_scope: "agent" } } } as never}
      values={draftValues(published)} setValues={() => {}} editable={false} technicalLevel="non-technical" providerProtocol="openai_chat" fallbackProtocols={[]} />
  ));
  expect(await screen.findByText("Standard 0.4.0")).toBeTruthy();
  expect(screen.queryByLabelText("Engine that runs it")).toBeNull();
});

async function pick(name: string) {
  await userEvent.click(await screen.findByLabelText("Engine that runs it"));
  await userEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name }));
}

test("switching to an engine without git clears the repository, and switching back restores it", async () => {
  const withRepo = { ...agent, engine: { engine_id: "minimal", version: "0.3.0" },
    engine_settings: { other: 1, git: { connection_id: "con_1", base_ref: "main" } } };
  const { values } = await harness("openai_chat", withRepo);
  await pick("Coding (opencode)");
  expect(values().gitConnectionId).toBe("");
  expect(values().gitBaseRef).toBe("");
  expect(draftChange(withRepo, values()).engine_settings).toEqual({ other: 1 });
  // Back to the saved engine: its own version, not the newest, and the repository it held.
  await pick("Standard");
  expect(values().engine).toEqual({ engine_id: "minimal", version: "0.3.0" });
  expect(values().gitConnectionId).toBe("con_1");
  expect(draftChange(withRepo, values())).toEqual({});
});

test("a fallback model the engine cannot use is warned about too", async () => {
  await harness("openai_chat", { ...agent, engine: { engine_id: "engine_a.opencode", version: "0.1.0" } }, ["anthropic_messages"]);
  expect((await screen.findByRole("alert")).textContent).toBe(words.en.agents.profile.engine_provider_mismatch);
});

test("switching to an engine without memory or reasoning turns those off, and switching back restores them", async () => {
  const chatty = { ...agent, memory: { conversation: true, notes: false, notes_scope: "agent" as const }, reasoning_strategy: "high" };
  const { values } = await harness("openai_chat", chatty);
  await pick("Coding (opencode)");
  expect(values().conversationMemory).toBe(false);
  expect(values().reasoningStrategy).toBe("");
  const change = draftChange(chatty, values());
  expect(change.memory).toEqual({ conversation: false, notes: false, notes_scope: "agent" });
  expect(change.reasoning_strategy).toBeNull();
  await pick("Standard");
  expect(values().conversationMemory).toBe(true);
  expect(values().reasoningStrategy).toBe("high");
  expect(draftChange(chatty, values())).toEqual({});
});

test("the engine a draft runs on is shown by its plain name", async () => {
  await harness("openai_chat", { ...agent, engine: { engine_id: "engine_a.opencode", version: "0.1.0" } });
  expect(await screen.findByText("Coding (opencode) 0.1.0")).toBeTruthy();
});
