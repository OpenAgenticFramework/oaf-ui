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
 *
 * **Every field `AgentDraftChange` takes is now one of these** except the two with tickets of
 * their own — the engine (oaf-ui#20) and runner labels (oaf-ui#25). Most of the rest arrived with
 * oaf-ui#58, and the hosts the agent may reach with oaf-ui#11, which is why several of them read
 * from a value the profile had only ever shown read-only off a published version.
 */
import type { components } from "../../api/schema";
import type { JsonSchema } from "../../ds/patterns/schemaFormModel";
import { hostValid } from "../hosts";
import { fromUnits, parseAmount, toUnits } from "../m13/money";
import { declaredInput, type Agent } from "./agents";

export type DraftChange = components["schemas"]["AgentDraftChange"];
export type EngineChoice = components["schemas"]["EngineChoice"];
export type ToolChoice = components["schemas"]["AgentToolChoice"];
export type ModelChoice = components["schemas"]["AgentModelChoice"];
export type DraftExample = components["schemas"]["DraftExample"];
export type NotesScope = components["schemas"]["AgentMemory"]["notes_scope"];
/** The draft's own fallback: a list of models to try in order, or the workspace's own list. */
export type FallbackChoice = ModelChoice[] | "use_tenant";

/** `updateAgentDraft` takes at most this many examples, each side at most `EXAMPLE_MAX` characters. */
export const MAX_EXAMPLES = 20;
export const EXAMPLE_MAX = 20_000;
/** `AgentDraftChange`'s own bounds, as `openapi/v1.json` states them. */
export const MAX_FALLBACK_MODELS = 10;
export const MAX_CHILD_AGENTS = 20;
export const TEXT_MAX = 20_000;
/** `allowed_hosts`: at most fifty entries. */
export const MAX_ALLOWED_HOSTS = 50;
/** oaf-api stores `max_steps` and `idle_pause` in a Postgres `integer`. */
export const INT_MAX = 2_147_483_647;

export interface DraftValues {
  name: string;
  /**
   * The engine that runs the agent (oaf-ui#20): an id and an exact version, never a range. `null` is
   * "none chosen", which oaf-api fills with the installation's default engine.
   */
  engine: EngineChoice | null;
  prompt: string;
  guidelines: string;
  /**
   * The rest of section 1's configuration (oaf-ui#58): what the agent is for, the part it plays, and
   * what it should already know. Empty is "not written": the field is cleared with `null`.
   */
  purpose: string;
  role: string;
  backgroundKnowledge: string;
  /** The picture, as the id of a file uploaded under this agent. Empty is "no picture". */
  avatarFileId: string;
  /** The robot's seed (`avatar_seed`): not draft content (no new version), but saved with the rest. */
  avatarSeed: string;
  model: ModelChoice | null;
  /** The model settings (oaf-ui#52), as typed. Empty is "none of the agent's own". */
  reasoningStrategy: string;
  creativity: string;
  maxTokens: string;
  /**
   * The models to try when the chosen one fails (oaf-ui#58). `"use_tenant"` is the workspace's own
   * list, which is the default; an array is this agent's own, and an empty array is "no fallback".
   */
  fallback: FallbackChoice;
  conversationMemory: boolean;
  /**
   * Notes memory (oaf-ui#58): whether a run may keep facts for later runs, and whether those notes
   * belong to the agent or to one thread. Both are fields of the one `memory` object.
   */
  notesMemory: boolean;
  notesScope: NotesScope;
  /** Minutes, as typed; empty is "no limit of the agent's own". */
  maxRunTimeMinutes: string;
  /** The other two limits, as typed (oaf-ui#58); empty is "no limit of the agent's own". */
  maxSteps: string;
  /** A decimal amount of money, as typed. */
  maxSpend: string;
  /**
   * Whether the agent's box stays up between messages, and how long it waits idle before it is
   * paused (seconds, as typed; empty is the installation's own period). Only a long-lived agent is
   * paused, but the field is shown either way so a stored value can always be cleared.
   */
  longLived: boolean;
  idlePauseSeconds: string;
  /** Whether a run keeps only its summary rather than its input and output. */
  summaryOnly: boolean;
  tools: ToolChoice[];
  /** The agents this one may call as tools, by id, in the stored order. */
  childAgents: string[];
  /**
   * The hosts the agent's tools may reach (`allowed_hosts`, oaf-ui#11), in the stored order.
   *
   * **An empty list is "none"**, not "any": an agent built to fetch a page and published with no
   * host reaches nothing, which is the whole reason this field needed an editor.
   */
  allowedHosts: string[];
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

/**
 * A stored decimal amount as a person would type it back: `"5.000000"` reads `"5"`.
 *
 * On the same scaled integers M04's amounts use, so a value the API sends at its own scale does not
 * read back as a change the moment the field is shown.
 */
export function plainAmount(amount: string): string {
  const units = toUnits(amount);
  return units === null ? amount : fromUnits(units);
}

export function draftValues(agent: Agent): DraftValues {
  return {
    name: agent.name,
    engine: agent.engine ? { engine_id: agent.engine.engine_id, version: agent.engine.version } : null,
    prompt: agent.prompt,
    guidelines: agent.guidelines ?? "",
    purpose: agent.purpose ?? "",
    role: agent.role ?? "",
    backgroundKnowledge: agent.background_knowledge ?? "",
    avatarFileId: agent.avatar_file_id ?? "",
    avatarSeed: agent.avatar_seed,
    model: agent.model ?? null,
    reasoningStrategy: agent.reasoning_strategy ?? "",
    creativity: agent.creativity == null ? "" : String(agent.creativity),
    maxTokens: agent.max_tokens == null ? "" : String(agent.max_tokens),
    fallback: agent.fallback === "use_tenant" ? "use_tenant" : (agent.fallback ?? []).map((m) => ({ provider_id: m.provider_id, model_name: m.model_name })),
    conversationMemory: agent.memory?.conversation ?? false,
    notesMemory: agent.memory?.notes ?? false,
    notesScope: agent.memory?.notes_scope ?? "agent",
    maxRunTimeMinutes: agent.max_run_time ? String(Math.round(agent.max_run_time / 60)) : "",
    maxSteps: agent.max_steps == null ? "" : String(agent.max_steps),
    maxSpend: agent.max_spend == null ? "" : plainAmount(agent.max_spend),
    longLived: agent.long_lived ?? false,
    idlePauseSeconds: agent.idle_pause == null ? "" : String(agent.idle_pause),
    summaryOnly: agent.summary_only ?? false,
    childAgents: [...(agent.child_agents ?? [])],
    allowedHosts: [...(agent.allowed_hosts ?? [])],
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

/**
 * A whole count as oaf-api bounds `max_steps` and `idle_pause`: empty, or an integer from 1 up.
 *
 * The ceiling is this side's own: the document states only `minimum: 1`, and oaf-api's column is a
 * Postgres `integer`, so a larger number is refused by the store rather than by the schema.
 */
export function wholeCountValid(text: string): boolean {
  const s = text.trim();
  return s === "" || (/^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= INT_MAX);
}

/**
 * A spend limit as typed: empty, or an amount above zero.
 *
 * `max_spend` is `exclusiveMinimum: 0`, so "0" is not "no limit" — it is a limit nothing can run
 * under, and the API refuses it. `parseAmount` is M04's own reading of a typed amount (a comma as
 * the decimal separator, no thousands separator, six places), so the two screens that take money
 * agree on what a person wrote.
 */
export function spendValid(text: string): boolean {
  return text.trim() === "" || parseAmount(text) !== null;
}

/**
 * Whether the fallback can be sent: the workspace's list, or a list of whole pairs within the bound.
 *
 * A row whose model is not chosen yet is the case this exists for. The control adds a row naming a
 * provider and no model, so that half-filled pair is on screen the moment the person adds one —
 * sending it would be a 422 for a field they can see.
 */
export function fallbackValid(fallback: FallbackChoice): boolean {
  if (fallback === "use_tenant") return true;
  return fallback.length <= MAX_FALLBACK_MODELS && fallback.every((m) => m.provider_id.trim() !== "" && m.model_name.trim() !== "");
}

/** Whether the child agents can be sent: within the bound, each named once. */
export function childAgentsValid(ids: readonly string[]): boolean {
  return ids.length <= MAX_CHILD_AGENTS && ids.every((id) => id.trim() !== "") && new Set(ids).size === ids.length;
}

/** Whether the hosts can be sent: within the bound, each a host name, none of them twice. */
export function allowedHostsValid(hosts: readonly string[]): boolean {
  return hosts.length <= MAX_ALLOWED_HOSTS && hosts.every(hostValid) && new Set(hosts).size === hosts.length;
}

/** Why a list already on the agent is one this screen would not save, and which entry it is about. */
export interface StoredHostProblem {
  reason: "not_a_host" | "twice";
  host: string;
}

/**
 * The first reason the stored list would not be saved as it stands, or `null`.
 *
 * `updateAgentDraft` is not the only writer: a host written through the API, or by an installation
 * that bounds them differently, can be on the agent already. **Every reason `allowedHostsValid`
 * refuses a list is named here**, so the save gate and the message cannot disagree — a gate that
 * holds Save with nothing on screen to explain it is the fault the `git` setting had, in reverse.
 *
 * The gate holds **only a list this screen changed** (`draftChange`'s `allowed_hosts`), so one odd
 * stored entry cannot freeze every other save on the agent while nobody is editing hosts at all.
 */
export function storedHostProblem(hosts: readonly string[]): StoredHostProblem | null {
  const notAHost = hosts.find((host) => !hostValid(host));
  if (notAHost !== undefined) return { reason: "not_a_host", host: notAHost };
  const twice = hosts.find((host, i) => hosts.indexOf(host) !== i);
  return twice === undefined ? null : { reason: "twice", host: twice };
}

/**
 * Whether the memory settings and `summary_only` contradict each other.
 *
 * `publishAgent` admits conversation memory **never on a `summary_only` agent** (S30-1): a run that
 * keeps only its summary has no turns to hand to the next one. The two controls are on one tab, so
 * this gates the save as well as showing the message — a warning the validator does not share is
 * the fault the `git` setting had, where the screen said no and saved it anyway.
 */
export function memoryConflict(values: DraftValues): boolean {
  return values.summaryOnly && values.conversationMemory;
}

const sameModel = (a: ModelChoice | null, b: ModelChoice | null) =>
  a === b || (a !== null && b !== null && a.provider_id === b.provider_id && a.model_name === b.model_name);

/**
 * Whether two fallback choices are the same. `"use_tenant"` and `[]` are **not** the same: the first
 * takes the workspace's list, the second says this agent has no fallback at all.
 */
const sameFallback = (a: FallbackChoice, b: FallbackChoice) => {
  if (a === "use_tenant" || b === "use_tenant") return a === b;
  return a.length === b.length && a.every((m, i) => m.provider_id === b[i].provider_id && m.model_name === b[i].model_name);
};

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * A typed whole count as the number to send, `null` for an empty field, or `undefined` for text
 * that is not a count at all — which means "send nothing for this field".
 */
const typedCount = (text: string): number | null | undefined => {
  if (!wholeCountValid(text)) return undefined;
  return text.trim() === "" ? null : Number(text.trim());
};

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
  /** The ids of the catalogue's built-in tools; `null` while that read is in flight. */
  builtinTools: ReadonlySet<string> | null;
}

/** The built-in tools of the catalogue, for `GitContext`. */
export function builtinToolIds(tools: readonly { tool_id: string; source: string }[] | undefined): ReadonlySet<string> | null {
  return tools ? new Set(tools.filter((tool) => tool.source === "builtin").map((tool) => tool.tool_id)) : null;
}

/** Every reason oaf-api would refuse this agent's `git` setting, named. */
export type GitProblem =
  | "half_filled"
  | "ref_invalid"
  | "connection_not_eligible"
  | "tool_needs_checkout"
  | "stored_malformed"
  | "engine_cannot_hold_git";

/**
 * Built-in tools that only work on a checkout, so only on an agent with `git` (`CHECKOUT_TOOL_PREFIXES`).
 * Only a built-in: a package's `files.read_text` reads the run's files and needs no checkout (oaf-ui#269).
 */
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
  const wantsCheckout = values.tools.some(
    (tool) => ctx.builtinTools?.has(tool.tool_id) && CHECKOUT_TOOLS.some((prefix) => tool.tool_id.startsWith(prefix)),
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
  if (values.engine !== null && (values.engine.engine_id !== before.engine?.engine_id || values.engine.version !== before.engine?.version))
    change.engine = values.engine;
  if (values.prompt !== before.prompt) change.prompt = values.prompt;
  if (values.guidelines !== before.guidelines) change.guidelines = values.guidelines === "" ? null : values.guidelines;
  if (values.purpose !== before.purpose) change.purpose = values.purpose === "" ? null : values.purpose;
  if (values.role !== before.role) change.role = values.role === "" ? null : values.role;
  if (values.backgroundKnowledge !== before.backgroundKnowledge)
    change.background_knowledge = values.backgroundKnowledge === "" ? null : values.backgroundKnowledge;
  if (values.avatarFileId !== before.avatarFileId) change.avatar_file_id = values.avatarFileId === "" ? null : values.avatarFileId;
  // Sent only when changed: another robot, or back to the previous one.
  if (values.avatarSeed !== before.avatarSeed) change.avatar_seed = values.avatarSeed;
  if (!sameModel(values.model, before.model)) change.model = values.model;
  if (!sameFallback(values.fallback, before.fallback)) change.fallback = values.fallback;
  if (values.reasoningStrategy !== before.reasoningStrategy) change.reasoning_strategy = values.reasoningStrategy === "" ? null : values.reasoningStrategy;
  // Compared as numbers, so "0.50" over a stored 0.5 is not a change.
  const creativity = values.creativity.trim() === "" ? null : Number(values.creativity.trim());
  if (creativity !== (agent.creativity ?? null)) change.creativity = creativity;
  const maxTokens = values.maxTokens.trim() === "" ? null : Number(values.maxTokens.trim());
  if (maxTokens !== (agent.max_tokens ?? null)) change.max_tokens = maxTokens;
  // `memory` is one object and the service replaces it whole (absent fields take their defaults), so
  // a change to any of its three fields sends all three as the form holds them. Sending only the one
  // that moved would let the other two take their defaults, which would quietly turn notes off.
  if (
    values.conversationMemory !== before.conversationMemory ||
    values.notesMemory !== before.notesMemory ||
    values.notesScope !== before.notesScope
  )
    change.memory = { conversation: values.conversationMemory, notes: values.notesMemory, notes_scope: values.notesScope };
  if (values.maxRunTimeMinutes.trim() !== before.maxRunTimeMinutes)
    change.max_run_time = values.maxRunTimeMinutes.trim() === "" ? null : Number(values.maxRunTimeMinutes.trim()) * 60;
  // **Half-typed text is left alone, not sent.** `Number("ab")` is `NaN`, which differs from every
  // stored value and serialises as `null` — so comparing it would read as "clear this limit". The
  // save gate holds such a field anyway; this makes the body right even if a caller does not.
  const maxSteps = typedCount(values.maxSteps);
  if (maxSteps !== undefined && maxSteps !== (agent.max_steps ?? null)) change.max_steps = maxSteps;
  // Money is compared on scaled integers and sent as a string, never as a float: "5" over a stored
  // "5.000000" is not a change.
  if (spendValid(values.maxSpend)) {
    const want = values.maxSpend.trim() === "" ? null : parseAmount(values.maxSpend);
    const have = agent.max_spend ?? null;
    const same = want === null ? have === null : have !== null && toUnits(have) === toUnits(want);
    if (!same) change.max_spend = want;
  }
  if (values.longLived !== before.longLived) change.long_lived = values.longLived;
  const idlePause = typedCount(values.idlePauseSeconds);
  if (idlePause !== undefined && idlePause !== (agent.idle_pause ?? null)) change.idle_pause = idlePause;
  if (values.summaryOnly !== before.summaryOnly) change.summary_only = values.summaryOnly;
  if (!sameTools(values.tools, before.tools)) change.tools = values.tools;
  if (!sameIds(values.childAgents, before.childAgents)) change.child_agents = values.childAgents;
  // The whole list, as the field holds it: `[]` is "it reaches nothing", which is a change worth
  // sending, so an emptied list is never left out as though nothing had moved.
  if (!sameIds(values.allowedHosts, before.allowedHosts)) change.allowed_hosts = values.allowedHosts;
  if (!sameIds(values.connections, before.connections)) change.connections = values.connections;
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
