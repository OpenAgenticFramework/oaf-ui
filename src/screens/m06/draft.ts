// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The draft as the profile edits it**: the fields `updateAgentDraft` takes on oaf-api's published
 * document (`AgentDraftChange`), held as one set of values across every tab and saved together.
 *
 * One set, not one per tab, so a change on Configuration and a change on AI & Tools are one save
 * against one revision, and so the builder's split view (oaf-ui#20) can fill any field from outside.
 *
 * A save sends **only what changed** (absent is "leave it", `null` is "clear it": the contract's
 * rule), so a field this screen does not show is never overwritten with what it last read.
 *
 * Adding a field the API starts to accept is three lines here: the value, how it is read from the
 * agent, and how it is compared.
 */
import type { components } from "../../api/schema";
import type { JsonSchema } from "../../ds/patterns/schemaFormModel";
import { declaredInput, type Agent } from "./agents";

export type DraftChange = components["schemas"]["AgentDraftChange"];
export type ToolChoice = components["schemas"]["AgentToolChoice"];
export type ModelChoice = components["schemas"]["AgentModelChoice"];
export type DraftExample = components["schemas"]["DraftExample"];

/** `updateAgentDraft` takes at most this many examples, each side at most `EXAMPLE_MAX` characters. */
export const MAX_EXAMPLES = 20;
export const EXAMPLE_MAX = 20_000;

export interface DraftValues {
  name: string;
  prompt: string;
  guidelines: string;
  model: ModelChoice | null;
  /** The model settings (oaf-ui#52), as typed. Empty is "none of the agent's own". */
  reasoningStrategy: string;
  creativity: string;
  maxTokens: string;
  conversationMemory: boolean;
  /** Minutes, as typed; empty is "no limit of the agent's own". */
  maxRunTimeMinutes: string;
  tools: ToolChoice[];
  /**
   * The `git` engine setting, as the two fields oaf-api reads it with (`GitSetting`:
   * `connection_id` and `base_ref`, both required, extras forbidden). Empty strings mean "no git
   * setting", which is how an agent with no checkout is expressed — `engine_settings` then simply
   * does not name `git`.
   *
   * **Without this an agent cannot be given an acting tool at all**: publish refuses a `files.*` or
   * `git.*` tool whose agent has no `git` setting (`agent.setting_unsupported`), and no screen
   * wrote the field (oaf-ui#105).
   */
  gitConnectionId: string;
  gitBaseRef: string;
  /**
   * The output format (OpenAgenticFramework#601): `null` is free text, a schema is a structured
   * answer under `data`. `outputValid` is false while the Output section holds something that is not
   * a schema yet (a field with no name, JSON that does not parse); it gates the save and is never sent.
   */
  outputSchema: JsonSchema | null;
  outputValid: boolean;
  /** Input → expected output pairs, as typed. */
  examples: DraftExample[];
  /**
   * The input the agent declares (`input_schema`, #593), with per-field defaults (#601): `null` is no
   * declared input. `inputValid` is `outputValid`'s twin.
   */
  inputSchema: JsonSchema | null;
  inputValid: boolean;
  /**
   * The connections the draft binds (`connections`, OpenAgenticFramework#754), in the stored order.
   * The AI & Tools tab sets the agent's HTTP connection among them (`withHttpConnection`) and keeps
   * every other one as it is.
   */
  connections: string[];
}

export function draftValues(agent: Agent): DraftValues {
  return {
    name: agent.name,
    prompt: agent.prompt,
    guidelines: agent.guidelines ?? "",
    model: agent.model ?? null,
    reasoningStrategy: agent.reasoning_strategy ?? "",
    creativity: agent.creativity == null ? "" : String(agent.creativity),
    maxTokens: agent.max_tokens == null ? "" : String(agent.max_tokens),
    conversationMemory: agent.memory?.conversation ?? false,
    maxRunTimeMinutes: agent.max_run_time ? String(Math.round(agent.max_run_time / 60)) : "",
    gitConnectionId: gitSetting(agent).connection_id,
    gitBaseRef: gitSetting(agent).base_ref,
    outputSchema: (agent.output_schema as JsonSchema | null | undefined) ?? null,
    outputValid: true,
    inputSchema: declaredInput(agent),
    inputValid: true,
    examples: (agent.examples ?? []).map((e) => ({ input: e.input, output: e.output })),
    connections: [...(agent.connections ?? [])],
    tools: (agent.tools ?? []).map((tool) => ({
      tool_id: tool.tool_id,
      schema_version: tool.schema_version,
      approval_off: tool.approval_off,
      safe_after_untrusted: tool.safe_after_untrusted,
    })),
  };
}

/** Whether every example can be sent: both sides filled in and within the API's bounds. */
export function examplesValid(examples: readonly DraftExample[]): boolean {
  return (
    examples.length <= MAX_EXAMPLES &&
    examples.every((e) => e.input.trim() !== "" && e.output.trim() !== "" && e.input.length <= EXAMPLE_MAX && e.output.length <= EXAMPLE_MAX)
  );
}

