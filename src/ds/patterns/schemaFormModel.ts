// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A form built from a JSON Schema object** (OpenAgenticFramework#593): what fields an object schema
 * asks for, and whether what a person typed fills them.
 *
 * Shared on purpose: an agent's declared input (the Run dialog, #593) is the first user, and the
 * agent's output format editor (#601) is the next. It is a *form*, not a validator: the service checks
 * the input against the schema again at every start and its refusal is shown as it is, so this only
 * has to stop the obvious misses (a required field left empty, a number that is not one, JSON that does
 * not parse) before a request is sent.
 *
 * What it renders, per top-level property:
 * - `string` → a text box (a `textarea` when `format` is `textarea` or `maxLength` is over 200);
 * - `string` with `enum` → a choice from the listed values;
 * - `number` / `integer` → a number box;
 * - `boolean` → a checkbox;
 * - anything else (an object, an array, no type) → a JSON text box, parsed on submit.
 *
 * A property's `title` is its label (its name otherwise) and its `description` the hint under it.
 *
 * A schema that asks for input without listing `properties` (only `required`, `additionalProperties`
 * or `patternProperties`) gets one JSON box for the whole input (`WHOLE_INPUT`), so such an agent is
 * never run with nothing. An optional checkbox nobody touched is left out, not sent as `false`, so the
 * agent can tell "not given" from "no".
 */

export type JsonSchema = { [key: string]: unknown };

export type FieldKind = "text" | "long_text" | "choice" | "number" | "integer" | "boolean" | "json";

export interface SchemaField {
  name: string;
  label: string;
  description?: string;
  kind: FieldKind;
  required: boolean;
  /** For `choice`: the values to choose from, as the schema lists them. */
  options?: readonly string[];
}

/**
 * The names of the two fields that are not properties (see the module comment): the whole input,
 * and the rest of it beside the listed properties. A NUL character is in no real property name, so
 * neither can collide with one (an empty string is a valid property name).
 */
export const WHOLE_INPUT = "\u0000whole";
export const OTHER_INPUT = "\u0000other";

/** What a field holds while it is being typed: text for every box, a boolean for a checkbox once
 * it has been touched (`""` until then). */
export type FieldValues = Record<string, string | boolean>;

/** Why one field cannot be sent yet. Each maps to a `ds.schema_form.*` string. */
export type FieldProblem = "required" | "not_a_number" | "not_an_integer" | "not_json" | "not_an_object";

const LONG_TEXT = 200;

function isObject(value: unknown): value is JsonSchema {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function kindOf(property: JsonSchema): Pick<SchemaField, "kind" | "options"> {
  const type = property.type;
  if (Array.isArray(property.enum) && property.enum.length > 0 && property.enum.every((v) => typeof v === "string")) {
    return { kind: "choice", options: property.enum as string[] };
  }
  if (type === "string") {
    const long = property.format === "textarea" || (typeof property.maxLength === "number" && property.maxLength > LONG_TEXT);
    return { kind: long ? "long_text" : "text" };
  }
  if (type === "number") return { kind: "number" };
  if (type === "integer") return { kind: "integer" };
  if (type === "boolean") return { kind: "boolean" };
  return { kind: "json" };
}

/** The fields an object schema asks for, in the order its `properties` lists them. */
export function fieldsOf(schema: JsonSchema | null | undefined): SchemaField[] {
  if (!isObject(schema)) return [];
  if (!isObject(schema.properties) || Object.keys(schema.properties).length === 0) {
    const asks =
      (Array.isArray(schema.required) && schema.required.length > 0) ||
      isObject(schema.patternProperties) ||
      (schema.additionalProperties !== undefined && schema.additionalProperties !== false);
    return asks ? [{ name: WHOLE_INPUT, label: "", kind: "json", required: true }] : [];
  }
  const required = new Set(Array.isArray(schema.required) ? schema.required.filter((r): r is string => typeof r === "string") : []);
  const listed = schema.properties;
  // Input the listed properties cannot carry: a required name with no property, or keys the schema
  // admits beyond them. One more JSON box takes it, required when a required name is unlisted.
  const unlisted = [...required].some((name) => !(name in listed));
  const more = isObject(schema.patternProperties) || isObject(schema.additionalProperties) || schema.additionalProperties === true;
  const other: SchemaField[] =
    unlisted || more ? [{ name: OTHER_INPUT, label: "", kind: "json", required: unlisted }] : [];
  const fields = Object.entries(listed).map(([name, raw]): SchemaField => {
    const property = isObject(raw) ? raw : {};
    return {
      name,
      label: typeof property.title === "string" && property.title.trim() !== "" ? property.title : name,
      description: typeof property.description === "string" ? property.description : undefined,
      required: required.has(name),
      ...kindOf(property),
    };
  });
  return [...fields, ...other];
}

/** Whether a schema asks for anything at all: no schema, or one with no properties, asks for nothing. */
export function asksForInput(schema: JsonSchema | null | undefined): boolean {
  return fieldsOf(schema).length > 0;
}

/** The starting values: a checkbox is unticked (or its schema `default`), every box empty. */
export function initialValues(fields: readonly SchemaField[], schema?: JsonSchema | null): FieldValues {
  const properties = isObject(schema) && isObject(schema.properties) ? schema.properties : {};
  const values: FieldValues = {};
  for (const field of fields) {
    const fallback = isObject(properties[field.name]) ? (properties[field.name] as JsonSchema).default : undefined;
    if (field.kind === "boolean") values[field.name] = typeof fallback === "boolean" ? fallback : "";
    else if (fallback === undefined) values[field.name] = "";
    else values[field.name] = field.kind === "json" ? JSON.stringify(fallback) : String(fallback);
  }
  return values;
}

/**
 * The object to send, or the problem with each field that stops it. An empty optional field is left
 * out rather than sent empty, so "not given" stays distinguishable from "given as nothing".
 */
export function readValues(
  fields: readonly SchemaField[],
  values: FieldValues,
): { value: Record<string, unknown>; problems: Record<string, FieldProblem> } {
  const value: Record<string, unknown> = {};
  const problems: Record<string, FieldProblem> = {};
  for (const field of fields) {
    const typed = values[field.name];
    if (field.kind === "boolean") {
      // Untouched and optional: left out. Untouched and required: the box shows "no", so "no" it is.
      if (typeof typed === "boolean") value[field.name] = typed;
      else if (field.required) value[field.name] = false;
      continue;
    }
    const text = typeof typed === "string" ? typed : "";
    if (text.trim() === "") {
      if (field.required) problems[field.name] = "required";
      continue;
    }
    if (field.kind === "number" || field.kind === "integer") {
      const n = Number(text);
      if (!Number.isFinite(n)) problems[field.name] = "not_a_number";
      else if (field.kind === "integer" && !Number.isInteger(n)) problems[field.name] = "not_an_integer";
      else value[field.name] = n;
    } else if (field.kind === "json") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        problems[field.name] = "not_json";
        continue;
      }
      if (field.name !== WHOLE_INPUT && field.name !== OTHER_INPUT) value[field.name] = parsed;
      else if (isObject(parsed)) Object.assign(value, { ...parsed, ...value });
      else problems[field.name] = "not_an_object";
    } else {
      value[field.name] = text;
    }
  }
  return { value, problems };
}
