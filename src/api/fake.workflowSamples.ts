// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **FakeApi's M08 pinned samples, workflow tests, publish and expression preview and check**
 * (oaf-api#59, oaf-api#60, and `publishWorkflow`'s tests check), transcribed from the M08 contract's
 * tables (section 3) and held to its rules:
 *
 * - **Pinning reads a past run's step output**: a summary-only run (or one whose data has gone) is
 *   `workflow.run_data_not_kept` (409, P4S-14); a step the run has no succeeded output for is
 *   `run.step_not_found`.
 * - **A sample becomes a test in one call**: the source run's input is the test input, the sample's
 *   items exact-fields assertions on that node; it is a draft write, so it needs the edit lock.
 * - **Preview and check are by reference only**: the body names a source (`{run_id, node_id}` or
 *   `{sample_id}`) and an item index; **any other field is `request.validation`** (no field accepts
 *   item data). An unknown run or sample is 404.
 * - **Publish** checks the lock and `If-Match`, then the tests: a test whose newest result is not a
 *   pass is `workflow.tests_failed` unless `override_failing_tests.reason` is given (recorded in
 *   `lastOverride`, and the version records `tests_overridden`).
 *
 * The expression evaluation here is the fake's own and deliberately small (a field reference, its
 * optional form with `orValue`, a literal, and holed text made of those): enough for a screen test,
 * never the language. Field paths are checked against the union of the source's item fields; a missing
 * one is `expression.field_missing` with the selector's position in the whole text, as the kernel
 * reports it (`{{ item.email }}` → `{start: 3, end: 13}`).
 */
import type { WorkflowGraph } from "../ds/canvas/graph";
import { nodeOutputItems } from "../screens/m08/runItems";
import type { FakeApi } from "./fake";
import type { Step } from "./fake.steps";
import type { FakeWorkflows } from "./fake.workflows";
import type { components } from "./schema";

type P = components["schemas"];
type Item = Record<string, unknown>;

export interface SamplesHost {
  userId(): string;
  actions(): readonly string[];
  clock(): string;
  json(body: unknown, status?: number, headers?: Record<string, string>): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
  page<T>(items: T[], prefix: string): Response;
  workflows: FakeWorkflows;
  /** A run the caller may see, its data and its `listRunSteps` rows; `null` for an unknown one. */
  run(runId: string): { input: Item | null; dataKept: boolean; steps: readonly Step[] } | null;
}

export interface SamplesRequest {
  method: string;
  headers: Headers;
  query: URLSearchParams;
  body: unknown;
}

const TAG = /^(?:W\/)?"?(\d{1,19})(?:-([0-9a-f]{1,16}))?"?$/;
const SELECTOR = /\bitem((?:\.\??[A-Za-z_][A-Za-z0-9_]*|\[\??"(?:[^"\\]|\\.)*"\])+)/g;
const PREVIEW_KEYS = new Set(["expression", "scope", "run_id", "node_id", "sample_id", "item_index"]);
const CHECK_KEYS = new Set(["expression", "scope_shape", "run_id", "node_id", "sample_id"]);

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function segments(path: string): { name: string; optional: boolean }[] {
  const out: { name: string; optional: boolean }[] = [];
  const seg = /\.(\??)([A-Za-z_][A-Za-z0-9_]*)|\[(\??)("(?:[^"\\]|\\.)*")\]/g;
  let m: RegExpExecArray | null;
  while ((m = seg.exec(path))) out.push(m[2] !== undefined ? { name: m[2], optional: m[1] === "?" } : { name: JSON.parse(m[4]) as string, optional: m[3] === "?" });
  return out;
}

function has(item: unknown, names: readonly string[]): boolean {
  let at: unknown = item;
  for (const n of names) {
    if (at === null || typeof at !== "object" || Array.isArray(at) || !(n in (at as Item))) return false;
    at = (at as Item)[n];
  }
  return true;
}

function get(item: unknown, names: readonly string[]): unknown {
  let at: unknown = item;
  for (const n of names) at = (at as Item)[n];
  return at;
}

const typeName = (v: unknown) => (v === null ? "null_type" : Array.isArray(v) ? "list" : typeof v === "object" ? "map" : typeof v === "number" ? "double" : typeof v === "boolean" ? "bool" : "string");

class Missing {
  constructor(
    readonly field: string,
    readonly start: number,
    readonly end: number,
  ) {}
}

/** Evaluates one CEL piece the fake understands; `offset` is the piece's place in the whole text. */
function evalPiece(code: string, offset: number, item: Item, index: number): unknown {
  const trimmed = code.trim();
  const lead = offset + code.indexOf(trimmed);
  const ref = /^item((?:\.\??[A-Za-z_][A-Za-z0-9_]*|\[\??"(?:[^"\\]|\\.)*"\])+)(?:\.orValue\((.*)\))?$/.exec(trimmed);
  if (ref) {
    const segs = segments(ref[1]);
    const names = segs.map((s) => s.name);
    if (has(item, names)) return get(item, names);
    if (ref[2] !== undefined && segs.some((s) => s.optional)) return JSON.parse(ref[2]) as unknown;
    const end = lead + "item".length + ref[1].length;
    throw new Missing(names.at(-1)!, lead, end);
  }
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    void index;
    throw new Error("unsupported");
  }
}

const render = (v: unknown) => (v === null ? "" : typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v));

