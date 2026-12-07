// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Reading the platform-rendered diff** an approval carries (`change_diff`, oaf-ui#117). The service
 * renders it; the screen only lays out what it says, never computes a diff of its own. Two shapes are
 * known:
 *
 * - **A workflow's** (M08 `ApprovalView.diff`): a JSON list of entries, one per node, edge or setting
 *   that differs from the published version, each `{target, id, change, before, after}`.
 * - **An agent's** (M06 `ApprovalView.diff`): one line per draft field that differs,
 *   `<field>: <before as JSON> -> <after as JSON>`, plus `allowed_hosts (unchanged): <JSON>`.
 *
 * Anything else is `text` (already words, shown as they are) or `unknown` (JSON the screen cannot
 * read, shown as a count with the technical view behind a disclosure).
 */

export type WorkflowEntry = {
  target: "node" | "edge" | "setting";
  id: string;
  change: "added" | "removed" | "changed";
  before?: unknown;
  after?: unknown;
};

export type FieldLine = { field: string; unchanged: boolean; before: unknown; after: unknown };

export type ReadDiff =
  | { kind: "workflow"; entries: WorkflowEntry[] }
  | { kind: "agent"; fields: FieldLine[] }
  | { kind: "text"; text: string }
  | { kind: "unknown"; count: number; text: string };

const TARGETS = new Set(["node", "edge", "setting"]);
const CHANGES = new Set(["added", "removed", "changed"]);

export function readDiff(diff: string): ReadDiff {
  const trimmed = diff.trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = undefined;
    }
    if (parsed !== undefined) {
      if (Array.isArray(parsed) && parsed.every(isWorkflowEntry)) return { kind: "workflow", entries: parsed };
      return { kind: "unknown", count: Array.isArray(parsed) ? parsed.length : 1, text: diff };
    }
  }
  const fields = agentFields(trimmed);
  if (fields) return { kind: "agent", fields };
  return { kind: "text", text: diff };
}

function isWorkflowEntry(value: unknown): value is WorkflowEntry {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const e = value as Record<string, unknown>;
  return typeof e.target === "string" && TARGETS.has(e.target) && typeof e.id === "string" && typeof e.change === "string" && CHANGES.has(e.change);
}

const FIELD_LINE = /^([a-z][a-z0-9_]*)( \(unchanged\))?: (.*)$/;

/** Every line an agent field line, or `null`: one line that is not makes the whole thing text. */
function agentFields(text: string): FieldLine[] | null {
  if (text === "") return null;
  const out: FieldLine[] = [];
  for (const line of text.split("\n")) {
    const m = FIELD_LINE.exec(line);
    if (!m) return null;
    const [, field, unchanged, rest] = m;
    if (unchanged) {
      const value = json(rest);
      if (value === NOT_JSON) return null;
      out.push({ field, unchanged: true, before: value, after: value });
      continue;
    }
    const split = beforeAfter(rest);
    if (!split) return null;
    out.push({ field, unchanged: false, ...split });
  }
  return out;
}

const NOT_JSON = Symbol("not json");

function json(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return NOT_JSON;
  }
}

/** `<JSON> -> <JSON>`: the arrow can sit inside either value, so the split is where both sides parse. */
function beforeAfter(rest: string): { before: unknown; after: unknown } | null {
  for (let at = rest.indexOf(" -> "); at !== -1; at = rest.indexOf(" -> ", at + 1)) {
    const before = json(rest.slice(0, at));
    const after = json(rest.slice(at + 4));
    if (before !== NOT_JSON && after !== NOT_JSON) return { before, after };
  }
  return null;
}

/** An edge's ends: from its stored value, else from its id `<from>.<port>-><to>.<port>`. */
export function edgeEnds(entry: WorkflowEntry): { from: string; to: string } {
  const value = (entry.after ?? entry.before) as { from_node?: unknown; to_node?: unknown } | null | undefined;
  if (value && typeof value.from_node === "string" && typeof value.to_node === "string") return { from: value.from_node, to: value.to_node };
  const [from = entry.id, to = ""] = entry.id.split("->");
  return { from: from.split(".")[0], to: to.split(".")[0] };
}

/** A node's kind slug, from its stored value. */
export function nodeKind(entry: WorkflowEntry): string | null {
  const value = (entry.after ?? entry.before) as { kind?: { slug?: unknown } } | null | undefined;
  return value && value.kind && typeof value.kind.slug === "string" ? value.kind.slug : null;
}

/** What differs in a changed node: its top-level fields, and inside `settings` each setting by name. */
export function changedParts(entry: WorkflowEntry): string[] {
  const b = (entry.before ?? {}) as Record<string, unknown>;
  const a = (entry.after ?? {}) as Record<string, unknown>;
  const out: string[] = [];
  for (const key of [...new Set([...Object.keys(b), ...Object.keys(a)])].sort()) {
    if (key === "position" || same(b[key], a[key])) continue;
    if (key === "settings") {
      const bs = (b.settings ?? {}) as Record<string, unknown>;
      const as = (a.settings ?? {}) as Record<string, unknown>;
      for (const s of [...new Set([...Object.keys(bs), ...Object.keys(as)])].sort()) if (!same(bs[s], as[s])) out.push(s);
    } else out.push(key);
  }
  return out;
}

const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

/** `ask_support` reads as "ask support". */
export const words = (id: string) => id.replace(/_/g, " ");

/** A value as a person reads it: text as text, a list joined, an object as `key: value` pairs. */
export function plain(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(plain).filter((v) => v !== "").join(", ");
  if (typeof value === "object")
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${words(k)}: ${plain(v)}`)
      .join("; ");
  return String(value);
}
