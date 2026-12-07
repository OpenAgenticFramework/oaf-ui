// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A JSON Schema object as a list of fields, and back** (OpenAgenticFramework#601): the model behind
 * `SchemaFieldsEditor`.
 *
 * The other half of `schemaForm.ts`. That module reads a schema to build a form someone fills in (an
 * agent's declared input, #593); this one lets someone *write* the schema by naming fields. The
 * agent's output format is its first user and an agent's declared input can be the next, so neither
 * knows which schema it edits.
 *
 * A field is a name, a type, whether it is always there, and a description. The types are the few a
 * person can choose without knowing JSON Schema:
 * - `text`, `number`, `integer`, `boolean`: one value;
 * - `text_list`: a list of texts;
 * - `list`: a list of items that each carry the same fields of their own (`{repos: [{name, stars}]}`);
 * - `group`: one object with fields of its own.
 *
 * **A default** (an input's, OpenAgenticFramework#601) is typed per field and written as JSON Schema
 * `default`: text as text, a number as a number, yes or no as a boolean. Only the one-value types
 * take one; the platform fills a missing top-level input field with it before the input is checked
 * (M06 *Amendments (2026-11-28, OpenAgenticFramework#601)*), and the Run form starts from it.
 *
 * `toSchema` writes `{type: "object", properties, required, additionalProperties: false}` for a new
 * object, at every
 * level: a structured-output provider is strict about the last one, and an answer with fields nobody
 * named is not one a person asked for.
 *
 * `fromSchema` reads a schema back only when the field list can say **everything** it says: it reads,
 * writes again and compares. A schema with anything more (a `minimum`, an `enum`, a `$ref`, a union)
 * is answered with `null`, and the editor offers it as JSON only, rather than showing fields and
 * quietly dropping what they cannot carry on the next save. **Whatever else an object schema says
 * besides its fields** (`additionalProperties`, `title`, `$schema`, …) is kept with it (`extras`)
 * and written back unchanged, so editing a field never changes what the object admits.
 */
import type { JsonSchema } from "./schemaFormModel";

export type SchemaFieldType = "text" | "number" | "integer" | "boolean" | "text_list" | "list" | "group";

export const SCHEMA_FIELD_TYPES: readonly SchemaFieldType[] = ["text", "number", "integer", "boolean", "text_list", "list", "group"];

/** The types whose field carries fields of its own. */
export const NESTED_TYPES: ReadonlySet<SchemaFieldType> = new Set(["list", "group"]);

/** How deep fields may nest: a list of items whose fields are lists of items is as far as it goes. */
export const MAX_DEPTH = 3;

export interface SchemaFieldRow {
  /** A stable key for the row while it is edited; never written to the schema. */
  key: string;
  name: string;
  type: SchemaFieldType;
  required: boolean;
  description: string;
  /** For `list` and `group`: the fields of each item, or of the object. */
  fields: SchemaFieldRow[];
  /** The default as typed: `""` is none; for `boolean`, `"true"` or `"false"`. */
  defaultValue: string;
  /** For `list` and `group`: what the object schema says besides its fields, written back as is. */
  extras: JsonSchema;
  /** For a one-value type: the annotations its property carries (`ANNOTATIONS`), written back as is. */
  keep?: JsonSchema;
}

/** What a new object says besides its fields: it admits no field nobody named. */
export const NEW_OBJECT_EXTRAS: JsonSchema = { additionalProperties: false };

/** The keys of an object schema that are its fields; everything else is its `extras`. */
const FIELD_KEYS = new Set(["type", "properties", "required"]);

/** What an object schema says besides its fields (see `extras`). */
export function objectExtras(schema: JsonSchema): JsonSchema {
  return Object.fromEntries(Object.entries(schema).filter(([key]) => !FIELD_KEYS.has(key)));
}

/**
 * What a one-value property may say besides its type, description and default and still be edited as
 * a field: annotations that constrain nothing (an assistant's schema often names a `title` or
 * `examples`, OpenAgenticFramework#643). They are kept and written back (`keep`). A constraint (an
 * `enum`, a `minimum`, a `format`) still makes the schema JSON only, so nothing it says is hidden.
 */
const ANNOTATIONS = new Set(["title", "examples", "$comment", "deprecated", "readOnly", "writeOnly"]);

/** The types that take a default. */
export const DEFAULT_TYPES: ReadonlySet<SchemaFieldType> = new Set(["text", "number", "integer", "boolean"]);

/** Why a field, or the list, cannot be written yet. Each maps to a `ds.schema_fields.*` string. */
export type SchemaFieldProblem = "name_required" | "name_duplicate" | "needs_fields" | "too_deep" | "default_not_a_number" | "default_not_an_integer";

let seq = 0;
export function newField(partial: Partial<Omit<SchemaFieldRow, "key">> = {}): SchemaFieldRow {
  seq += 1;
  return { key: `f${seq}`, name: "", type: "text", required: true, description: "", fields: [], defaultValue: "", extras: NEW_OBJECT_EXTRAS, ...partial };
}

function isObject(value: unknown): value is JsonSchema {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function propertyOf(field: SchemaFieldRow): JsonSchema {
  const base: JsonSchema = (() => {
    switch (field.type) {
      case "text":
        return { type: "string" };
      case "number":
        return { type: "number" };
      case "integer":
        return { type: "integer" };
      case "boolean":
        return { type: "boolean" };
      case "text_list":
        return { type: "array", items: { type: "string" } };
      case "list":
        return { type: "array", items: toSchema(field.fields, field.extras) };
      case "group":
        return toSchema(field.fields, field.extras);
    }
  })();
  const kept = DEFAULT_TYPES.has(field.type) && field.keep ? { ...field.keep, ...base } : base;
  const description = field.description.trim();
  const described = description === "" ? kept : { ...kept, description };
  const fallback = defaultOf(field);
  return fallback === undefined ? described : { ...described, default: fallback };
}

/** The field's default as a JSON value, or `undefined` for none (or one that is not its type yet). */
export function defaultOf(field: Pick<SchemaFieldRow, "type" | "defaultValue">): string | number | boolean | undefined {
  if (!DEFAULT_TYPES.has(field.type) || field.defaultValue === "") return undefined;
  if (field.type === "text") return field.defaultValue;
  if (field.type === "boolean") return field.defaultValue === "true";
  const n = Number(field.defaultValue.trim());
  if (field.defaultValue.trim() === "" || !Number.isFinite(n) || (field.type === "integer" && !Number.isInteger(n))) return undefined;
  return n;
}

/** The object schema the fields describe, with what else the object says (`extras`). */
export function toSchema(fields: readonly SchemaFieldRow[], extras: JsonSchema = NEW_OBJECT_EXTRAS): JsonSchema {
  // `fromEntries`, not assignment: a field named `__proto__` must be a property, not the prototype.
  const properties = Object.fromEntries(fields.map((field) => [field.name.trim(), propertyOf(field)]));
  const required = fields.filter((f) => f.required).map((f) => f.name.trim());
  return { type: "object", properties, required, ...extras };
}

function rowsOf(schema: JsonSchema, depth: number): SchemaFieldRow[] | null {
  if (schema.type !== "object" || !isObject(schema.properties)) return null;
  const required = new Set(Array.isArray(schema.required) ? schema.required.filter((r): r is string => typeof r === "string") : []);
  const rows: SchemaFieldRow[] = [];
  for (const [name, raw] of Object.entries(schema.properties)) {
    if (!isObject(raw)) return null;
    const row = rowOf(name, raw, required.has(name), depth);
    if (!row) return null;
    rows.push(row);
  }
  return rows;
}

function rowOf(name: string, property: JsonSchema, required: boolean, depth: number): SchemaFieldRow | null {
  const description = typeof property.description === "string" ? property.description : "";
  // A default of a one-value type reads back as typed; any other default makes the comparison in
  // `fromSchema` fail, and the schema is edited as JSON.
  const raw = property.default;
  const defaultValue = typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean" ? String(raw) : "";
  const make = (type: SchemaFieldType, fields: SchemaFieldRow[] = [], extras: JsonSchema = NEW_OBJECT_EXTRAS) =>
    newField({ name, type, required, description, fields, defaultValue, extras });
  // A one-value field keeps the annotations its property carries (`ANNOTATIONS`), so the field list
  // shows it rather than offering the schema as JSON only (#643).
  const scalar = (type: SchemaFieldType) => {
    const keep = Object.fromEntries(Object.entries(property).filter(([key]) => ANNOTATIONS.has(key)));
    return Object.keys(keep).length === 0 ? make(type) : { ...make(type), keep };
  };
  switch (property.type) {
    case "string":
      return scalar("text");
    case "number":
      return scalar("number");
    case "integer":
      return scalar("integer");
    case "boolean":
      return scalar("boolean");
    case "object": {
      if (depth >= MAX_DEPTH) return null;
      const fields = rowsOf(property, depth + 1);
      // The property's own description is the row's; the rest beside the fields is the object's.
      const rest = Object.fromEntries(Object.entries(property).filter(([key]) => key !== "description" && key !== "default"));
      return fields ? make("group", fields, objectExtras(rest)) : null;
    }
    case "array": {
      if (!isObject(property.items)) return null;
      if (property.items.type === "string") return make("text_list");
      if (depth >= MAX_DEPTH) return null;
      const fields = rowsOf(property.items, depth + 1);
      return fields ? make("list", fields, objectExtras(property.items)) : null;
    }
    default:
      return null;
  }
}

/** The schema with the keys the comparison ignores taken out, at every object level. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isObject(value)) return value;
  // `fromEntries`, not assignment: a key named `__proto__` must be compared like any other.
  const entries: [string, unknown][] = [];
  for (const key of Object.keys(value).sort()) {
    if (key === "required" && Array.isArray(value.required)) {
      // `required` is a set: its order says nothing, and an empty one is none at all.
      const names = [...(value.required as unknown[])].map(String).sort();
      if (names.length > 0) entries.push(["required", names]);
      continue;
    }
    entries.push([key, canonical(value[key])]);
  }
  return Object.fromEntries(entries);
}

/** Whether two schemas say the same thing, for this module's purposes (see the module comment). */
export function sameSchema(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

/**
 * The fields a schema describes, or `null` when the field list cannot say all of it (it is then
 * edited as JSON). An object with no properties reads as an empty list. Pass the root's
 * `objectExtras` to `toSchema` to write it back.
 */
export function fromSchema(schema: unknown): SchemaFieldRow[] | null {
  if (!isObject(schema)) return null;
  const rows = rowsOf(schema, 1);
  if (!rows) return null;
  // Read, write again, compare: anything the rows could not carry shows up as a difference.
  return sameSchema(toSchema(rows, objectExtras(schema)), schema) ? rows : null;
}

/** Every problem in the list, by row key; `""` holds a problem with the list itself (it is empty). */
export function fieldProblems(fields: readonly SchemaFieldRow[], depth = 1): Record<string, SchemaFieldProblem> {
  const problems: Record<string, SchemaFieldProblem> = {};
  if (depth === 1 && fields.length === 0) problems[""] = "needs_fields";
  const seen = new Map<string, number>();
  for (const field of fields) seen.set(field.name.trim(), (seen.get(field.name.trim()) ?? 0) + 1);
  for (const field of fields) {
    const name = field.name.trim();
    const typedDefault = DEFAULT_TYPES.has(field.type) && (field.type === "number" || field.type === "integer") && field.defaultValue.trim() !== "";
    if (name === "") problems[field.key] = "name_required";
    else if ((seen.get(name) ?? 0) > 1) problems[field.key] = "name_duplicate";
    else if (NESTED_TYPES.has(field.type) && depth >= MAX_DEPTH) problems[field.key] = "too_deep";
    else if (NESTED_TYPES.has(field.type) && field.fields.length === 0) problems[field.key] = "needs_fields";
    else if (typedDefault && defaultOf(field) === undefined) problems[field.key] = field.type === "integer" && Number.isFinite(Number(field.defaultValue.trim())) ? "default_not_an_integer" : "default_not_a_number";
    if (NESTED_TYPES.has(field.type)) Object.assign(problems, fieldProblems(field.fields, depth + 1));
  }
  return problems;
}

/** A JSON text as a schema, or why it is not one. */
export function parseSchemaText(text: string): { schema: JsonSchema } | { problem: "not_json" | "not_an_object_schema" } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return { problem: "not_json" };
  }
  // The obvious misses only; the service compiles the schema again at every save and its refusal is
  // shown by its key.
  if (!isObject(parsed) || parsed.type !== "object") return { problem: "not_an_object_schema" };
  if ("properties" in parsed && !isObject(parsed.properties)) return { problem: "not_an_object_schema" };
  if ("required" in parsed && !(Array.isArray(parsed.required) && parsed.required.every((r) => typeof r === "string"))) return { problem: "not_an_object_schema" };
  return { schema: parsed };
}
