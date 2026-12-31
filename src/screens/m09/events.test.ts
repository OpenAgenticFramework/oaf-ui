// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { Run, RunEvent } from "../../api/runs";
import { safeHttpUrl as dsSafeHttpUrl } from "../../ds/patterns/markdownShared";
import { translate } from "../../i18n";
import en from "../../i18n/en.json";
import es from "../../i18n/es.json";
import { EVENT_LABEL, M09_EVENT_TYPES, MAX_CODE_SHOWN, MAX_PATH_SHOWN, eventKey, pullRequestOf, quotableCode, safeHttpUrl, toolRowOf, closedToolStarts } from "./events";

function event(type: string, payload: Record<string, unknown>): RunEvent {
  return { id: `evt_${type}`, type, payload, time: "2026-11-11T10:00:00Z", run_id: "run_1", seq: 1, epoch: 1 } as unknown as RunEvent;
}

/**
 * Every run event type M09 declares, copied from the contract rather than from the catalogue or from
 * `EVENT_LABEL`: section 4's *Emitted* table, in its order, with the `run.operation.*` and
 * `run.pending_action.*` rows spelled out. A list built from `en.json` would pass by construction;
 * this one fails the day a declared type has no words (oaf-ui#52, oaf-ui#84). `run.run.cancel_requested`
 * is the one entry the table does not list: the orchestrator emits it when someone presses Cancel, so it
 * is here (oaf-ui#168).
 */
const RUN_EVENT_TYPES = [
  "run.run.queued",
  "run.run.starting",
  "run.run.started",
  "run.run.waiting",
  "run.run.resumed",
  "run.run.paused",
  "run.run.succeeded",
  "run.run.failed",
  "run.run.cancel_requested",
  "run.run.cancelled",
  "run.run.timed_out",
  "run.step.started",
  "run.step.succeeded",
  "run.step.failed",
  "run.step.skipped",
  "run.log.appended",
  "run.engine.started",
  "run.engine.finished",
  "run.engine.failed",
  "run.limit.reached",
  "run.output.produced",
  "run.llm_call.started",
  "run.llm_call.completed",
  "run.tool_call.started",
  "run.tool_call.completed",
  "run.progress.reported",
  "run.input.received",
  "run.input.accepted",
  "run.input.marked_untrusted",
  "run.operation.intended",
  "run.operation.succeeded",
  "run.operation.failed",
  "run.operation.outcome_unknown",
  "run.operation.reconciled",
  "run.child.started",
  "run.child.resolved",
  "run.child_result.ignored",
  "run.pending_action.created",
  "run.pending_action.approved",
  "run.pending_action.rejected",
  "run.pending_action.expired",
  "run.pending_action.cancelled",
  "run.box.lost",
];

function lookup(catalogue: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined), catalogue);
}

test("test_every_run_event_type_has_a_label_in_en_and_es", () => {
  for (const type of RUN_EVENT_TYPES) {
    const key = eventKey(type);
    expect(typeof lookup(en, key), `${type} -> ${key} (en)`).toBe("string");
    expect(typeof lookup(es, key), `${type} -> ${key} (es)`).toBe("string");
  }
  expect(translate("en", eventKey("run.llm_call.completed"))).toBe("The model answered");
});

test("test_event_label_map_covers_exactly_the_types_m09_declares", () => {
  // Both ways: a declared type missing from the map would reach the timeline as its raw name, and a
  // map entry the contract does not declare is a label for an event nobody sends.
  expect([...M09_EVENT_TYPES].sort()).toEqual([...RUN_EVENT_TYPES].sort());
  for (const type of M09_EVENT_TYPES) expect(eventKey(type)).toBe(`runs.event.${EVENT_LABEL[type]}`);
});

test("a cancel request reads as words in en and es, not as its dotted name (oaf-ui#168)", () => {
  expect(eventKey("run.run.cancel_requested")).toBe("runs.event.run_cancel_requested");
  expect(translate("en", eventKey("run.run.cancel_requested"))).toBe("Cancel requested");
  expect(translate("es", eventKey("run.run.cancel_requested"))).toBe("Cancelación solicitada");
});

test("test_a_new_pending_action_reads_as_asked_for_an_approval_in_en_and_es", () => {
  const key = eventKey("run.pending_action.created");
  expect(translate("en", key)).toBe("Asked for an approval");
  expect(translate("es", key)).toBe("Pidió una aprobación");
});

