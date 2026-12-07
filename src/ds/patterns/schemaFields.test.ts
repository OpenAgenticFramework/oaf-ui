// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { fieldProblems, fromSchema, newField, objectExtras, parseSchemaText, sameSchema, toSchema } from "./schemaFields";

/** The shape the issue names: `{repos: [{name, stars}], total}`. */
const REPOS = {
  type: "object",
  properties: {
    repos: {
      type: "array",
      description: "Each repository",
      items: { type: "object", properties: { name: { type: "string" }, stars: { type: "integer" } }, required: ["name", "stars"], additionalProperties: false },
    },
    total: { type: "integer" },
  },
  required: ["repos"],
  additionalProperties: false,
};

test("a list of items reads into fields and writes back as the same schema", () => {
  const rows = fromSchema(REPOS)!;
  expect(rows.map((r) => [r.name, r.type, r.required])).toEqual([
    ["repos", "list", true],
    ["total", "integer", false],
  ]);
  expect(rows[0].description).toBe("Each repository");
  expect(rows[0].fields.map((r) => [r.name, r.type])).toEqual([
    ["name", "text"],
    ["stars", "integer"],
  ]);
  expect(toSchema(rows)).toEqual(REPOS);
});

test("every type writes the schema a person would expect", () => {
  const schema = toSchema([
    newField({ name: "title", type: "text", description: "  The title  " }),
    newField({ name: "score", type: "number", required: false }),
    newField({ name: "done", type: "boolean" }),
    newField({ name: "tags", type: "text_list" }),
    newField({ name: "owner", type: "group", fields: [newField({ name: "login" })] }),
  ]);
  expect(schema).toEqual({
    type: "object",
    properties: {
      title: { type: "string", description: "The title" },
      score: { type: "number" },
      done: { type: "boolean" },
      tags: { type: "array", items: { type: "string" } },
      owner: { type: "object", properties: { login: { type: "string" } }, required: ["login"], additionalProperties: false },
    },
    required: ["title", "done", "tags", "owner"],
    additionalProperties: false,
  });
  expect(fromSchema(schema)).not.toBeNull();
});

test("a schema that says more than fields can is not read as fields, so nothing is dropped", () => {
  for (const extra of [
    { properties: { level: { type: "string", enum: ["low", "high"] } } },
    { properties: { n: { type: "integer", minimum: 0 } } },
    { properties: { either: { anyOf: [{ type: "string" }, { type: "integer" }] } } },
    { properties: { ref: { $ref: "#/defs/x" } } },
    { properties: { list: { type: "array", items: { type: "integer" } } } },
  ]) {
    expect(fromSchema({ type: "object", ...extra }), JSON.stringify(extra)).toBeNull();
  }
  expect(fromSchema({ type: "array" })).toBeNull();
  expect(fromSchema(null)).toBeNull();
});

test("what an object says besides its fields is kept through an edit, at every level", () => {
  const open = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Out",
    type: "object",
    properties: {
      a: { type: "string" },
      rows: { type: "array", items: { type: "object", properties: { x: { type: "string" } }, additionalProperties: true } },
    },
    required: ["a"],
  };
  const rows = fromSchema(open)!;
  expect(rows).not.toBeNull();
  // An edit: one more field. Nothing about what the objects admit changes.
  const edited = toSchema([...rows, newField({ name: "b" })], objectExtras(open));
  expect(edited.$schema).toBe(open.$schema);
  expect(edited.title).toBe("Out");
  expect("additionalProperties" in edited).toBe(false);
  expect((edited.properties as Record<string, { items?: { additionalProperties?: unknown } }>).rows.items!.additionalProperties).toBe(true);
  // The order of `required` says nothing, and its absence is an empty one.
  expect(sameSchema({ ...open, required: ["a"] }, { ...open, required: ["a"] })).toBe(true);
  expect(sameSchema(open, { ...open, required: [] })).toBe(false);
  expect(sameSchema({ type: "object", properties: {} }, { type: "object", properties: {}, required: [] })).toBe(true);
});

test("a __proto__ field with a constraint the fields cannot carry is still edited as JSON", () => {
  expect(fromSchema(JSON.parse('{"type":"object","properties":{"__proto__":{"type":"string","enum":["a"]}}}'))).toBeNull();
});

test("a field named __proto__ is a property, not the prototype", () => {
  const schema = toSchema([newField({ name: "__proto__" })]);
  expect(Object.keys(schema.properties as object)).toEqual(["__proto__"]);
  expect(JSON.parse(JSON.stringify(schema)).properties.__proto__).toEqual({ type: "string" });
});

test("problems: an empty list, a field with no name, two with one name, and a list with no fields", () => {
  expect(fieldProblems([])).toEqual({ "": "needs_fields" });
  const unnamed = newField({ name: " " });
  const a = newField({ name: "a" });
  const twin = newField({ name: "a " });
  const empty = newField({ name: "items", type: "list" });
  const child = newField({ name: "" });
  const nested = newField({ name: "rows", type: "list", fields: [child] });
  expect(fieldProblems([unnamed, a, twin, empty, nested])).toEqual({
    [unnamed.key]: "name_required",
    [a.key]: "name_duplicate",
    [twin.key]: "name_duplicate",
    [empty.key]: "needs_fields",
    [child.key]: "name_required",
  });
  expect(fieldProblems([newField({ name: "ok" })])).toEqual({});
});

test("JSON text is a schema only when it parses to an object schema", () => {
  expect(parseSchemaText("{")).toEqual({ problem: "not_json" });
  expect(parseSchemaText('{"type":"array"}')).toEqual({ problem: "not_an_object_schema" });
  expect(parseSchemaText('{"type":"object","properties":{}}')).toEqual({ schema: { type: "object", properties: {} } });
  expect(parseSchemaText('{"type":"object","properties":42}')).toEqual({ problem: "not_an_object_schema" });
  expect(parseSchemaText('{"type":"object","required":"a"}')).toEqual({ problem: "not_an_object_schema" });
});

test("a field whose property carries a title or examples is still a field, and keeps them (OpenAgenticFramework#643)", () => {
  const schema = { type: "object", properties: { org: { type: "string", title: "Organisation", examples: ["SemClone"], default: "SemClone" } }, required: [] };
  const rows = fromSchema(schema)!;
  expect(rows).not.toBeNull();
  expect(rows[0]).toMatchObject({ name: "org", type: "text", defaultValue: "SemClone" });
  expect(sameSchema(toSchema(rows, objectExtras(schema)), schema)).toBe(true);
  // A constraint is not an annotation: still JSON only, so it is never hidden behind a field.
  expect(fromSchema({ type: "object", properties: { org: { type: "string", title: "Org", enum: ["a"] } } })).toBeNull();
});