export class FakeWorkflowSamples {
  readonly samples: P["PinnedSample"][] = [];
  readonly tests: P["WorkflowTest"][] = [];
  /** Results, oldest first; `listWorkflowTestResults` answers newest first. */
  readonly results: P["WorkflowTestResult"][] = [];
  /** Whether each test passes when run (by test id); a test not named passes. */
  readonly outcomes = new Map<string, boolean>();
  /** Every `previewExpression` and `checkExpression` body received, in order. */
  readonly expressionBodies: { path: string; body: unknown }[] = [];
  /** The reason of the last publish that overrode failing tests. */
  lastOverride: string | null = null;
  /** Results of started test runs, reported on the next read of the results (a run takes a moment). */
  private reporting: P["WorkflowTestResult"][] = [];
  private seq = 0;
  private readonly host: SamplesHost;

  constructor(host: SamplesHost) {
    this.host = host;
  }

  private next(prefix: string): string {
    this.seq += 1;
    return `${prefix}_${this.seq.toString(16).padStart(32, "0")}`;
  }

  /** Plants a sample as `pinSampleData` would leave it. */
  plantSample(workflowId: string, nodeId: string, items: Item[], sourceRunId = "run_planted"): P["PinnedSample"] {
    const sample: P["PinnedSample"] = {
      id: this.next("smp"),
      workflow_id: workflowId,
      node_id: nodeId,
      source_run_id: sourceRunId,
      item_count: items.length,
      items: clone(items),
      file_id: null,
      created_by: this.host.userId(),
      created_at: this.host.clock(),
    };
    this.samples.push(sample);
    return sample;
  }

  plantTest(workflowId: string, test: Omit<P["WorkflowTest"], "id" | "workflow_id">): P["WorkflowTest"] {
    const row = { id: this.next("wtst"), workflow_id: workflowId, ...clone(test) };
    this.tests.push(row);
    return row;
  }

  /** A recorded result; `failures` replaces the default one `testformat.field_mismatch` of a failed one. */
  plantResult(testId: string, passed: boolean, failures?: string[]): P["WorkflowTestResult"] {
    const test = this.tests.find((x) => x.id === testId)!;
    const row = this.result(test, passed, this.next("run"), "snap_planted");
    if (failures) row.failures = [...failures];
    this.results.push(row);
    return row;
  }

  private result(test: P["WorkflowTest"], passed: boolean, runId: string, snapshot: string): P["WorkflowTestResult"] {
    return {
      id: this.next("wtr"),
      test_id: test.id,
      run_id: runId,
      test_snapshot_id: snapshot,
      passed,
      failures: passed ? [] : ["testformat.field_mismatch"],
      created_at: this.host.clock(),
    };
  }

  private holdsLock(workflowId: string): boolean {
    const lock = this.host.workflows.locks.get(workflowId);
    return !!lock && lock.holder === this.host.userId() && Date.parse(lock.expires_at) > Date.now();
  }

  /** The items a source names, or the error response to answer. */
  private sourceItems(body: Item): { items: Item[] } | Response {
    const h = this.host;
    if (typeof body.sample_id === "string") {
      if (body.run_id !== undefined || body.node_id !== undefined) return h.error(422, "request.validation", { field: "sample_id" });
      const sample = this.samples.find((s) => s.id === body.sample_id);
      if (!sample) return h.error(404, "sample.not_found");
      return { items: sample.items ?? [] };
    }
    if (typeof body.run_id === "string" && typeof body.node_id === "string") {
      const run = h.run(body.run_id);
      if (!run) return h.error(404, "run.not_found");
      if (!run.dataKept) return h.error(409, "workflow.run_data_not_kept");
      const items = nodeOutputItems(run.steps, body.node_id);
      if (items === null) return h.error(404, "run.step_not_found");
      return { items };
    }
    return h.error(422, "request.validation", { field: "source" });
  }