test("test_tool_error_codes_have_en_and_es_text", () => {
  // M05 section 5 (S10-7): the codes a built-in tool returns, plus the checkout's own (M07).
  const codes = ["tool.path_outside_workspace", "tool.file_too_large", "git.push_failed", "git.nothing_to_commit", "git.checkout_failed", "github.forbidden", "github.not_found", "github.validation_failed"];
  for (const code of codes) {
    expect(typeof lookup(en, `errors.${code}`), `${code} (en)`).toBe("string");
    expect(typeof lookup(es, `errors.${code}`), `${code} (es)`).toBe("string");
  }
  expect(translate("en", "errors.tool.path_outside_workspace")).toBe("That path is outside the run's workspace.");
});

test("a completed files.* call is a row with its path, and a git call has none", () => {
  const write = toolRowOf(event("run.tool_call.completed", { tool_id: "files.write", input: { path: "HELLO.md", content: "secret-ish" }, output: { path: "HELLO.md" }, untrusted: false }));
  expect(write).toEqual({ toolId: "files.write", state: "done", path: "HELLO.md", errorCode: null });

  const pr = toolRowOf(event("run.tool_call.completed", { tool_id: "git.open_pull_request", input: { path: "not-a-file", title: "t" }, output: {}, untrusted: true }));
  expect(pr).toEqual({ toolId: "git.open_pull_request", state: "done", path: null, errorCode: null });

  expect(toolRowOf(event("run.tool_call.started", { tool_id: "files.list", input: { path: "." } }))).toEqual({ toolId: "files.list", state: "running", path: ".", errorCode: null });
  expect(toolRowOf(event("run.engine.started", { tool_id: "files.list" }))).toBeNull();
  expect(toolRowOf(event("run.tool_call.completed", { input: { path: "x" } }))).toBeNull();
});

test("a failed call carries its code and never its message", () => {
  const row = toolRowOf(event("run.tool_call.completed", { tool_id: "files.read", input: { path: "../x" }, error: { code: "tool.path_outside_workspace", message: "Bearer ghp-leak" }, untrusted: true }));
  expect(row).toEqual({ toolId: "files.read", state: "failed", path: "../x", errorCode: "tool.path_outside_workspace" });
  expect(JSON.stringify(row)).not.toContain("ghp-leak");

  // An error with no code is still a failure; it just has nothing quotable.
  expect(toolRowOf(event("run.tool_call.completed", { tool_id: "files.read", input: {}, error: { message: "Bearer ghp-leak" } }))).toEqual({ toolId: "files.read", state: "failed", path: null, errorCode: null });
});

test("a long path is cut to what a row can show", () => {
  const row = toolRowOf(event("run.tool_call.completed", { tool_id: "files.read", input: { path: "a/".repeat(500) }, output: {} }));
  expect(row?.path).toHaveLength(MAX_PATH_SHOWN + 1);
  expect(row?.path?.endsWith("…")).toBe(true);
});

