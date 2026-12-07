// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A client-side check of JSON a person typed against a kind's settings schema**, before it is put in
 * the draft. It is a check of shape, not the rule: the API validates every save with the kernel's
 * full validator and reports what it finds (P4S-22).
 *
 * It implements the JSON Schema 2020-12 keywords oaf-kernel's node-kind schemas use: `type`, `enum`,
 * `properties`, `required`, `additionalProperties`, `propertyNames`, `maxProperties`,
 * `dependentRequired`, `items`, `minItems`, `maxItems`, `uniqueItems`, `minLength`, `maxLength`,
 * `pattern`, `minimum`, `maximum`, `anyOf`, `oneOf`, `not` and `$ref`. **`$ref` resolves only inside
 * the schema** (`#` or `#/...`); anything else is a problem, never a fetch. Annotation keywords
 * (`title`, `description`, `default`, `$defs`) assert nothing. A keyword outside this list is not
 * checked here; the save's check still is.
 *
 * `checkSettings` checks a whole settings object the way a draft holds one: **every value present is
 * checked against its property's schema, and keys the schema does not allow are refused**, but the
 * root's presence rules (`required`, `dependentRequired`, and the root `anyOf` / `oneOf` / `not`,
 * which in these schemas only say which keys must or must not appear together) are left to the save,
 * because a draft keeps a step whose settings are not complete yet. Inside a value every rule applies.
 */

type Schema = Record<string, unknown>;

export interface SchemaProblem {
  /** Where, as a JSON Pointer into the checked value (`""` is the value itself). */
  path: string;
  keyword: string;
  params: Record<string, unknown>;
}

const MAX_DEPTH = 64;

/** The pattern as a `RegExp`, or `null` when this engine cannot read it (the save's check then decides). */
function regExpOf(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, "u");
  } catch {
    return null;
  }
}

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

function hasType(value: unknown, type: string): boolean {
  const actual = typeOf(value);
  return actual === type || (type === "number" && actual === "integer");
}

function resolve(root: Schema, ref: string): Schema | null {
  if (ref === "#") return root;
  if (!ref.startsWith("#/")) return null;
  let at: unknown = root;
  for (const raw of ref.slice(2).split("/")) {
    const part = decodeURIComponent(raw).replace(/~1/g, "/").replace(/~0/g, "~");
    if (at === null || typeof at !== "object" || !(part in (at as Schema))) return null;
    at = (at as Schema)[part];
  }
  return at !== null && typeof at === "object" ? (at as Schema) : null;
}

const pointer = (path: string, key: string | number) => `${path}/${String(key).replace(/~/g, "~0").replace(/\//g, "~1")}`;

/** Every problem `value` has against `schema`; `root` is where `$ref` resolves. */
export function checkValue(schema: Schema, value: unknown, root: Schema = schema, path = "", depth = 0): SchemaProblem[] {
  const out: SchemaProblem[] = [];
  const fail = (keyword: string, params: Record<string, unknown> = {}, at = path) => out.push({ path: at, keyword, params });
  if (depth > MAX_DEPTH) {
    fail("ref", { ref: "depth" });
    return out;
  }

  if (typeof schema.$ref === "string") {
    const target = resolve(root, schema.$ref);
    if (!target) fail("ref", { ref: schema.$ref });
    else out.push(...checkValue(target, value, root, path, depth + 1));
  }

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? (schema.type as string[]) : [schema.type as string];
    if (!types.some((t) => hasType(value, t))) {
      fail("type", { expected: types.join(", ") });
      return out;
    }
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    fail("enum", { allowed: schema.enum.map(String).join(", ") });
  }

  if (typeof value === "string") {
    const length = [...value].length;
    if (typeof schema.minLength === "number" && length < schema.minLength) fail("minLength", { limit: schema.minLength });
    if (typeof schema.maxLength === "number" && length > schema.maxLength) fail("maxLength", { limit: schema.maxLength });
    if (typeof schema.pattern === "string") {
      const re = regExpOf(schema.pattern);
      if (re && !re.test(value)) fail("pattern", {});
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) fail("minimum", { limit: schema.minimum });
    if (typeof schema.maximum === "number" && value > schema.maximum) fail("maximum", { limit: schema.maximum });
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) fail("minItems", { limit: schema.minItems });
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) fail("maxItems", { limit: schema.maxItems });
    if (schema.uniqueItems === true && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) fail("uniqueItems");
    if (schema.items && typeof schema.items === "object") {
      value.forEach((item, i) => out.push(...checkValue(schema.items as Schema, item, root, pointer(path, i), depth + 1)));
    }
  }
  if (typeOf(value) === "object") out.push(...checkObject(schema, value as Record<string, unknown>, root, path, depth, true));

  out.push(...combinators(schema, value, root, path, depth));
  return out;
}

