// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What the mapping panel writes and reads, without evaluating anything** (Task 6b; ADR 0003: the UI
 * never evaluates an expression, M08 alone does).
 *
 * - `fieldsOf(items)` lists the field paths of real items (the last run's output of a node, or a
 *   pinned sample), with the JSON type seen, for the field picker and for completion.
 * - `fieldReference(path, type)` is what the picker writes: a holed reference, `{{ item.a.b }}`, or for a
 *   list or an object the whole expression `item.a.b`, since a hole always gives text (ADR 0003).
 *   `defaultReference(path, text, type)` is "use a default when missing": the optional form
 *   `{{ item.?a.?b.orValue(<default>) }}`, whole for a list or an object too (P4S-8: `default(x, d)` is not in the language).
 * - `tokenize(text)` splits an expression for highlighting: text outside holes, hole marks, and inside
 *   holes (or a whole expression) identifiers, strings, numbers, operators. It is a highlighter, not a
 *   parser: a wrong colour is the worst it can do, and the service's check is what marks problems.
 * - `completionAt(text, caret, fields)` offers the field names that can follow `item.` (or a deeper
 *   path) at the caret.
 *
 * Mapping keys are the contract's (`Mapping.fields`: `^[A-Za-z_][A-Za-z0-9_]{0,63}$`, at most 200).
 */

export type FieldType = "string" | "number" | "boolean" | "null" | "object" | "array";

export interface FieldInfo {
  /** Path segments under `item`. */
  path: readonly string[];
  type: FieldType;
}

export const MAPPING_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
export const MAX_MAPPING_FIELDS = 200;
/** ADR 0003 / Gaps G3: an expression longer than this is refused before the parser. */
export const MAX_EXPRESSION_LENGTH = 4_096;
/** How long the panel waits after the last keystroke before it asks for a preview (Task 6b). */
export const PREVIEW_DEBOUNCE_MS = 400;

/** How deep the picker walks into nested objects; deeper fields are still reachable by typing. */
const MAX_DEPTH = 4;
/** At most this many fields are offered, so a very wide item does not swamp the picker. */
const MAX_FIELDS = 300;

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

function typeOf(value: unknown): FieldType {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  switch (typeof value) {
    case "string":
      return "string";
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    default:
      return "object";
  }
}

/**
 * Every field path in `items`, in first-seen order, each once. A path seen with different types keeps
 * the first non-null one. Only object keys are walked (a list is a leaf: its elements have no stable
 * name to pick).
 */
export function fieldsOf(items: readonly unknown[]): FieldInfo[] {
  const seen = new Map<string, FieldInfo>();
  const walk = (value: unknown, path: string[]) => {
    if (seen.size >= MAX_FIELDS) return;
    if (path.length > 0) {
      const key = path.join("\u0000");
      const type = typeOf(value);
      const before = seen.get(key);
      if (!before) seen.set(key, { path: [...path], type });
      else if (before.type === "null" && type !== "null") before.type = type;
    }
    if (path.length < MAX_DEPTH && value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) walk(v, [...path, k]);
    }
  };
  for (const item of items) walk(item, []);
  return [...seen.values()];
}

/** `item.a.b`, or `item["a-b"]` for a key that is not an identifier. `optional` selects with `.?`. */
export function selector(path: readonly string[], optional = false): string {
  let out = "item";
  for (const seg of path) {
    if (IDENT.test(seg)) out += optional ? `.?${seg}` : `.${seg}`;
    else out += optional ? `[?${JSON.stringify(seg)}]` : `[${JSON.stringify(seg)}]`;
  }
  return out;
}

/** A list or an object keeps its type only as a whole expression: in a hole it becomes text. */
const isWhole = (type: FieldType | undefined): boolean => type === "array" || type === "object";
const written = (expression: string, whole: boolean): string => (whole ? expression : `{{ ${expression} }}`);

/** The picker's reference: `{{ item.<path> }}`, or `item.<path>` for a list or an object. */
export const fieldReference = (path: readonly string[], type?: FieldType): string => written(selector(path), isWhole(type));

/** A CEL literal for a default typed as text: of the field's type when the text is one, else a string.
 *  A list's or an object's is its JSON, or the empty one. */