const sameExamples = (a: readonly DraftExample[], b: readonly DraftExample[]) =>
  a.length === b.length && a.every((e, i) => e.input === b[i].input && e.output === b[i].output);

/** Whole minutes, 1 or more; anything else is not a run time. */
export function minutesValid(text: string): boolean {
  return text.trim() === "" || /^[1-9]\d{0,5}$/.test(text.trim());
}

const sameModel = (a: ModelChoice | null, b: ModelChoice | null) =>
  a === b || (a !== null && b !== null && a.provider_id === b.provider_id && a.model_name === b.model_name);

/**
 * The agent's `git` setting as two strings, or empty ones when it has none.
 *
 * `engine_settings` is an open map (`{[key: string]: unknown}`), so the value is read defensively:
 * a `git` that is not an object, or whose fields are not strings, reads as absent rather than
 * being coerced into something the form would then write back in a shape publish refuses.
 */
function gitSetting(agent: Agent): { connection_id: string; base_ref: string } {
  const raw = (agent.engine_settings ?? {})["git"];
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { connection_id: "", base_ref: "" };
  const held = raw as Record<string, unknown>;
  const connection = typeof held.connection_id === "string" ? held.connection_id : "";
  const ref = typeof held.base_ref === "string" ? held.base_ref : "";
  return { connection_id: connection, base_ref: ref };
}

/** A plain ref name, as oaf-api bounds it: it reaches `git clone` in the box. */
export const BASE_REF = /^[A-Za-z0-9_][A-Za-z0-9._/-]*$/;

/**
 * Whether the ref is one oaf-api will accept.
 *
 * **The pattern alone is weaker than the API.** `GitSetting.base_ref`
 * (`oaf-api/src/oaf_api/m06_agents/types.py:199-206`) applies that pattern **and** a validator
 * refusing `..`, `//` and a trailing `/`, `.` or `.lock`. Checking only the pattern here would let
 * this screen accept `a..b` and hand the person oaf-api's refusal at publish.
 */
export function baseRefValid(ref: string): boolean {
  if (ref === "" || ref.length > 255 || !BASE_REF.test(ref)) return false;
  if (ref.includes("..") || ref.includes("//")) return false;
  return !(ref.endsWith("/") || ref.endsWith(".") || ref.endsWith(".lock"));
}

/**
 * Whether the agent's stored `engine_settings.git` is present but not a usable pair.
 *
 * Includes the case the first form missed: a pair with an **extra** property. `GitSetting` forbids
 * extras, so `{connection_id, base_ref, extra}` is refused at publish while projecting to a
 * perfectly valid-looking pair here -- the screen would show no warning and the save would leave
 * the forbidden property in place.
 */
export function gitStoredMalformed(agent: Agent | null | undefined): boolean {
  if (!agent) return false;
  const raw = (agent.engine_settings ?? {})["git"];
  if (raw === undefined) return false;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return true;
  const held = raw as Record<string, unknown>;
  const keys = Object.keys(held).sort();
  if (keys.length !== 2 || keys[0] !== "base_ref" || keys[1] !== "connection_id") return true;
  return typeof held.connection_id !== "string" || typeof held.base_ref !== "string"
    || held.connection_id === "" || !baseRefValid(held.base_ref);
}

/** What the facts outside the form say about the `git` setting. `null` means "not known yet". */
export interface GitContext {
  /** The ids of connections of kind `github_token`; `null` while that read is in flight. */
  eligible: string[] | null;
  /** Whether the agent's engine declares `git`; `null` while the engines read is in flight. */
  engineSupportsGit: boolean | null;
  /** Whether the stored `engine_settings.git` is present but not a usable pair. */
  storedMalformed: boolean;
}

/** Every reason oaf-api would refuse this agent's `git` setting, named. */
export type GitProblem =
  | "half_filled"
  | "ref_invalid"
  | "connection_not_eligible"
  | "tool_needs_checkout"
  | "stored_malformed"
  | "engine_cannot_hold_git";

/** Tools that only work on a checkout, so only on an agent with `git` (`CHECKOUT_TOOL_PREFIXES`). */
const CHECKOUT_TOOLS = ["files.", "git."];

/**
 * The one reason this draft's `git` setting would be refused, or `null`.
 *
 * **This is the mechanism, and the messages are its report.** The first form of this screen
 * displayed a warning for a wrong-kind connection and for a tool needing a checkout, while the
 * validator accepted both — so the save went through and oaf-api refused it at publish, which is
 * the gap this whole change exists to close. A message is not a mechanism: the save gate and the
 * text the person reads now come from this function, so they cannot disagree.
 *
 * A fact that is **not known yet** (`null`) never produces a problem: refusing a save because a
 * connections read is in flight would fail on correct behaviour.
 */
