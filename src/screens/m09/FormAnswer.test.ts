// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { translate } from "../../i18n";
import { checkValue } from "../m08/schemaCheck";
import { fieldsOf } from "../m08/settingsForm";
import { problemsByField, valuesOf } from "./FormAnswer";

const schema = {
  type: "object",
  properties: { reason: { type: "string", minLength: 3 }, copies: { type: "integer", maximum: 10 }, extra: { type: "object" }, urgent: { type: "boolean" } },
  required: ["reason", "copies"],
};
const t = (key: string, params?: Record<string, unknown>) => translate("en", key, params as Record<string, string>);

test("a required text keeps an empty value for its schema to judge; only an optional one is left out", () => {
  const withNote = { ...schema, properties: { ...schema.properties, note: { type: "string" } } };
  const fields = fieldsOf(withNote);
  const { values, unreadable } = valuesOf(fields, { reason: "", copies: "", note: "" });
  expect(values).toEqual({ reason: "" });
  expect(unreadable.size).toBe(0);
  const problems = problemsByField(fields, checkValue(withNote, values), t);
  // Present, so not "missing": its own rule (`minLength: 3`) is what fails.
  expect(problems.get("reason")).toBe("This value is shorter than 3 characters.");
  // A number with no text has no value, so a required one is missing.
  expect(problems.get("copies")).toBe("Fill this in.");
  expect(problems.has("note")).toBe(false);
});

test("text that cannot be read as its kind is caught before the schema check", () => {
  const fields = fieldsOf(schema);
  const { values, unreadable } = valuesOf(fields, { reason: "Fine", copies: "2.5", extra: "{nope", urgent: true });
  expect(values).toEqual({ reason: "Fine", urgent: true });
  expect([...unreadable.keys()].sort()).toEqual(["copies", "extra"]);
});

test("each schema problem lands under its own field", () => {
  const fields = fieldsOf(schema);
  const { values } = valuesOf(fields, { reason: "ok", copies: "20" });
  const problems = problemsByField(fields, checkValue(schema, values), t);
  expect(problems.get("reason")).toBe("This value is shorter than 3 characters.");
  expect(problems.get("copies")).toBe("This value is more than 10.");
});
