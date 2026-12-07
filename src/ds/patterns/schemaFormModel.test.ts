// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { OTHER_INPUT, asksForInput, fieldsOf, initialValues, readValues } from "./schemaFormModel";

const FEED = {
  type: "object",
  properties: {
    topic: { type: "string", title: "Topic", description: "What it is about." },
    notes: { type: "string", maxLength: 2000 },
    count: { type: "integer" },
    ratio: { type: "number" },
    tone: { type: "string", enum: ["formal", "casual"] },
    include: { type: "boolean", default: true },
    filters: { type: "object" },
  },
  required: ["topic", "count"],
};

test("each property becomes the field its type asks for, in order, with its title and requiredness", () => {
  const fields = fieldsOf(FEED);
  expect(fields.map((f) => [f.name, f.kind, f.required])).toEqual([
    ["topic", "text", true],
    ["notes", "long_text", false],
    ["count", "integer", true],
    ["ratio", "number", false],
    ["tone", "choice", false],
    ["include", "boolean", false],
    ["filters", "json", false],
  ]);
  expect(fields[0]).toMatchObject({ label: "Topic", description: "What it is about." });
  expect(fields[1].label).toBe("notes");
  expect(fields[4].options).toEqual(["formal", "casual"]);
});

test("no schema, or one with no properties, asks for nothing", () => {
  for (const schema of [null, undefined, {}, { type: "object" }, { type: "object", properties: {} }]) {
    expect(asksForInput(schema)).toBe(false);
  }
  expect(asksForInput(FEED)).toBe(true);
});

test("a required field left empty, a bad number and bad JSON stop the submit, each by its own problem", () => {
  const fields = fieldsOf(FEED);
  const values = { ...initialValues(fields, FEED), count: "2.5", ratio: "abc", filters: "{nope" };
  const { problems } = readValues(fields, values);
  expect(problems).toEqual({ topic: "required", count: "not_an_integer", ratio: "not_a_number", filters: "not_json" });
});

test("a filled form is the object to send: typed values, empty optional fields left out", () => {
  const fields = fieldsOf(FEED);
  const values = { ...initialValues(fields, FEED), topic: "News", count: "3", filters: '{"lang":"es"}' };
  expect(initialValues(fields, FEED).include).toBe(true);
  expect(initialValues(fieldsOf({ type: "object", properties: { b: { type: "boolean" } } })).b).toBe("");
  const { value, problems } = readValues(fields, values);
  expect(problems).toEqual({});
  expect(value).toEqual({ topic: "News", count: 3, include: true, filters: { lang: "es" } });
  expect(value).not.toHaveProperty("notes");
  expect(value).not.toHaveProperty("ratio");
});

test("an optional checkbox nobody touched is left out; a required one is sent as shown", () => {
  const schema = { type: "object", properties: { opt: { type: "boolean" }, req: { type: "boolean" } }, required: ["req"] };
  const fields = fieldsOf(schema);
  expect(readValues(fields, initialValues(fields, schema)).value).toEqual({ req: false });
  expect(readValues(fields, { opt: false, req: true }).value).toEqual({ opt: false, req: true });
});

test("a schema that asks for input without listing properties gets one box for the whole input", () => {
  for (const schema of [
    { type: "object", required: ["q"] },
    { type: "object", additionalProperties: { type: "string" } },
    { type: "object", patternProperties: { "^x": {} } },
  ]) {
    const fields = fieldsOf(schema);
    expect(fields).toHaveLength(1);
    expect(asksForInput(schema)).toBe(true);
    expect(readValues(fields, { [fields[0].name]: "" }).problems).toEqual({ [fields[0].name]: "required" });
    expect(readValues(fields, { [fields[0].name]: "[1]" }).problems).toEqual({ [fields[0].name]: "not_an_object" });
    expect(readValues(fields, { [fields[0].name]: '{"q":"x"}' }).value).toEqual({ q: "x" });
  }
  expect(asksForInput({ type: "object", additionalProperties: false })).toBe(false);
});

test("input the listed properties cannot carry gets one more box, required when a required name is unlisted", () => {
  const schema = { type: "object", properties: { topic: { type: "string" } }, required: ["topic", "region"] };
  const fields = fieldsOf(schema);
  expect(fields.map((f) => [f.name, f.required])).toEqual([["topic", true], [OTHER_INPUT, true]]);
  expect(readValues(fields, { topic: "t", [OTHER_INPUT]: "" }).problems).toEqual({ [OTHER_INPUT]: "required" });
  // A listed field wins over the same key typed in the extra box.
  expect(readValues(fields, { topic: "t", [OTHER_INPUT]: '{"region":"eu","topic":"x"}' }).value).toEqual({ topic: "t", region: "eu" });
  const open = fieldsOf({ type: "object", properties: { a: { type: "string" } }, additionalProperties: true });
  expect(open.at(-1)).toMatchObject({ name: OTHER_INPUT, required: false });
  expect(fieldsOf({ type: "object", properties: { "": { type: "string" } } }).map((f) => f.name)).toEqual([""]);
});