export function defaultLiteral(text: string, type: FieldType | undefined): string {
  const trimmed = text.trim();
  if (type === "number" && trimmed !== "" && Number.isFinite(Number(trimmed))) return String(Number(trimmed));
  if (type === "boolean" && (trimmed === "true" || trimmed === "false")) return trimmed;
  if (isWhole(type)) {
    try {
      const value: unknown = JSON.parse(trimmed);
      // `{{` inside a string would open a hole.
      if (typeOf(value) === type) return JSON.stringify(value).replace(/\{\{/g, "{\\u007b");
    } catch {
      // Not JSON: the empty one.
    }
    return type === "array" ? "[]" : "{}";
  }
  return JSON.stringify(text);
}

/** "Use a default when missing": `{{ item.?a.?b.orValue(<default>) }}`; `whole` keeps a whole expression whole. */
export const defaultReference = (path: readonly string[], text: string, type?: FieldType, whole = false): string =>
  written(`${selector(path, true)}.orValue(${defaultLiteral(text, type)})`, whole || isWhole(type));

/** The field path a mapping value references, when it is exactly what the picker (or the default form) writes:
 *  one field, its default a single literal. "Use a default" replaces the whole value, so anything more is not one. */
export function referencedPath(value: string): { path: string[]; optional: boolean; whole: boolean } | null {
  const text = value.trim();
  const hole = /^\{\{(.*)\}\}$/s.exec(text);
  const m = /^(item(?:(?:\.\??[A-Za-z_][A-Za-z0-9_]*)|(?:\[\??"(?:[^"\\]|\\.)*"\]))+)(?:\.orValue\((.*)\))?$/.exec((hole ? hole[1] : text).trim());
  if (!m) return null;
  if (m[2] !== undefined) {
    try {
      JSON.parse(m[2]); // One literal, as `defaultLiteral` writes it.
    } catch {
      return null;
    }
  }
  const path: string[] = [];
  const seg = /\.\??([A-Za-z_][A-Za-z0-9_]*)|\[\??("(?:[^"\\]|\\.)*")\]/g;
  let s: RegExpExecArray | null;
  const body = m[1].slice("item".length);
  while ((s = seg.exec(body))) path.push(s[1] ?? (JSON.parse(s[2]) as string));
  return { path, optional: m[2] !== undefined, whole: hole === null };
}

/** A key the mapping does not have yet, from `base` (a field's last segment), valid as a mapping key. */
export function freeKey(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let stem = base.replace(/[^A-Za-z0-9_]/g, "_");
  if (!/^[A-Za-z_]/.test(stem)) stem = `f_${stem}`;
  stem = stem.slice(0, 60) || "field";
  if (!used.has(stem)) return stem;
  for (let n = 2; n < 1000; n++) if (!used.has(`${stem}_${n}`)) return `${stem}_${n}`;
  return `${stem}_${Date.now() % 1000}`;
}

// ---- highlighting -------------------------------------------------------------------------------

export type TokenKind = "text" | "hole" | "ident" | "item" | "string" | "number" | "keyword" | "operator" | "space";
export interface Token {
  kind: TokenKind;
  text: string;
}

const KEYWORDS = new Set(["true", "false", "null", "in", "has", "size", "orValue", "matches", "startsWith", "endsWith", "contains"]);
const CEL_TOKEN = /\s+|"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?u?|[A-Za-z_][A-Za-z0-9_]*|\?\.|\.\?|&&|\|\||[=!<>]=|[-+*/%<>!?:.,()[\]{}]|./gy;

function celTokens(code: string, out: Token[]): void {
  CEL_TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while (CEL_TOKEN.lastIndex < code.length && (m = CEL_TOKEN.exec(code))) {
    const text = m[0];
    let kind: TokenKind;
    if (/^\s/.test(text)) kind = "space";
    else if (text[0] === '"' || text[0] === "'") kind = "string";
    else if (/^\d/.test(text)) kind = "number";
    else if (text === "item" || text === "items") kind = "item";
    else if (KEYWORDS.has(text)) kind = "keyword";
    else if (/^[A-Za-z_]/.test(text)) kind = "ident";
    else kind = "operator";
    out.push({ kind, text });
  }
}

/** Tokens of `text`: holed text when it contains `{{`, otherwise one whole CEL expression. */
export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  if (!text.includes("{{")) {
    celTokens(text, out);
    return out;
  }
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf("{{", at);
    if (open < 0) {
      out.push({ kind: "text", text: text.slice(at) });
      break;
    }
    if (open > at) out.push({ kind: "text", text: text.slice(at, open) });
    const close = text.indexOf("}}", open + 2);
    out.push({ kind: "hole", text: "{{" });
    const end = close < 0 ? text.length : close;
    celTokens(text.slice(open + 2, end), out);
    if (close < 0) break;
    out.push({ kind: "hole", text: "}}" });
    at = close + 2;
  }
  return out;
}

// ---- completion ---------------------------------------------------------------------------------

export interface Completion {
  /** Where the replaced partial name starts (the caret is where it ends). */
  from: number;
  /** The partial name typed so far. */
  prefix: string;
  /** Field names that can follow the path before the caret, filtered by `prefix`. */
  options: string[];
}

/**
 * The field names that can be typed at `caret`: after `item.` (or `item.a.`, `item.?a.`) inside a
 * hole or a whole expression. `null` when the caret is not after such a path.
 */
export function completionAt(text: string, caret: number, fields: readonly FieldInfo[]): Completion | null {
  const before = text.slice(0, caret);
  if (before.includes("{{") && before.lastIndexOf("{{") < before.lastIndexOf("}}")) return null;
  const m = /\bitem((?:\.\??[A-Za-z_][A-Za-z0-9_]*)*)\.\??([A-Za-z_][A-Za-z0-9_]*)?$/.exec(before);
  if (!m) return null;
  const parent = m[1] ? m[1].split(".").filter(Boolean).map((s) => s.replace(/^\?/, "")) : [];
  const prefix = m[2] ?? "";
  const names = new Set<string>();
  for (const f of fields) {
    if (f.path.length !== parent.length + 1) continue;
    if (!parent.every((p, i) => f.path[i] === p)) continue;
    const name = f.path[parent.length];
    if (IDENT.test(name) && name.startsWith(prefix)) names.add(name);
  }
  if (names.size === 0) return null;
  return { from: caret - prefix.length, prefix, options: [...names] };
}

/** The text with completion `option` accepted, and the caret after it. */
export function acceptCompletion(text: string, caret: number, c: Completion, option: string): { text: string; caret: number } {
  return { text: text.slice(0, c.from) + option + text.slice(caret), caret: c.from + option.length };
}