  private preview(body: Item): Response {
    const h = this.host;
    const extra = Object.keys(body).find((k) => !PREVIEW_KEYS.has(k));
    if (extra) return h.error(422, "request.validation", { field: extra });
    if (typeof body.expression !== "string" || body.expression.length > 4096) return h.error(422, "request.validation", { field: "expression" });
    const scope = body.scope ?? "item";
    if (scope !== "item") return h.error(400, "expression.limit_exceeded", { params: { bound: "items_by_reference" } });
    if (typeof body.item_index !== "number") return h.error(422, "request.validation", { field: "item_index" });
    const src = this.sourceItems(body);
    if (src instanceof Response) return src;
    const item = src.items[body.item_index];
    if (!item) return h.error(422, "request.validation", { field: "item_index" });
    const text = body.expression;
    try {
      if (!text.includes("{{")) {
        const value = evalPiece(text, 0, item, body.item_index);
        return h.json({ value, type: typeName(value) });
      }
      let out = "";
      let at = 0;
      while (at < text.length) {
        const open = text.indexOf("{{", at);
        if (open < 0) {
          out += text.slice(at);
          break;
        }
        const close = text.indexOf("}}", open);
        if (close < 0) return h.error(400, "expression.syntax", { position: { start: open, end: text.length } });
        out += text.slice(at, open) + render(evalPiece(text.slice(open + 2, close), open + 2, item, body.item_index));
        at = close + 2;
      }
      return h.json({ value: out, type: "string" });
    } catch (thrown) {
      if (thrown instanceof Missing)
        return h.error(400, "expression.field_missing", { position: { start: thrown.start, end: thrown.end }, params: { field: thrown.field, item_index: body.item_index } });
      return h.error(400, "expression.invalid", { position: null });
    }
  }

