// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { Agent } from "./agents";
import {
  allowedHostsValid,
  draftChange,
  draftValues,
  gitSettingProblem,
  gitSettingValid,
  gitStoredMalformed,
  MAX_ALLOWED_HOSTS,
  minutesValid,
  plainAmount,
  spendValid,
  storedHostProblem,
  wholeCountValid,
  type GitContext,
} from "./draft";
import { creativityValid, maxTokensValid, visibleModelSettings, type ModelInfo } from "./modelSettings";

const agent: Agent = {
  id: "agt_1",
  avatar_seed: "agt_1",
  name: "Bot",
  prompt: "Be useful.",
  guidelines: null,
  state: "draft",
  unpublished_changes: false,
  revision: 4,
  created_at: "2026-11-18T00:00:00Z",
  created_by: "usr_1",
  updated_at: "2026-11-18T00:00:00Z",
  current_version: null,
  model: { provider_id: "prv_1", model_name: "m" },
  memory: { conversation: false, notes: false, notes_scope: "agent" },
  engine_settings: {},
  tools: [{ tool_id: "email.send", schema_version: 2, approval_off: false, safe_after_untrusted: false }],
  child_agents: [],
  max_run_time: 900,
  allowed_hosts: [],
  connections: [],
  examples: [],
  fallback: "use_tenant",
  long_lived: false,
  runner_labels: [],
  summary_only: false,
};

test("an_untouched_draft_sends_nothing", () => {
  expect(draftChange(agent, draftValues(agent))).toEqual({});
});

test("only_changed_fields_are_sent_and_empty_clears", () => {
  const v = draftValues(agent);
  expect(draftChange(agent, { ...v, prompt: "New." })).toEqual({ prompt: "New." });
  expect(draftChange({ ...agent, guidelines: "Old" }, { ...draftValues({ ...agent, guidelines: "Old" }), guidelines: "" })).toEqual({ guidelines: null });
  expect(draftChange(agent, { ...v, maxRunTimeMinutes: "" })).toEqual({ max_run_time: null });
  expect(draftChange(agent, { ...v, maxRunTimeMinutes: "20" })).toEqual({ max_run_time: 1200 });
  expect(draftChange(agent, { ...v, conversationMemory: true })).toEqual({ memory: { conversation: true, notes: false, notes_scope: "agent" } });
  expect(draftChange(agent, { ...v, model: { provider_id: "prv_1", model_name: "n" } })).toEqual({ model: { provider_id: "prv_1", model_name: "n" } });
  const tools = [{ ...v.tools[0], approval_off: true }];
  expect(draftChange(agent, { ...v, tools })).toEqual({ tools });
});

test("a_memory_change_keeps_the_notes_settings_it_read", () => {
  const withNotes: Agent = { ...agent, memory: { conversation: false, notes: true, notes_scope: "thread" } };
  expect(draftChange(withNotes, { ...draftValues(withNotes), conversationMemory: true })).toEqual({
    memory: { conversation: true, notes: true, notes_scope: "thread" },
  });
});

// --- the rest of what `updateAgentDraft` takes (oaf-ui#58) ---------------------------------------

test("notes_memory_and_its_scope_are_read_and_sent_as_part_of_the_one_memory_object", () => {
  const v = draftValues(agent);
  expect([v.notesMemory, v.notesScope]).toEqual([false, "agent"]);
  // Turning notes on sends all three fields: `memory` is replaced whole, so an absent field would
  // take the service's default and quietly turn conversation memory off.
  const on: Agent = { ...agent, memory: { conversation: true, notes: false, notes_scope: "agent" } };
  expect(draftChange(on, { ...draftValues(on), notesMemory: true })).toEqual({
    memory: { conversation: true, notes: true, notes_scope: "agent" },
  });
  // The scope alone is a change of its own.
  const kept: Agent = { ...agent, memory: { conversation: false, notes: true, notes_scope: "agent" } };
  expect(draftChange(kept, { ...draftValues(kept), notesScope: "thread" })).toEqual({
    memory: { conversation: false, notes: true, notes_scope: "thread" },
  });
  // And turning notes off clears the setting rather than leaving it on with a new scope.
  expect(draftChange(kept, { ...draftValues(kept), notesMemory: false })).toEqual({
    memory: { conversation: false, notes: false, notes_scope: "agent" },
  });
});

