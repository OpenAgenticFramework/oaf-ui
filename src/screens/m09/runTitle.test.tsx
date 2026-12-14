// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A run's title in the runs lists (oaf-ui#108): how it started, how long ago, and a workflow's cached name. */
import { QueryClient } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { cachedWorkflowName, relativeTime, runSourceOf } from "./runTitle";

const agentRun = { test: false, parent_run_id: null, trigger_id: null, definition: { kind: "agent" as const, id: "agt_1" } };

test("a_run_says_how_it_started_from_its_own_fields", () => {
  expect(runSourceOf(agentRun)).toBe("person");
  expect(runSourceOf({ ...agentRun, test: true, trigger_id: "trg_1" })).toBe("test");
  expect(runSourceOf({ ...agentRun, parent_run_id: "run_parent" })).toBe("workflow");
  expect(runSourceOf({ ...agentRun, trigger_id: "trg_1" })).toBe("trigger");
  expect(runSourceOf({ ...agentRun, definition: { kind: "assistant", id: "assistant" } })).toBe("chat");
});

test("a_start_reads_as_how_long_ago_in_the_readers_language", () => {
  const now = Date.parse("2026-12-14T12:00:00Z");
  expect(relativeTime("2026-12-14T11:59:40Z", "en", now)).toBe("now");
  expect(relativeTime("2026-12-14T11:55:00Z", "en", now)).toBe("5 min. ago");
  expect(relativeTime("2026-12-14T09:00:00Z", "en", now)).toBe("3 hr. ago");
  expect(relativeTime("2026-12-13T12:00:00Z", "en", now)).toBe("yesterday");
  expect(relativeTime("2026-12-14T11:55:00Z", "es", now)).toBe("hace 5 min");
});

test("a_workflow_is_named_only_from_reads_already_cached", () => {
  const client = new QueryClient();
  expect(cachedWorkflowName(client, "wf_1")).toBeUndefined();
  // The workflow filter's pages.
  client.setQueryData(["workflows", { picker: true, q: "" }], { pages: [{ items: [{ id: "wf_1", name: "Support intake" }] }], pageParams: [undefined] });
  expect(cachedWorkflowName(client, "wf_1")).toBe("Support intake");
  // A run page's own read wins.
  client.setQueryData(["workflow-name", "wf_2"], "Billing follow-up");
  expect(cachedWorkflowName(client, "wf_2")).toBe("Billing follow-up");
  expect(cachedWorkflowName(client, "wf_3")).toBeUndefined();
});