  private check(body: Item): Response {
    const h = this.host;
    const extra = Object.keys(body).find((k) => !CHECK_KEYS.has(k));
    if (extra) return h.error(422, "request.validation", { field: extra });
    if (typeof body.expression !== "string") return h.error(422, "request.validation", { field: "expression" });
    const text = body.expression;
    const problems: P["Problem"][] = [];
    const opens = (text.match(/\{\{/g) ?? []).length;
    const closes = (text.match(/\}\}/g) ?? []).length;
    if (opens !== closes) problems.push({ code: "expression.syntax", position: { start: text.lastIndexOf("{{"), end: text.length }, message_key: "expression.syntax", params: {} });
    if (body.sample_id !== undefined || body.run_id !== undefined) {
      const src = this.sourceItems(body);
      if (src instanceof Response) return src;
      SELECTOR.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = SELECTOR.exec(text))) {
        const segs = segments(m[1]);
        // The optional form never misses: `orValue` answers for it.
        if (segs.some((s) => s.optional)) continue;
        const names = segs.map((s) => s.name);
        if (src.items.length > 0 && !src.items.some((it) => has(it, names)))
          problems.push({ code: "expression.field_missing", position: { start: m.index, end: m.index + m[0].length }, message_key: "expression.field_missing", params: { field: names.at(-1)!, item_index: 0 } });
      }
    }
    return h.json({ problems, type: problems.length ? null : text.includes("{{") ? "string" : "dyn" });
  }

  /** The operations of this module, or `null` when `path` is not one of them. */
  route(req: SamplesRequest, path: string): Response | null {
    const h = this.host;
    const body = (req.body ?? {}) as Item;
    if (req.method === "POST" && (path === "/v1/expressions/preview" || path === "/v1/expressions/check")) {
      this.expressionBodies.push({ path, body: clone(req.body ?? null) });
      return path.endsWith("preview") ? this.preview(body) : this.check(body);
    }
    const m = /^\/v1\/workflows\/([^/]+)\/(samples|tests|publish)(?:\/([^/]+))?(?:\/(to-test))?$/.exec(path);
    if (!m) return null;
    const [, workflowId, area, sub, tail] = m;
    const row = h.workflows.row(workflowId);
    if (!row) return h.error(404, "workflow.not_found");
    const edit = h.actions().includes("workflow.edit");

    if (area === "samples") {
      if (!sub && req.method === "GET") {
        const node = req.query.get("node_id");
        return h.page(
          this.samples.filter((s) => s.workflow_id === workflowId && (node === null || s.node_id === node)).reverse(),
          "smpcur",
        );
      }
      if (!edit) return h.error(403, "auth.forbidden");
      if (!sub && req.method === "POST") {
        if (typeof body.run_id !== "string" || typeof body.node_id !== "string") return h.error(422, "request.validation", { field: "run_id" });
        const run = h.run(body.run_id);
        if (!run) return h.error(404, "run.not_found");
        if (!run.dataKept) return h.error(409, "workflow.run_data_not_kept");
        const items = nodeOutputItems(run.steps, body.node_id);
        if (items === null) return h.error(404, "run.step_not_found");
        return h.json(this.plantSample(workflowId, body.node_id, items, body.run_id), 201);
      }
      const sample = this.samples.find((s) => s.id === sub && s.workflow_id === workflowId);
      if (!sample) return h.error(404, "sample.not_found");
      if (!tail && req.method === "DELETE") {
        this.samples.splice(this.samples.indexOf(sample), 1);
        return new Response(null, { status: 204 });
      }
      if (tail === "to-test" && req.method === "POST") {
        if (!this.holdsLock(workflowId)) return h.error(409, "workflow.lock_not_held");
        const run = h.run(sample.source_run_id);
        if (run && !run.dataKept) return h.error(409, "workflow.run_data_not_kept");
        const name = typeof body.name === "string" && body.name !== "" ? body.name : `${sample.node_id} from ${sample.source_run_id}`;
        const test = this.plantTest(workflowId, {
          name,
          input: clone(run?.input ?? {}),
          node_id: sample.node_id,
          assertions: (sample.items ?? []).map((fields) => ({ type: "exact_fields" as const, fields: clone(fields) })),
        });
        row.revision += 1;
        return h.json(test, 201);
      }
      return null;
    }

    if (area === "tests") {
      if (!sub && req.method === "GET") return h.page(this.tests.filter((x) => x.workflow_id === workflowId), "wtcur");
      if (sub === "results" && req.method === "GET") {
        this.results.push(...this.reporting.splice(0));
        const test = req.query.get("test_id");
        const ids = new Set(this.tests.filter((x) => x.workflow_id === workflowId).map((x) => x.id));
        return h.page(
          [...this.results].reverse().filter((r) => ids.has(r.test_id) && (test === null || r.test_id === test)),
          "wtrcur",
        );
      }
      if (!edit) return h.error(403, "auth.forbidden");
      if (sub === "run" && req.method === "POST") {
        const snapshot = this.next("snap");
        const mine = this.tests.filter((x) => x.workflow_id === workflowId);
        const runIds = mine.map((test) => {
          const runId = this.next("run");
          this.reporting.push(this.result(test, this.outcomes.get(test.id) ?? true, runId, snapshot));
          return runId;
        });
        return h.json({ test_snapshot_id: snapshot, run_ids: runIds }, 202);
      }
      if (!this.holdsLock(workflowId)) return h.error(409, "workflow.lock_not_held");
      if (!sub && req.method === "POST") {
        if (typeof body.name !== "string" || body.name === "" || !Array.isArray(body.assertions) || typeof body.input !== "object") return h.error(422, "request.validation", { field: "name" });
        const test = this.plantTest(workflowId, { name: body.name, input: body.input as Item, node_id: (body.node_id as string | null) ?? null, assertions: body.assertions as P["WorkflowTest"]["assertions"] });
        row.revision += 1;
        return h.json(test, 201);
      }
      const test = this.tests.find((x) => x.id === sub && x.workflow_id === workflowId);
      if (!test) return h.error(404, "workflow_test.not_found");
      if (req.method === "DELETE") {
        this.tests.splice(this.tests.indexOf(test), 1);
        row.revision += 1;
        return new Response(null, { status: 204 });
      }
      if (req.method === "PATCH") {
        Object.assign(test, clone(body));
        row.revision += 1;
        return h.json(test);
      }
      return null;
    }

    if (area === "publish" && req.method === "POST" && !sub) {
      if (!edit) return h.error(403, "auth.forbidden");
      if (!this.holdsLock(workflowId)) return h.error(409, "workflow.lock_not_held");
      const sent = TAG.exec(req.headers.get("if-match")?.trim() ?? "");
      if (!sent || Number(sent[1]) !== row.revision) return h.error(412, "workflow.stale_draft");
      const latest = new Map<string, boolean>();
      for (const r of [...this.results].reverse()) if (!latest.has(r.test_id)) latest.set(r.test_id, r.passed);
      const failing = this.tests.filter((x) => x.workflow_id === workflowId && latest.get(x.id) !== true);
      const reason = (body.override_failing_tests as { reason?: unknown } | null | undefined)?.reason;
      if (failing.length > 0 && (typeof reason !== "string" || reason.trim() === "")) return h.error(409, "workflow.tests_failed", { failing: failing.map((x) => x.id) });
      const gated = h.workflows.lastTests.has(workflowId) && h.workflows.lastTests.get(workflowId)?.outcome !== "passed";
      if (gated && (typeof reason !== "string" || reason.trim() === "")) {
        const last = h.workflows.lastTests.get(workflowId);
        return h.error(409, "workflow.test_not_passed", last ? { reason: "last_test_failed", run_id: last.run_id } : { reason: "no_passing_test" });
      }
      // The service keeps the publisher's edit lock across a publish (renewals after it answer 200,
      // measured on the tester for OpenAgenticFramework#656): the page is what leaves edit mode.
      const held = h.workflows.locks.get(workflowId);
      const version = h.workflows.publishAsSomebody(workflowId);
      if (held) h.workflows.locks.set(workflowId, held);
      if (gated) {
        version.tests_overridden = true;
        this.lastOverride = reason as string;
      }
      if (failing.length > 0) {
        version.tests_overridden = true;
        this.lastOverride = reason as string;
      }
      return h.json(version, 201);
    }
    return null;
  }
}