test("the_configuration_fields_are_read_and_cleared_with_null", () => {
  const written: Agent = { ...agent, purpose: "Triage", role: "Support agent", background_knowledge: "We ship on Fridays." };
  const values = draftValues(written);
  expect([values.purpose, values.role, values.backgroundKnowledge]).toEqual(["Triage", "Support agent", "We ship on Fridays."]);
  expect(draftChange(written, values)).toEqual({});
  expect(draftChange(written, { ...values, purpose: "", role: "", backgroundKnowledge: "" })).toEqual({
    purpose: null,
    role: null,
    background_knowledge: null,
  });
  expect(draftChange(agent, { ...draftValues(agent), purpose: "Triage" })).toEqual({ purpose: "Triage" });
});

test("the_other_two_limits_are_read_and_sent_and_money_is_compared_at_its_own_scale", () => {
  const limited: Agent = { ...agent, max_steps: 40, max_spend: "2.500000" };
  const values = draftValues(limited);
  // A stored amount reads back as a person would type it, so merely showing the field is no change.
  expect([values.maxSteps, values.maxSpend]).toEqual(["40", "2.5"]);
  expect(draftChange(limited, values)).toEqual({});
  expect(draftChange(limited, { ...values, maxSpend: "2.50" })).toEqual({});
  expect(draftChange(limited, { ...values, maxSteps: "60", maxSpend: "10" })).toEqual({ max_steps: 60, max_spend: "10" });
  expect(draftChange(limited, { ...values, maxSteps: "", maxSpend: "" })).toEqual({ max_steps: null, max_spend: null });
  // Half-typed money is left alone, never sent as "clear the limit".
  expect(draftChange(limited, { ...values, maxSpend: "2." })).toEqual({});
  // And so is a count that is not a number: `Number("4o")` is NaN, which serialises as `null` and
  // would read as "clear this limit" — the save gate holds it, and the body must be right anyway.
  expect(draftChange(limited, { ...values, maxSteps: "4o" })).toEqual({});
  expect(draftChange(limited, { ...values, idlePauseSeconds: "-5" })).toEqual({});
});

test("a_count_is_whole_and_one_or_more_and_a_spend_is_above_zero", () => {
  for (const ok of ["", "1", "40", "2147483647"]) expect(wholeCountValid(ok)).toBe(true);
  for (const bad of ["0", "-1", "1.5", "abc", "2147483648"]) expect(wholeCountValid(bad)).toBe(false);
  // Whitespace only is an empty field, not a bad number: it must not hold the save open.
  expect(wholeCountValid("  ")).toBe(true);
  for (const ok of ["", "0.01", "5", "1,50", "1234.5"]) expect(spendValid(ok)).toBe(true);
  // `max_spend` is `exclusiveMinimum: 0`: zero is not "no limit", it is a limit the API refuses.
  for (const bad of ["0", "0.00", "-1", "abc", "1.2.3", "1 000"]) expect(spendValid(bad)).toBe(false);
  // The comma is the decimal separator (`parseAmount`), so "1,000" is one unit and not one
  // thousand. Noted rather than special-cased: the spend-limits screen reads a typed amount the
  // same way, and two screens disagreeing about what a person wrote would be the worse fault.
  expect(spendValid("1,000")).toBe(true);
  expect(plainAmount("2.500000")).toBe("2.5");
  expect(plainAmount("not money")).toBe("not money");
});

test("fallback_tells_the_workspace_list_apart_from_no_fallback_at_all", () => {
  const v = draftValues(agent);
  expect(v.fallback).toBe("use_tenant");
  expect(draftChange(agent, v)).toEqual({});
  // An empty list is NOT the same request as "use_tenant": it says this agent has no fallback.
  expect(draftChange(agent, { ...v, fallback: [] })).toEqual({ fallback: [] });
  const own = [{ provider_id: "prv_1", model_name: "second" }];
  expect(draftChange(agent, { ...v, fallback: own })).toEqual({ fallback: own });
  const withOwn: Agent = { ...agent, fallback: own };
  expect(draftChange(withOwn, draftValues(withOwn))).toEqual({});
  expect(draftChange(withOwn, { ...draftValues(withOwn), fallback: "use_tenant" })).toEqual({ fallback: "use_tenant" });
});

