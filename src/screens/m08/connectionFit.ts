// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Which connections a step's tool takes: the kernel's `connection_fits`
 * (`oaf_kernel.contracts.m05_tools`), which publish and the test run apply. This only shapes the
 * choice; they decide.
 */
import type { ToolSummary } from "../m06/catalogue";

/** `HTTP_PATH_TOOLS`: the platform's tools that take a `path` under a connection's own address. */
const PATH_TOOLS: ReadonlySet<string> = new Set(["http.get", "http.request"]);
/**
 * The HTTP kinds a step can use. `http_basic` fits by the kernel's rule and has no route (oaf-api's
 * `kinds.json`), so a step that names one always fails: it is never offered.
 */
const ROUTED_HTTP_KINDS: ReadonlySet<string> = new Set(["http_api_key", "http_bearer"]);

/** The step's `tool` setting, when it is one. */
export interface StepTool {
  tool_id: string;
  schema_version: number;
  package: string | null;
}

export function stepTool(value: unknown): StepTool | null {
  if (typeof value !== "object" || value === null) return null;
  const { tool_id, schema_version, package: pkg } = value as Record<string, unknown>;
  if (typeof tool_id !== "string" || typeof schema_version !== "number") return null;
  return { tool_id, schema_version, package: typeof pkg === "string" ? pkg : null };
}

/** The tools a step can be given: the platform's and installed packages', each version once. */
export function stepTools(catalogue: readonly ToolSummary[]): ToolSummary[] {
  const key = (s: ToolSummary) => `${s.tool_id}@${s.schema_version}`;
  const times = new Map<string, number>();
  for (const s of catalogue) times.set(key(s), (times.get(key(s)) ?? 0) + 1);
  // The assistant's own tools run only in its conversations, and a publish refuses them (oaf-api#175).
  // An imported operation cannot run in a step (OpenAgenticFramework#671), and one version listed
  // twice is two packages', which an id cannot tell apart: both stay writable as JSON.
  return catalogue.filter((s) => !s.assistant_only && (s.source === "builtin" || s.source === "extension") && times.get(key(s)) === 1).sort((a, b) => a.name.localeCompare(b.name));
}

/** What the tool takes: one kind, an HTTP kind or none, or none at all. */
export type Takes = { kind: "one"; connection_kind: string } | { kind: "http" } | { kind: "none" };

/**
 * What the catalogue says `tool` takes, or `null` when it cannot be told: the catalogue is not read,
 * does not list that version, or lists it twice with different answers (two packages, one id).
 */
export function takesOf(tool: StepTool | null, catalogue: readonly ToolSummary[] | undefined): Takes | null {
  if (!tool || !catalogue) return null;
  const answers = catalogue.filter((s) => s.tool_id === tool.tool_id && s.schema_version === tool.schema_version).map((s) => takes(tool, s));
  const [first, ...rest] = answers;
  if (!first || rest.some((a) => JSON.stringify(a) !== JSON.stringify(first))) return null;
  return first;
}

function takes(tool: StepTool, summary: ToolSummary): Takes {
  if (summary.connection_kind) return { kind: "one", connection_kind: summary.connection_kind };
  // An imported tool may carry any id, and somebody's package may too: only the platform's take a path.
  const platform = (summary.source === "builtin" || summary.source === "extension") && (tool.package === null || tool.package.split("/", 1)[0] === "oaf");
  return platform && PATH_TOOLS.has(tool.tool_id) ? { kind: "http" } : { kind: "none" };
}

/** Whether a connection of `kind` can be used by a tool that takes `what`; anything, while that is not known. */
export function fits(what: Takes | null, kind: string): boolean {
  if (what === null) return true;
  if (what.kind === "one") return kind === what.connection_kind;
  return what.kind === "http" && ROUTED_HTTP_KINDS.has(kind);
}

/** An HTTP connection that admits no request yet (its `limits` are empty): it has no route. */
export function admitsNothing(connection: { kind: string; limits?: readonly unknown[] }): boolean {
  return ROUTED_HTTP_KINDS.has(connection.kind) && connection.limits?.length === 0;
}