/** A workflow run of `workflowId` that ran its `intake` step over `items` and succeeded. */
export function plantIntakeRun(fake: FakeApi, workflowId: string, items: Item[], summaryOnly = false): string {
  return fake.plantWorkflowRun({
    workflowId,
    version: null,
    advance: true,
    summaryOnly,
    script: [
      { status: "running", events: [{ type: "run.run.started", payload: {} }, { type: "run.step.started", payload: { step_id: "stp_intake", node_id: "intake", attempt: 1 } }] },
      { status: "succeeded", events: [{ type: "run.step.succeeded", payload: { step_id: "stp_intake", node_id: "intake", attempt: 1, ...(summaryOnly ? {} : { output: items }) } }, { type: "run.run.succeeded", payload: {} }] },
    ],
    steps: [{ id: "stp_intake", node_id: "intake", status: "succeeded", items }],
  });
}

export const LEAD_ROUTING: WorkflowGraph = {
  nodes: [
    { id: "intake", kind: { slug: "trigger.webhook", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "New lead" }, position: { x: 300, y: 0 }, mode: "per_item" },
  ],
  edges: [{ from_node: "intake", from_port: "main", to_node: "notify", to_port: "main", mapping: { fields: { email: "{{ item.email }}" } } }],
};

/**
 * "Lead routing" (webhook `intake` → `notify`), whose connection maps `email: {{ item.email }}`.
 * `intake` has two pinned samples: an older one with `email`, and the newest one, after the upstream
 * changed shape (`contact.email`, no `email`). Its last run kept its data (two leads out of
 * `intake`); it has one saved test, last failed. "Quiet sync" has one run, summary-only.
 */
export function plantLeadRouting(fake: FakeApi) {
  const leads = fake.workflows.draft("Lead routing", LEAD_ROUTING);
  const quiet = fake.workflows.draft("Quiet sync", LEAD_ROUTING);
  const lastRun = plantIntakeRun(fake, leads.id, [
    { name: "Ada", contact: { email: "ada@example.test", phone: "555-0100" }, score: 91 },
    { name: "Ben", contact: { email: "ben@example.test" }, score: 40 },
  ]);
  const quietRun = plantIntakeRun(fake, quiet.id, [{ name: "Cy" }], true);
  const s = fake.workflowSamples;
  const old = s.plantSample(leads.id, "intake", [{ name: "Ada", email: "ada@example.test", score: 91 }], "run_older");
  const current = s.plantSample(leads.id, "intake", [{ name: "Ada", contact: { email: "ada@example.test" }, score: 91 }], lastRun);
  const test = s.plantTest(leads.id, { name: "Routes Ada", input: { body: { name: "Ada" } }, node_id: "notify", assertions: [{ type: "exact_fields", fields: { email: "ada@example.test" } }] });
  s.plantResult(test.id, false);
  return { leads: leads.id, quiet: quiet.id, lastRun, quietRun, oldSample: old.id, currentSample: current.id, test: test.id };
}