test("child_agents_run_settings_and_the_picture_are_read_and_sent_only_when_changed", () => {
  const rich: Agent = {
    ...agent,
    child_agents: ["agt_2"],
    long_lived: true,
    idle_pause: 900,
    summary_only: true,
    avatar_file_id: "fil_1",
  };
  const values = draftValues(rich);
  expect([values.childAgents, values.longLived, values.idlePauseSeconds, values.summaryOnly, values.avatarFileId]).toEqual([
    ["agt_2"],
    true,
    "900",
    true,
    "fil_1",
  ]);
  expect(draftChange(rich, values)).toEqual({});
  expect(draftChange(rich, { ...values, childAgents: ["agt_2", "agt_3"] })).toEqual({ child_agents: ["agt_2", "agt_3"] });
  expect(draftChange(rich, { ...values, childAgents: [] })).toEqual({ child_agents: [] });
  expect(draftChange(rich, { ...values, longLived: false, idlePauseSeconds: "", summaryOnly: false, avatarFileId: "" })).toEqual({
    long_lived: false,
    idle_pause: null,
    summary_only: false,
    avatar_file_id: null,
  });
  expect(draftChange(agent, { ...draftValues(agent), idlePauseSeconds: "600" })).toEqual({ idle_pause: 600 });
});

test("minutes_must_be_whole_and_positive", () => {
  expect(minutesValid("")).toBe(true);
  expect(minutesValid("15")).toBe(true);
  expect(minutesValid("0")).toBe(false);
  expect(minutesValid("1.5")).toBe(false);
  expect(minutesValid("-3")).toBe(false);
});

const reasoner: ModelInfo = { model_name: "r", provider_id: "prv_1", capabilities: { reasoning_modes: ["low", "high"], embeddings: false, images: false, long_context: false, structured_output_native: false, tools: true } };
const plain: ModelInfo = { ...reasoner, model_name: "p", capabilities: { ...reasoner.capabilities!, reasoning_modes: [] } };
const all = new Set(["reasoning_strategy", "creativity", "max_tokens"]);

test("reasoning_needs_the_engine_and_the_model_while_creativity_and_max_tokens_need_the_model", () => {
  // Both support reasoning: all three.
  expect(visibleModelSettings(reasoner, all)).toEqual(["reasoning_strategy", "creativity", "max_tokens"]);
  // The model has no reasoning modes: no reasoning strategy, whatever the engine says.
  expect(visibleModelSettings(plain, all)).toEqual(["creativity", "max_tokens"]);
  // The engine does not declare it, or is not known yet: no reasoning strategy. Publish checks only
  // reasoning against the descriptor, so creativity and max tokens stay.
  expect(visibleModelSettings(reasoner, new Set(["git"]))).toEqual(["creativity", "max_tokens"]);
  expect(visibleModelSettings(reasoner, null)).toEqual(["creativity", "max_tokens"]);
  // No catalogue entry: none.
  expect(visibleModelSettings(undefined, all)).toEqual([]);
});

test("model_settings_are_read_and_sent_only_when_changed", () => {
  const held: Agent = { ...agent, reasoning_strategy: "low", creativity: 0.5, max_tokens: 800 };
  const values = draftValues(held);
  expect([values.reasoningStrategy, values.creativity, values.maxTokens]).toEqual(["low", "0.5", "800"]);
  // Untouched, or the same number typed another way: nothing is sent.
  expect(draftChange(held, values)).toEqual({});
  expect(draftChange(held, { ...values, creativity: "0.50" })).toEqual({});
  // Changed: sent as numbers. Emptied: cleared with null.
  expect(draftChange(held, { ...values, reasoningStrategy: "high", creativity: "0.2", maxTokens: "1000" })).toEqual({
    reasoning_strategy: "high",
    creativity: 0.2,
    max_tokens: 1000,
  });
  expect(draftChange(held, { ...values, reasoningStrategy: "", creativity: "", maxTokens: "" })).toEqual({
    reasoning_strategy: null,
    creativity: null,
    max_tokens: null,
  });
  // Zero is a value, not an empty field.
  expect(draftChange(agent, { ...draftValues(agent), creativity: "0" })).toEqual({ creativity: 0 });
});

