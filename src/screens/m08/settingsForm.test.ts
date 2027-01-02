// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A node panel's fields, read from oaf-kernel's real settings schemas (`fake.nodeKinds.json`). */
import { expect, test } from "vitest";
import { FAKE_NODE_KINDS } from "../../api/fake.workflows";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { fieldsOf, parseInteger, parseJson, withSetting } from "./settingsForm";

const schemaOf = (slug: string) => FAKE_NODE_KINDS.find((k) => k.slug === slug)!.settings_schema;
const byName = (slug: string) => new Map(fieldsOf(schemaOf(slug)).map((f) => [f.name, f]));

test("each property becomes the field its schema type calls for", () => {
  const webhook = byName("trigger.webhook");
  expect(webhook.get("auth_mode")).toMatchObject({ kind: "enum", options: ["signature", "header_key"], required: false });
  expect(webhook.get("timeout_s")).toMatchObject({ kind: "integer", minimum: 1, maximum: 120 });

  const iff = byName("logic.if");
  expect(iff.get("condition")).toMatchObject({ kind: "textarea", required: true });

  const tool = byName("tool.call");
  expect(tool.get("tool")?.kind).toBe("json");
  expect(tool.get("args")?.kind).toBe("json");
  expect(tool.get("approval_off")?.kind).toBe("boolean");
  expect(tool.get("safe_after_untrusted")?.kind).toBe("boolean");

  expect(byName("human.approval").get("subject")).toMatchObject({ kind: "text", maxLength: 200, required: true });
});

test("a pydantic optional (anyOf with null) is read as its type", () => {
  const schedule = byName("trigger.schedule");
  expect(schedule.get("every_minutes")).toMatchObject({ kind: "integer", minimum: 1, maximum: 10080 });
  expect(schedule.get("cron")?.kind).toBe("text");
  expect(schedule.get("time_zone")).toMatchObject({ kind: "text", required: true });
});

test("the deadline outcome offers reject and fail the run, never approve", () => {
  for (const slug of ["human.approval", "human.form"]) {
    expect(byName(slug).get("deadline_outcome")?.options).toEqual(["reject", "fail_run"]);
  }
});

test("every setting of every installed kind has a plain label in the catalogue", () => {
  const labels = (workflowsScreenWords.en as { workflows: { setting: Record<string, string> } }).workflows.setting;
  const missing = FAKE_NODE_KINDS.flatMap((k) => fieldsOf(k.settings_schema).map((f) => f.name)).filter((name) => !(name in labels));
  expect(missing).toEqual([]);
  const options = (workflowsScreenWords.en as { workflows: { option: Record<string, Record<string, string>> } }).workflows.option;
  const unlabelled = FAKE_NODE_KINDS.flatMap((k) => fieldsOf(k.settings_schema))
    .filter((f) => f.kind === "enum")
    .flatMap((f) => f.options!.filter((o) => !(options[f.name] && o in options[f.name])).map((o) => `${f.name}.${o}`));
  expect(unlabelled).toEqual([]);
});

test("an emptied setting is removed, not saved empty", () => {
  expect(withSetting({ subject: "Hi", url: "x" }, "url", undefined)).toEqual({ subject: "Hi" });
  expect(withSetting({}, "subject", "Hi")).toEqual({ subject: "Hi" });
});

test("integers and JSON commit only when they parse", () => {
  const bounds = { minimum: 1, maximum: 120 };
  expect(parseInteger("30", bounds)).toBe(30);
  expect(parseInteger("", bounds)).toBeUndefined();
  expect(parseInteger("0", bounds)).toBeNull();
  expect(parseInteger("121", bounds)).toBeNull();
  expect(parseInteger("3.5", bounds)).toBeNull();
  expect(parseJson('{"a": 1}')).toEqual({ value: { a: 1 } });
  expect(parseJson("")).toBeUndefined();
  expect(parseJson("{a: 1}")).toBeNull();
});