export function gitSettingProblem(values: DraftValues, ctx: GitContext): GitProblem | null {
  const connection = values.gitConnectionId.trim();
  const ref = values.gitBaseRef.trim();
  const wantsCheckout = values.tools.some((tool) =>
    CHECKOUT_TOOLS.some((prefix) => tool.tool_id.startsWith(prefix)),
  );
  if (connection === "" && ref === "") {
    if (ctx.storedMalformed) return "stored_malformed";
    return wantsCheckout ? "tool_needs_checkout" : null;
  }
  if (connection === "" || ref === "") return "half_filled";
  if (!baseRefValid(ref)) return "ref_invalid";
  // An engine that does not declare `git` cannot hold one: publish refuses the name itself.
  if (ctx.engineSupportsGit === false) return "engine_cannot_hold_git";
  if (ctx.eligible !== null && !ctx.eligible.includes(connection)) return "connection_not_eligible";
  return null;
}

/** Whether the pair can be saved. Kept as the name the save gate reads. */
export function gitSettingValid(values: DraftValues, ctx: GitContext): boolean {
  return gitSettingProblem(values, ctx) === null;
}

const sameTools = (a: ToolChoice[], b: ToolChoice[]) =>
  a.length === b.length &&
  a.every(
    (tool, i) =>
      tool.tool_id === b[i].tool_id &&
      (tool.schema_version ?? null) === (b[i].schema_version ?? null) &&
      !!tool.approval_off === !!b[i].approval_off &&
      !!tool.safe_after_untrusted === !!b[i].safe_after_untrusted,
  );

/** The body of a save: the fields whose value differs from `agent`'s, and nothing else. */
export function draftChange(agent: Agent, values: DraftValues): DraftChange {
  const before = draftValues(agent);
  const change: DraftChange = {};
  if (values.name.trim() !== before.name) change.name = values.name.trim();
  if (values.prompt !== before.prompt) change.prompt = values.prompt;
  if (values.guidelines !== before.guidelines) change.guidelines = values.guidelines === "" ? null : values.guidelines;
  if (!sameModel(values.model, before.model)) change.model = values.model;
  if (values.reasoningStrategy !== before.reasoningStrategy) change.reasoning_strategy = values.reasoningStrategy === "" ? null : values.reasoningStrategy;
  // Compared as numbers, so "0.50" over a stored 0.5 is not a change.
  const creativity = values.creativity.trim() === "" ? null : Number(values.creativity.trim());
  if (creativity !== (agent.creativity ?? null)) change.creativity = creativity;
  const maxTokens = values.maxTokens.trim() === "" ? null : Number(values.maxTokens.trim());
  if (maxTokens !== (agent.max_tokens ?? null)) change.max_tokens = maxTokens;
  // `memory` is one object and the service replaces it whole (absent fields take their defaults), so
  // a change to conversation memory carries the notes settings as they stand rather than clearing them.
  if (values.conversationMemory !== before.conversationMemory)
    change.memory = { conversation: values.conversationMemory, notes: agent.memory?.notes ?? false, notes_scope: agent.memory?.notes_scope ?? "agent" };
  if (values.maxRunTimeMinutes.trim() !== before.maxRunTimeMinutes)
    change.max_run_time = values.maxRunTimeMinutes.trim() === "" ? null : Number(values.maxRunTimeMinutes.trim()) * 60;
  if (!sameTools(values.tools, before.tools)) change.tools = values.tools;
  if (values.connections.length !== before.connections.length || values.connections.some((id, i) => id !== before.connections[i]))
    change.connections = values.connections;
  // Compared as JSON: untouched, it is the agent's own object, so only an edit is a change.
  if (JSON.stringify(values.outputSchema) !== JSON.stringify(before.outputSchema)) change.output_schema = values.outputSchema;
  if (!sameExamples(values.examples, before.examples)) change.examples = values.examples;
  // oaf-api admits a non-null `input_schema` only with `OAF_AGENT_INPUT_SCHEMA` on; off, the save is
  // refused with `agent.setting_unsupported` and shown by its key, as any refusal.
  if (JSON.stringify(values.inputSchema) !== JSON.stringify(before.inputSchema)) change.input_schema = values.inputSchema;
  // **`engine_settings` is replaced whole**, like `memory` above: the service takes the map as
  // given, so the other settings this screen does not show (`memory.conversation` is the engine's
  // own, written through `memory`) are carried across rather than dropped. A cleared pair removes
  // the `git` key instead of writing an empty one, which publish would refuse as malformed.
  if (values.gitConnectionId.trim() !== before.gitConnectionId || values.gitBaseRef.trim() !== before.gitBaseRef) {
    const settings: Record<string, unknown> = { ...(agent.engine_settings ?? {}) };
    if (values.gitConnectionId.trim() === "" && values.gitBaseRef.trim() === "") delete settings["git"];
    else settings["git"] = { connection_id: values.gitConnectionId.trim(), base_ref: values.gitBaseRef.trim() };
    change.engine_settings = settings;
  }
  return change;
}