test("creativity_and_max_tokens_are_bounded_as_oaf_api_bounds_them", () => {
  for (const ok of ["", "0", "1", "0.7", ".5", "1.0", "1e-7", String(0.0000001)]) expect(creativityValid(ok)).toBe(true);
  for (const bad of ["-0.1", "1.1", "2", "abc", "0.5.1", "1e1", "e-1"]) expect(creativityValid(bad)).toBe(false);
  for (const ok of ["", "1", "01", "4096", "1000000000", "2147483647"]) expect(maxTokensValid(ok)).toBe(true);
  for (const bad of ["0", "00", "-1", "1.5", "abc", "2147483648"]) expect(maxTokensValid(bad)).toBe(false);
});

// --- the `git` engine setting (oaf-ui#105) -------------------------------------------------------

test("a_git_setting_is_read_and_sent_as_the_pair_oaf_api_requires", () => {
  const withGit: Agent = { ...agent, engine_settings: { git: { connection_id: "conn_1", base_ref: "main" } } };
  const values = draftValues(withGit);
  expect(values.gitConnectionId).toBe("conn_1");
  expect(values.gitBaseRef).toBe("main");
  // Unchanged: nothing is sent, so a save from another tab cannot rewrite the setting.
  expect(draftChange(withGit, values)).toEqual({});
  // Changed: the whole map goes, carrying the settings this screen does not show.
  const other: Agent = { ...agent, engine_settings: { "memory.conversation": true } };
  expect(draftChange(other, { ...draftValues(other), gitConnectionId: "conn_2", gitBaseRef: "release/1.2" })).toEqual({
    engine_settings: { "memory.conversation": true, git: { connection_id: "conn_2", base_ref: "release/1.2" } },
  });
});

test("clearing_both_fields_removes_the_git_key_rather_than_writing_an_empty_one", () => {
  // An empty `git` is malformed to oaf-api (`GitSetting` requires both fields) and would be refused
  // at publish, so the key must GO, not be written blank.
  const withGit: Agent = { ...agent, engine_settings: { git: { connection_id: "conn_1", base_ref: "main" }, keep: 1 } };
  const cleared = { ...draftValues(withGit), gitConnectionId: "", gitBaseRef: "" };
  expect(draftChange(withGit, cleared)).toEqual({ engine_settings: { keep: 1 } });
});

test("a_malformed_git_setting_reads_as_absent_rather_than_being_coerced", () => {
  // `engine_settings` is an open map, so these are all shapes a screen can meet. Reading any of
  // them as a half-filled pair would make the form write back something publish refuses.
  for (const git of [null, 7, "main", ["conn_1"], { connection_id: 5 }, {}]) {
    const odd: Agent = { ...agent, engine_settings: { git } };
    const values = draftValues(odd);
    expect([values.gitConnectionId, values.gitBaseRef]).toEqual(["", ""]);
  }
});

const KNOWN: GitContext = { eligible: ["conn_1", "conn_2"], engineSupportsGit: true, storedMalformed: false, builtinTools: new Set(["files.read", "git.open_pull_request"]) };
/** Nothing known yet: a read in flight must never produce a refusal. */
const UNKNOWN: GitContext = { eligible: null, engineSupportsGit: null, storedMalformed: false, builtinTools: null };

