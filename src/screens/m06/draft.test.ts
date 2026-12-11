// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { Agent } from "./agents";
import {
  draftChange,
  draftValues,
  gitSettingProblem,
  gitSettingValid,
  gitStoredMalformed,
  minutesValid,
  type GitContext,
} from "./draft";
import { creativityValid, maxTokensValid, visibleModelSettings, type ModelInfo } from "./modelSettings";

const agent: Agent = {
  id: "agt_1",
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

const KNOWN: GitContext = { eligible: ["conn_1", "conn_2"], engineSupportsGit: true, storedMalformed: false };
/** Nothing known yet: a read in flight must never produce a refusal. */
const UNKNOWN: GitContext = { eligible: null, engineSupportsGit: null, storedMalformed: false };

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
