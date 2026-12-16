// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What a publish changes** (oaf-ui#145, N6): the agent page's Publish asks once, as the builder's
 * publish card does (decision 8), and the step names the draft's fields that differ from the live
 * version. Read from the draft (`getAgent`) and the live version's frozen definition
 * (`getAgentVersion`), field by field, never guessed.
 *
 * **Only what can be told for sure is named.** A frozen definition fills in what the draft left to
 * the workspace (a model, a fallback list, a limit): a draft field left empty (`null`, `use_tenant`)
 * against a filled live one may be the same setting, so it is not named. The service's own
 * `unpublished_changes` still says that something differs; the step says so when no field here does.
 */
import type { Agent } from "./agents";
import type { FrozenAgent } from "./profile";

/** The draft's fields, by their `Agent` name, that differ from the live version, in the profile's order. */
export function publishChanges(agent: Agent, live: FrozenAgent): string[] {
  const changed: string[] = [];
  const config = live.configuration;
  const text = (field: keyof Agent & keyof typeof config) => {
    if ((agent[field] ?? "") !== (config[field] ?? "")) changed.push(field);
  };
  text("name");
  text("purpose");
  text("role");
  text("specialisation");
  text("prompt");
  text("guidelines");
  text("background_knowledge");
  if (!sameJson(agent.examples ?? [], live.examples ?? [])) changed.push("examples");

  const model = live.model;
  if (agent.model && (agent.model.provider_id !== model.model.provider_id || agent.model.model_name !== model.model.model_name)) changed.push("model");
  if (Array.isArray(agent.fallback) && !sameJson(agent.fallback.map(pair), (model.fallback ?? []).map(pair))) changed.push("fallback");
  if (agent.reasoning_strategy != null && agent.reasoning_strategy !== model.reasoning_strategy) changed.push("reasoning_strategy");
  if (agent.creativity != null && agent.creativity !== model.creativity) changed.push("creativity");
  if (agent.max_tokens != null && agent.max_tokens !== model.max_tokens) changed.push("max_tokens");

  const tool = (t: { tool_id: string; schema_version: number; approval_off: boolean; safe_after_untrusted: boolean }) =>
    `${t.tool_id}@${t.schema_version}:${t.approval_off}:${t.safe_after_untrusted}`;
  const liveTools = (live.tools ?? []).map((t) => tool({ ...t.pin, approval_off: t.approval_off, safe_after_untrusted: t.safe_after_untrusted }));
  if (!sameSet(agent.tools.map(tool), liveTools)) changed.push("tools");
  if (!sameSet(agent.child_agents ?? [], (live.child_agents ?? []).map((c) => c.agent_id))) changed.push("child_agents");
  if (!sameSet(agent.connections ?? [], live.bound_connection_ids ?? [])) changed.push("connections");
  if (!sameSet(agent.allowed_hosts ?? [], live.allowed_hosts ?? [])) changed.push("allowed_hosts");

  const memory = live.memory;
  const draftMemory = agent.memory;
  if (draftMemory && memory && (draftMemory.conversation !== memory.conversation || draftMemory.notes !== memory.notes || draftMemory.notes_scope !== memory.notes_scope))
    changed.push("memory");
  if (Boolean(agent.summary_only) !== Boolean(live.summary_only)) changed.push("summary_only");
  if (Boolean(agent.long_lived) !== Boolean(live.long_lived)) changed.push("long_lived");

  const limits = live.limits ?? {};
  if (agent.max_steps != null && agent.max_steps !== limits.max_steps) changed.push("max_steps");
  if (agent.max_run_time != null && agent.max_run_time !== limits.max_run_time_s) changed.push("max_run_time");
  if (agent.idle_pause != null && agent.idle_pause !== limits.idle_pause_s) changed.push("idle_pause");
  // Money is a decimal string: "5" and "5.00" are the same limit.
  if (agent.max_spend != null && (limits.max_spend == null || Number(agent.max_spend) !== Number(limits.max_spend))) changed.push("max_spend");

  if (!sameJson(agent.input_schema ?? null, live.input_schema ?? null)) changed.push("input_schema");
  if (!sameJson(agent.output_schema ?? null, live.output_schema ?? null)) changed.push("output_schema");
  return changed;
}

function pair(choice: { provider_id: string; model_name: string }): string {
  return `${choice.provider_id}/${choice.model_name}`;
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();
  return left.length === right.length && left.every((x, i) => x === right[i]);
}

/** Equal as JSON with object keys in any order (arrays keep their order: examples are a sequence). */
function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
        .map(([k, v]) => [k, sorted(v)]),
    );
  return value;
}