function checkObject(schema: Schema, value: Record<string, unknown>, root: Schema, path: string, depth: number, presence: boolean): SchemaProblem[] {
  const out: SchemaProblem[] = [];
  const properties = (schema.properties ?? {}) as Record<string, Schema>;
  const keys = Object.keys(value);
  if (presence) {
    for (const name of Array.isArray(schema.required) ? (schema.required as string[]) : []) {
      if (!(name in value)) out.push({ path, keyword: "required", params: { name } });
    }
    const dependent = (schema.dependentRequired ?? {}) as Record<string, string[]>;
    for (const [key, needs] of Object.entries(dependent)) {
      if (key in value) for (const name of needs) if (!(name in value)) out.push({ path, keyword: "dependentRequired", params: { name, key } });
    }
  }
  if (typeof schema.maxProperties === "number" && keys.length > schema.maxProperties) out.push({ path, keyword: "maxProperties", params: { limit: schema.maxProperties } });
  for (const key of keys) {
    const at = pointer(path, key);
    if (schema.propertyNames && typeof schema.propertyNames === "object" && checkValue(schema.propertyNames as Schema, key, root, at, depth + 1).length > 0) {
      out.push({ path: at, keyword: "propertyNames", params: { name: key } });
    }
    if (key in properties) out.push(...checkValue(properties[key], value[key], root, at, depth + 1));
    else if (schema.additionalProperties === false) out.push({ path: at, keyword: "additionalProperties", params: { name: key } });
    else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
      out.push(...checkValue(schema.additionalProperties as Schema, value[key], root, at, depth + 1));
    }
  }
  return out;
}

function combinators(schema: Schema, value: unknown, root: Schema, path: string, depth: number): SchemaProblem[] {
  const out: SchemaProblem[] = [];
  const passes = (s: Schema) => checkValue(s, value, root, path, depth + 1).length === 0;
  if (Array.isArray(schema.anyOf) && !(schema.anyOf as Schema[]).some(passes)) out.push({ path, keyword: "anyOf", params: {} });
  if (Array.isArray(schema.oneOf) && (schema.oneOf as Schema[]).filter(passes).length !== 1) out.push({ path, keyword: "oneOf", params: {} });
  if (schema.not && typeof schema.not === "object" && passes(schema.not as Schema)) out.push({ path, keyword: "not", params: {} });
  return out;
}

/** A whole settings object as a draft holds one (see the module comment). */
export function checkSettings(settingsSchema: Schema, settings: unknown): SchemaProblem[] {
  if (typeOf(settings) !== "object") return [{ path: "", keyword: "type", params: { expected: "object" } }];
  return checkObject(settingsSchema, settings as Record<string, unknown>, settingsSchema, "", 0, false);
}

/** One property's value, checked against that property's schema (`$ref` resolving in the whole). */
export function checkSetting(settingsSchema: Schema, name: string, value: unknown): SchemaProblem[] {
  const property = ((settingsSchema.properties ?? {}) as Record<string, Schema>)[name];
  return property ? checkValue(property, value, settingsSchema) : [];
}