test("the_pair_is_valid_only_whole_and_the_ref_is_bounded_as_oaf_api_bounds_it", () => {
  const v = draftValues(agent);
  expect(gitSettingValid({ ...v, gitConnectionId: "", gitBaseRef: "" }, KNOWN)).toBe(true);
  expect(gitSettingValid({ ...v, gitConnectionId: "conn_1", gitBaseRef: "main" }, KNOWN)).toBe(true);
  // Half a pair cannot be saved.
  expect(gitSettingValid({ ...v, gitConnectionId: "conn_1", gitBaseRef: "" }, KNOWN)).toBe(false);
  expect(gitSettingValid({ ...v, gitConnectionId: "", gitBaseRef: "main" }, KNOWN)).toBe(false);
  // The ref reaches `git clone` in the box: an option, whitespace, a parent walk and a reflog
  // spelling are all refused, and so is anything over 255 characters.
  // The cases oaf-api's own validator names (`..`, `//`, trailing `/`, `.`, `.lock`) plus the ones
  // its pattern excludes. The first form of this screen checked only the pattern and accepted
  // `a..b`, which the API then refused at publish -- the failure this control exists to prevent.
  for (const bad of ["-delete-everything", "feature branch", "a..b", "a//b", "main/", "main.", "main.lock",
                     "main@{1}", ".hidden", "/leading", "x".repeat(256)]) {
    expect(gitSettingValid({ ...v, gitConnectionId: "conn_1", gitBaseRef: bad }, KNOWN)).toBe(false);
  }
  for (const good of ["main", "release/1.2", "v1.0.0", "feature/a-b_c", "_underscore"]) {
    expect(gitSettingValid({ ...v, gitConnectionId: "conn_1", gitBaseRef: good }, KNOWN)).toBe(true);
  }
});

test("a_fact_not_known_yet_never_refuses_a_save", () => {
  // A connections or engines read in flight must not block a save: refusing on `null` would fail
  // on correct behaviour, which is the fault the first form of the engine check had.
  const v = { ...draftValues(agent), gitConnectionId: "conn_unknown_kind", gitBaseRef: "main" };
  expect(gitSettingProblem(v, UNKNOWN)).toBeNull();
  // Once the eligible list IS known and does not hold it, the save is refused -- not merely warned
  // about, which is what this screen did before.
  expect(gitSettingProblem(v, KNOWN)).toBe("connection_not_eligible");
});

test("a_tool_that_needs_a_checkout_refuses_the_save_rather_than_only_warning", () => {
  const withTool = {
    ...draftValues(agent),
    tools: [{ tool_id: "git.open_pull_request", schema_version: 1, approval_off: false, safe_after_untrusted: false }],
    gitConnectionId: "",
    gitBaseRef: "",
  };
  expect(gitSettingProblem(withTool, KNOWN)).toBe("tool_needs_checkout");
  // `github.*` is NOT one of oaf-api's checkout prefixes: it needs a connection of the right kind,
  // which is a different rule, so it must not demand a checkout here.
  const githubOnly = { ...withTool, tools: [{ tool_id: "github.post_pull_request_review", schema_version: 1, approval_off: false, safe_after_untrusted: false }] };
  expect(gitSettingProblem(githubOnly, KNOWN)).toBeNull();
  // Only a built-in needs one, as oaf-api judges it: a package's `files.*` tool reads the run's files.
  const reads = (tool_id: string) => ({ ...withTool, tools: [{ tool_id, schema_version: 1, approval_off: false, safe_after_untrusted: false }] });
  expect(gitSettingProblem(reads("files.read"), KNOWN)).toBe("tool_needs_checkout");
  expect(gitSettingProblem(reads("files.read_text"), KNOWN)).toBeNull();
  // The catalogue not read yet refuses nothing.
  expect(gitSettingProblem(reads("files.read"), UNKNOWN)).toBeNull();
});

test("an_engine_that_does_not_declare_git_refuses_a_git_setting", () => {
  const v = { ...draftValues(agent), gitConnectionId: "conn_1", gitBaseRef: "main" };
  expect(gitSettingProblem(v, { ...KNOWN, engineSupportsGit: false })).toBe("engine_cannot_hold_git");
});

