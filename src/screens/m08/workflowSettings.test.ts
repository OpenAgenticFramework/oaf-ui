// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A workflow's own settings as the panel edits them (oaf-ui#59): read, checked, and written back. */
import { expect, test } from "vitest";
import { MAX_RUN_TIME, changedSettings, checkSettingsDraft, draftOf, hostLines, settingsFrom, settingsKey, type WorkflowSettings } from "./workflowSettings";

const EMPTY: WorkflowSettings = { allowed_hosts: [], runner_labels: [], summary_only: false, vars: {} };
const FULL: WorkflowSettings = {
  allowed_hosts: ["api.example.test", "news.feeds.test"],
  runner_labels: ["eu-west"],
  summary_only: true,
  vars: { region: "eu" },
  error_workflow_id: "wf_oops",
  max_run_time_s: 900,
};

test("a workflow's settings read as the panel's fields, and an unset one is empty", () => {
  expect(draftOf(EMPTY)).toEqual({ allowed_hosts: "", error_workflow_id: "", max_run_time_s: "", summary_only: false, vars: "" });
  expect(draftOf(FULL)).toEqual({
    allowed_hosts: "api.example.test\nnews.feeds.test",
    error_workflow_id: "wf_oops",
    max_run_time_s: "900",
    summary_only: true,
    vars: '{\n  "region": "eu"\n}',
  });
});

test("hosts are one per line, trimmed, and blank lines are not hosts", () => {
  expect(hostLines("  api.example.test \n\n news.feeds.test\n")).toEqual(["api.example.test", "news.feeds.test"]);
  expect(hostLines("   \n \n")).toEqual([]);
});

test("a line that is an address rather than a host name is refused, and names itself", () => {
  expect(checkSettingsDraft({ ...draftOf(EMPTY), allowed_hosts: "https://api.example.test/v1" })).toEqual([
    { field: "allowed_hosts", reason: "host_invalid", host: "https://api.example.test/v1" },
  ]);
  expect(checkSettingsDraft({ ...draftOf(EMPTY), allowed_hosts: "two hosts.test" })).toEqual([
    { field: "allowed_hosts", reason: "host_invalid", host: "two hosts.test" },
  ]);
  // A port and a wildcard are refused by the service, so they are refused here too.
  for (const host of ["api.example.test:8443", "*.feeds.test"]) {
    expect(checkSettingsDraft({ ...draftOf(EMPTY), allowed_hosts: host }), host).toEqual([{ field: "allowed_hosts", reason: "host_invalid", host }]);
  }
  expect(checkSettingsDraft({ ...draftOf(EMPTY), allowed_hosts: "api.example.test\nnews.feeds.test" })).toEqual([]);
});

test("the time limit is a whole number of seconds inside the contract's bounds", () => {
  const at = (text: string) => checkSettingsDraft({ ...draftOf(EMPTY), max_run_time_s: text });
  expect(at("")).toEqual([]);
  expect(at("900")).toEqual([]);
  expect(at(String(MAX_RUN_TIME.maximum))).toEqual([]);
  for (const bad of ["0", "-1", "1.5", "nine", String(MAX_RUN_TIME.maximum + 1)]) {
    expect(at(bad), bad).toEqual([{ field: "max_run_time_s", reason: "max_invalid" }]);
  }
});

test("variables are one JSON object; a list, a number or broken JSON is not", () => {
  const at = (text: string) => checkSettingsDraft({ ...draftOf(EMPTY), vars: text });
  expect(at("")).toEqual([]);
  expect(at('{"a": 1}')).toEqual([]);
  for (const bad of ["[1, 2]", "7", "null", "{a: 1}"]) expect(at(bad), bad).toEqual([{ field: "vars", reason: "vars_invalid" }]);
});

test("the settings written back carry every field, and keep the ones this panel does not edit", () => {
  const draft = { allowed_hosts: "api.example.test\n", error_workflow_id: "wf_oops", max_run_time_s: "900", summary_only: true, vars: '{"region": "eu"}' };
  expect(settingsFrom(EMPTY, draft)).toEqual({
    allowed_hosts: ["api.example.test"],
    error_workflow_id: "wf_oops",
    max_run_time_s: 900,
    runner_labels: [],
    summary_only: true,
    vars: { region: "eu" },
  });
  // Runner labels belong to another ticket (#25): what is there is sent back untouched.
  expect(settingsFrom(FULL, draft).runner_labels).toEqual(["eu-west"]);
});

test("an emptied field clears that setting rather than saving it empty", () => {
  const cleared = settingsFrom(FULL, { allowed_hosts: "", error_workflow_id: "", max_run_time_s: "  ", summary_only: false, vars: "" });
  expect(cleared).toMatchObject({ allowed_hosts: [], error_workflow_id: null, max_run_time_s: null, summary_only: false, vars: {} });
});

test("nothing typed is nothing to save", () => {
  expect(changedSettings(FULL, draftOf(FULL))).toBe(false);
  expect(changedSettings(FULL, { ...draftOf(FULL), max_run_time_s: "901" })).toBe(true);
  expect(changedSettings(EMPTY, draftOf(EMPTY))).toBe(false);
  expect(changedSettings(EMPTY, { ...draftOf(EMPTY), summary_only: true })).toBe(true);
});

test("two answers with the same settings compare equal whatever order they name the fields in", () => {
  const reordered = { vars: {}, summary_only: false, runner_labels: [], allowed_hosts: [] } as WorkflowSettings;
  expect(settingsKey(reordered)).toBe(settingsKey(EMPTY));
  expect(settingsKey({ ...EMPTY, max_run_time_s: 900 })).not.toBe(settingsKey(EMPTY));
});
