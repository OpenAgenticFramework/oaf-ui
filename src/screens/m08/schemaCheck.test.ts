// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The client-side settings check, against oaf-kernel's real node-kind schemas (`fake.nodeKinds.json`). */
import { afterEach, expect, test, vi } from "vitest";
import { FAKE_NODE_KINDS } from "../../api/fake.workflows";
import { checkSetting, checkSettings, checkValue } from "./schemaCheck";

const schemaOf = (slug: string) => FAKE_NODE_KINDS.find((k) => k.slug === slug)!.settings_schema;
const kinds = (problems: { keyword: string; path: string }[]) => problems.map((p) => `${p.keyword}@${p.path}`);

afterEach(() => vi.restoreAllMocks());

test("a value is checked against its property's schema, all the way down", () => {
  const tool = schemaOf("tool.call");
  expect(checkSetting(tool, "tool", { tool_id: "web.fetch", schema_version: 1 })).toEqual([]);
  expect(kinds(checkSetting(tool, "tool", { tool_id: 7, schema_version: 1 }))).toEqual(["type@/tool_id"]);
  // Inside a value every rule applies, presence included.
  expect(kinds(checkSetting(tool, "tool", { tool_id: "web.fetch" }))).toEqual(["required@"]);
  expect(kinds(checkSetting(tool, "tool", { tool_id: "x", schema_version: 1, extra: true }))).toEqual(["additionalProperties@/extra"]);
  expect(kinds(checkSetting(tool, "args", { fields: { "1bad": "x" } }))).toEqual(["propertyNames@/fields/1bad"]);
  const approval = schemaOf("human.approval");
  expect(kinds(checkSetting(approval, "recipients", ["ana", "ana"]))).toEqual(["uniqueItems@"]);
  expect(kinds(checkSetting(approval, "recipients", ["ana", ""]))).toEqual(["minLength@/1"]);
});

test("a local $ref resolves inside the schema", () => {
  const watcher = schemaOf("trigger.watcher");
  expect(checkSetting(watcher, "source", "rss")).toEqual([]);
  expect(checkSetting(watcher, "source", { kind: "gmail.new_message", params: {} })).toEqual([]);
  // Neither "rss"/"http_poll" nor a ConnectorWatcher (its kind is not one of the three).
  expect(kinds(checkSetting(watcher, "source", { kind: "slack.new_message" }))).toEqual(["anyOf@"]);
});

test("a $ref outside the schema is a problem, never a fetch", () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  expect(kinds(checkValue({ $ref: "https://example.test/schema.json" }, "x"))).toEqual(["ref@"]);
  expect(kinds(checkValue({ $ref: "#/$defs/missing" }, "x"))).toEqual(["ref@"]);
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("a whole settings object: present values and unknown keys are checked, root presence is the save's", () => {
  const approval = schemaOf("human.approval");
  // No subject (required) and deadline_s without deadline_outcome (dependentRequired): a draft keeps it.
  expect(checkSettings(approval, { deadline_s: 60 })).toEqual([]);
  expect(kinds(checkSettings(approval, { subject: 5 }))).toEqual(["type@/subject"]);
  expect(kinds(checkSettings(approval, { subject: "x", colour: "red" }))).toEqual(["additionalProperties@/colour"]);
  expect(kinds(checkSettings(approval, { deadline_outcome: "maybe" }))).toEqual(["enum@/deadline_outcome"]);
  const respond = schemaOf("output.respond_webhook");
  expect(kinds(checkSettings(respond, { headers: { "X-Secret": "1" } }))).toEqual(["propertyNames@/headers/X-Secret"]);
  expect(kinds(checkSettings(respond, { status: 99 }))).toEqual(["minimum@/status"]);
  expect(kinds(checkSettings(respond, []))).toEqual(["type@"]);
});

test("not and oneOf hold inside a value", () => {
  expect(kinds(checkValue({ not: { required: ["a", "b"] } }, { a: 1, b: 2 }))).toEqual(["not@"]);
  expect(checkValue({ not: { required: ["a", "b"] } }, { a: 1 })).toEqual([]);
  const either = { oneOf: [{ required: ["until"] }, { required: ["for_s"] }] };
  expect(checkValue(either, { until: "x" })).toEqual([]);
  expect(kinds(checkValue(either, { until: "x", for_s: 1 }))).toEqual(["oneOf@"]);
});