test("a_stored_pair_with_a_forbidden_extra_property_is_malformed", () => {
  // `GitSetting` forbids extras, so this is refused at publish while projecting to a valid-looking
  // pair in the form: the screen must know it is broken.
  expect(gitStoredMalformed({ ...agent, engine_settings: { git: { connection_id: "c", base_ref: "main", extra: true } } })).toBe(true);
  expect(gitStoredMalformed({ ...agent, engine_settings: { git: { connection_id: "c", base_ref: "main" } } })).toBe(false);
  expect(gitStoredMalformed({ ...agent, engine_settings: {} })).toBe(false);
  expect(gitStoredMalformed({ ...agent, engine_settings: { git: { connection_id: "c", base_ref: "a..b" } } })).toBe(true);
});

test("connections are sent only when the list changed (OpenAgenticFramework#754)", () => {
  const bound: Agent = { ...agent, connections: ["conn_repo", "conn_open"] };
  const values = draftValues(bound);
  expect(values.connections).toEqual(["conn_repo", "conn_open"]);
  expect(draftChange(bound, values)).toEqual({});
  expect(draftChange(bound, { ...values, connections: ["conn_repo", "conn_bearer"] })).toEqual({ connections: ["conn_repo", "conn_bearer"] });
  expect(draftChange(bound, { ...values, connections: [] })).toEqual({ connections: [] });
});

// --- the hosts the agent may reach (oaf-ui#11) ---------------------------------------------------

test("allowed_hosts_are_read_from_the_draft_and_sent_whole_including_an_emptied_list", () => {
  const reaching: Agent = { ...agent, allowed_hosts: ["api.example.com", "files.example.org"] };
  const values = draftValues(reaching);
  expect(values.allowedHosts).toEqual(["api.example.com", "files.example.org"]);
  // Read from the agent, so merely showing the field is not a change.
  expect(draftChange(reaching, values)).toEqual({});
  expect(draftChange(reaching, { ...values, allowedHosts: ["api.example.com"] })).toEqual({ allowed_hosts: ["api.example.com"] });
  expect(draftChange(reaching, { ...values, allowedHosts: ["files.example.org", "api.example.com"] })).toEqual({
    allowed_hosts: ["files.example.org", "api.example.com"],
  });
  // An emptied list is "it reaches nothing", which is a change and is sent as `[]`, never left out.
  expect(draftChange(reaching, { ...values, allowedHosts: [] })).toEqual({ allowed_hosts: [] });
  // And an agent with none gets the first host it is given.
  expect(draftChange(agent, { ...draftValues(agent), allowedHosts: ["api.example.com"] })).toEqual({ allowed_hosts: ["api.example.com"] });
  // The stored list is copied, so editing the values never writes through to the agent.
  values.allowedHosts.push("late.example.com");
  expect(reaching.allowed_hosts).toEqual(["api.example.com", "files.example.org"]);
});

test("a_list_is_sendable_within_the_bound_with_no_host_twice", () => {
  expect(allowedHostsValid([])).toBe(true);
  expect(allowedHostsValid(["api.example.com", "files.example.org"])).toBe(true);
  expect(allowedHostsValid(["api.example.com", "api.example.com"])).toBe(false);
  expect(allowedHostsValid(["https://api.example.com"])).toBe(false);
  expect(allowedHostsValid(Array.from({ length: MAX_ALLOWED_HOSTS }, (_, i) => `h${i}.example.com`))).toBe(true);
  expect(allowedHostsValid(Array.from({ length: MAX_ALLOWED_HOSTS + 1 }, (_, i) => `h${i}.example.com`))).toBe(false);
});

test("every_reason_a_stored_list_is_refused_is_named_so_the_gate_is_never_silent", () => {
  expect(storedHostProblem([])).toBeNull();
  expect(storedHostProblem(["api.example.com"])).toBeNull();
  // Written through the API: the control names it, and only a changed list holds the save.
  expect(storedHostProblem(["api.example.com", "https://old.example.com"])).toEqual({ reason: "not_a_host", host: "https://old.example.com" });
  // A host listed twice is refused by `allowedHostsValid` too, so it is named as well: a save held
  // with nothing on screen to explain it is worse than one that is not held at all.
  expect(storedHostProblem(["api.example.com", "api.example.com"])).toEqual({ reason: "twice", host: "api.example.com" });
  expect(allowedHostsValid(["api.example.com", "api.example.com"])).toBe(false);
});