test("test_pull_request_url_must_be_http_or_https", () => {
  expect(safeHttpUrl("https://github.com/acme/demo/pull/7")).toBe("https://github.com/acme/demo/pull/7");
  expect(safeHttpUrl("http://forge.internal/acme/demo/pull/7")).toBe("http://forge.internal/acme/demo/pull/7");
  for (const bad of ["javascript:alert(1)", "JavaScript:alert(1)", " javascript:alert(1)", "java\tscript:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "file:///etc/passwd", "/acme/demo/pull/7", "//evil.example/pull/7", "github.com/acme/demo/pull/7", "", 7, null, undefined, { href: "https://x" }]) {
    expect(safeHttpUrl(bad), String(bad)).toBeNull();
  }
});

test("the run screens' link check is the design system's, in one place (oaf-ui#129)", () => {
  expect(safeHttpUrl).toBe(dsSafeHttpUrl);
});

test("the pull request comes from the run's output, or the latest output event before the run ends", () => {
  const pr = { number: 7, url: "https://github.com/acme/demo/pull/7", branch: "oaf/run-0000001a", head_sha: "a".repeat(40) };
  const run = { output: { answer: "done", data: { pull_request: pr } } } as unknown as Run;
  expect(pullRequestOf(run, [])).toEqual({ url: pr.url, number: 7, branch: "oaf/run-0000001a" });

  const produced = event("run.output.produced", { answer: "done", data: { pull_request: { ...pr, number: 8, url: "https://github.com/acme/demo/pull/8" } } });
  expect(pullRequestOf(undefined, [produced])).toEqual({ url: "https://github.com/acme/demo/pull/8", number: 8, branch: "oaf/run-0000001a" });

  // Not at the top level of the output, and not on any other event type.
  expect(pullRequestOf({ output: { pull_request: pr } } as unknown as Run, [event("run.log.appended", { data: { pull_request: pr } })])).toBeNull();
});

test("a pull request with an unsafe address is not offered, and odd fields are dropped", () => {
  const bad = { output: { data: { pull_request: { number: 7, url: "javascript:alert(document.cookie)", branch: "b" } } } } as unknown as Run;
  expect(pullRequestOf(bad, [])).toBeNull();

  const odd = { output: { data: { pull_request: { number: "7", url: "https://github.com/acme/demo/pull/7", branch: 3 } } } } as unknown as Run;
  expect(pullRequestOf(odd, [])).toEqual({ url: "https://github.com/acme/demo/pull/7", number: null, branch: null });
  for (const number of [0, -1, 1.5, Number.NaN]) {
    const run = { output: { data: { pull_request: { number, url: "https://x.example/p" } } } } as unknown as Run;
    expect(pullRequestOf(run, [])?.number, String(number)).toBeNull();
  }
});

test("test_only_the_latest_output_decides_the_pull_request", () => {
  const pr = { number: 7, url: "https://github.com/acme/demo/pull/7", branch: "oaf/run-0000001a" };
  const first = event("run.output.produced", { answer: "opened", data: { pull_request: pr } });
  const second = { ...event("run.output.produced", { answer: "changed my mind" }), id: "evt_2" } as RunEvent;
  expect(pullRequestOf(undefined, [first])).not.toBeNull();
  expect(pullRequestOf(undefined, [first, second])).toBeNull();
  // The run's output, once there is one, is the latest word, even if an event named a pull request.
  expect(pullRequestOf({ output: { answer: "no PR" } } as unknown as Run, [first])).toBeNull();
  // A run with no output yet falls back to the events.
  expect(pullRequestOf({ output: null } as unknown as Run, [first])?.number).toBe(7);
});

test("test_an_unknown_error_code_is_filtered_and_capped", () => {
  expect(quotableCode("tool.something_new")).toBe("tool.something_new");
  expect(quotableCode("tool.x <img src=x> ghp_ABC/def+==")).toBe("tool.ximgsrcxghp_ABCdef");
  expect(quotableCode("a".repeat(100))).toHaveLength(MAX_CODE_SHOWN);
  expect(quotableCode("<>/ +")).toBeNull();
});

test("a start row is closed by the completed event of the same call, oldest first", () => {
  const at = (id: string, type: string, payload: Record<string, unknown>) => ({ ...event(type, payload), id }) as RunEvent;
  const events = [
    at("s1", "run.tool_call.started", { tool_id: "rss.read" }),
    at("c1", "run.tool_call.completed", { tool_id: "rss.read", output: {} }),
    at("s2", "run.tool_call.started", { tool_id: "rss.read" }),
    at("s3", "run.tool_call.started", { tool_id: "web.fetch" }),
    at("c2", "run.tool_call.completed", { tool_id: "rss.read", error: { code: "x" } }),
  ];
  // s3 has no completed event yet, so it is the only one still open.
  expect([...closedToolStarts(events)].sort()).toEqual(["s1", "s2"]);
});

test("a completed event closes only the start with the same ledger key", () => {
  const at = (id: string, type: string, payload: Record<string, unknown>) => ({ ...event(type, payload), id }) as RunEvent;
  const events = [
    at("a", "run.tool_call.started", { tool_id: "files.write", ledger_key: "k1" }),
    at("b", "run.tool_call.started", { tool_id: "files.write", ledger_key: "k2" }),
    at("cb", "run.tool_call.completed", { tool_id: "files.write", ledger_key: "k2" }),
  ];
  expect([...closedToolStarts(events)]).toEqual(["b"]);
});
