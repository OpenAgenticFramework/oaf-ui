// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi's M08 workflows (oaf-api#57's draft side): the node-kind catalogue, workflows, their
 * drafts, the edit lock and the versions reads, held to the service's rules in the order it checks
 * them (`m08_workflows.service`): the lock (a published workflow's draft is its next version's,
 * OpenAgenticFramework#597, and is written like any other; somebody
 * else's live lock is `workflow.locked` with the holder; no live lock is `workflow.lock_not_held`),
 * then `If-Match` (`workflow.stale_draft`, 412).
 *
 * **The ETag is the draft revision and the lock**, `"<revision>-<lock>"`, as the service sends it
 * (`<lock>` is `0` with no live lock, else a digest of the holder and the expiry): a viewer's
 * `If-None-Match` sees the lock change hands, renew or lapse. `If-Match` is read for the revision only
 * (the tag sent back whole, or a bare revision).
 *
 * Graph problems come from the canvas's own draft check (`checkDraft`), which reports a subset of
 * the service's reasons; a save keeps the graph whatever they are (P4S-22). Publish is answered
 * with the tests (`fake.workflowSamples.ts`); `publishAsSomebody` plants a published version the way a
 * publish would leave it. Stop and roll back (#597) are answered here.
 *
 * `catalogue` is oaf-kernel's `CATALOGUE_V1` with its full settings schemas, dumped from
 * `oaf_kernel.workflows.node_kinds.NODE_KINDS_V1` (oaf-kernel 51fe36d) into `fake.nodeKinds.json`.
 */
import { checkDraft } from "../ds/canvas/draftRules";
import { indexKinds, type NodeKind } from "../ds/canvas/nodeKinds";
import type { WorkflowGraph } from "../ds/canvas/graph";
import catalogue from "./fake.nodeKinds.json";
import type { components } from "./schema";
import type { LiveVersionFields } from "./liveVersion";

type Schemas = components["schemas"];
export type FakeWorkflow = Schemas["Workflow"] & Partial<LiveVersionFields>;
export type FakeWorkflowVersion = Schemas["WorkflowVersion"];
type Lock = Schemas["Lock"];
type WorkflowTrio = Schemas["WorkflowTrio"];

/** What the fake workflows need from the rest of the fake. */
export interface WorkflowHost {
  userId(): string;
  actions(): readonly string[];
  clock(): string;
  json(body: unknown, status?: number, headers?: Record<string, string>): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
  page<T>(items: T[], prefix: string, extra?: Record<string, unknown>): Response;
  /** The release the server runs now (`current_release_generation` of the version lists); `undefined` leaves it out. */
  currentGeneration?(): string | null | undefined;
  /** A publish arms the workflow's triggers (M11): one webhook per webhook step, with no secret. */
  published?(id: string, version: number, nodes: readonly Schemas["Node"][]): void;
}

export interface WorkflowRequest {
  method: string;
  query: URLSearchParams;
  headers: Headers;
  body: unknown;
}

const LEASE_MS = 120_000;

/** The service's `If-Match` grammar (`oaf_api.m08_workflows.routes._TAG`). */
const TAG = /^(?:W\/)?"?(\d{1,19})(?:-([0-9a-f]{1,16}))?"?$/;

/** A 16-hex digest of the lock as seen (FNV-1a twice; the service's is SHA-256, only equality matters). */
function lockPart(lock: Lock | null): string {
  if (!lock) return "0";
  const text = `${lock.holder}|${lock.expires_at}`;
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(text.length - 1 - i), 0x811c9dc5) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

export const FAKE_NODE_KINDS = catalogue as unknown as NodeKind[];

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * A target's tests on a migration candidate, as the service runs them (OpenAgenticFramework#35):
 * the first call starts them and is refused with `tests_started`; every call while they run is
 * refused with `tests_pending`, override or not; once `done`, a failing test refuses unless an override
 * gives a reason, and no failing test lets the migration through.
 */
export interface MigrationTests {
  tests: string[];
  failing: string[];
  state: "not_run" | "running" | "done";
}

/** The `*.tests_failed` details `tests` answers a migration with, or `null` to let it through. */
export function migrationTestsRefusal(tests: MigrationTests | null, reason: string | null): Record<string, unknown> | null {
  if (!tests || tests.tests.length === 0) return null;
  if (tests.state === "not_run") {
    tests.state = "running";
    return { failing_tests: [...tests.tests], snapshot_id: "tsnap_migration", tests_started: true };
  }
  if (tests.state === "running") return { failing_tests: [...tests.tests], snapshot_id: "tsnap_migration", tests_pending: true };
  if (tests.failing.length > 0 && !reason) return { failing_tests: [...tests.failing], snapshot_id: "tsnap_migration" };
  return null;
}

export class FakeWorkflows {
  readonly rows: Omit<FakeWorkflow, "lock" | "problems">[] = [];
  readonly locks = new Map<string, Lock>();
  readonly versions = new Map<string, FakeWorkflowVersion[]>();
  /** What a workflow keeps between its runs (oaf-api#112), by workflow id. */
  readonly memory = new Map<string, Schemas["WorkflowMemoryEntry"][]>();
  /**
   * `last_test` per workflow (OpenAgenticFramework#628), only for the workflows a test plants one for:
   * those answer it, and their publish refuses `workflow.test_not_passed` unless it passed or a reason
   * is given. Every other workflow answers no `last_test`, as a service from before it.
   */
  readonly lastTests = new Map<string, { run_id: string; outcome: "passed" | "failed"; finished_at: string } | null>();
  readonly lockCalls = { acquire: 0, renew: 0, release: 0, takeover: 0 };
  /** The last `stopWorkflow` and `rollbackWorkflow` answered, for a test to read. */
  lastStop: { workflowId: string; cancelRunning: boolean } | null = null;
  lastRollback: { workflowId: string; version: number } | null = null;
  /**
   * `migrateWorkflowGeneration` (OpenAgenticFramework#35): a refusal every migration answers with
   * (never lifted by an override), the workflow's tests on the candidate (`MigrationTests`), and
   * the last migration accepted.
   */
  migrationRefusal: { status: number; code: string; details?: Record<string, unknown> } | null = null;
  migrationTests: MigrationTests | null = null;
  lastMigration: { workflowId: string; version: number; made: number; reason: string | null } | null = null;
  /** Every graph a draft save accepted, by workflow id, oldest first. */
  readonly saves = new Map<string, WorkflowGraph[]>();
  /**
   * `WorkflowSummary.trio` (oaf-api#164) as a test plants it: the draft's, by workflow id (`plantTrio`). A publish
   * stores the draft's trio with the version it makes, as the service stores it at publish, and the list answers
   * the live version's trio while the workflow is published, the draft's otherwise. A workflow with nothing
   * planted answers no `trio` at all, as a service from before it.
   */
  private readonly draftTrios = new Map<string, WorkflowTrio | null>();
  private readonly versionTrios = new Map<string, WorkflowTrio | null>();
  kinds: NodeKind[] = clone(FAKE_NODE_KINDS);
  private seq = 0;
  private readonly host: WorkflowHost;

  constructor(host: WorkflowHost) {
    this.host = host;
  }

  /** Plants a draft (nobody holds its lock). */
  draft(name: string, graph: WorkflowGraph = { nodes: [], edges: [] }): FakeWorkflow {
    this.seq += 1;
    const id = `wf_${this.seq.toString(16).padStart(32, "0")}`;
    const at = this.host.clock();
    this.rows.push({
      id,
      name,
      description: "",
      state: "draft",
      unpublished_changes: false,
      revision: 1,
      graph: clone(graph) as Schemas["WorkflowGraph"],
      settings: { allowed_hosts: [], runner_labels: [], summary_only: false, vars: {} },
      published_version: null,
      created_by: this.host.userId(),
      team_id: null,
      created_at: at,
      updated_at: at,
    });
    return this.view(this.rows[this.rows.length - 1]);
  }

  /** Test snapshots by id (`getWorkflowTestSnapshot`, OpenAgenticFramework#652). */
  readonly snapshots = new Map<string, Schemas["FrozenWorkflow"]>();

  /** Freezes the draft as `startWorkflowTestRun` does, under `snapshotId`. */
  freezeForTest(id: string, snapshotId: string): Schemas["FrozenWorkflow"] | null {
    const row = this.row(id);
    if (!row) return null;
    const frozen: Schemas["FrozenWorkflow"] = {
      workflow_id: id,
      version: null,
      test_snapshot_id: snapshotId,
      name: row.name,
      nodes: clone(row.graph.nodes) as Schemas["Node"][],
      edges: clone(row.graph.edges) as Schemas["Edge"][],
      settings: clone(row.settings),
      agent_pins: {},
      workflow_pins: {},
      error_workflow: null,
      tool_pins: {},
      bound_connections: [],
      expression_language_version: "1",
      workflow_image_version: "0.1.0",
      content_hash: `sha256:${id}:${snapshotId}`,
    };
    this.snapshots.set(snapshotId, frozen);
    return frozen;
  }

  /** Publishes a planted draft as `publishWorkflow` would leave it: its next version, live. */
  publishAsSomebody(id: string): FakeWorkflowVersion {
    const row = this.row(id)!;
    const number = (this.versions.get(id)?.at(-1)?.version ?? 0) + 1;
    const version: FakeWorkflowVersion = {
      workflow_id: id,
      version: number,
      published_by: this.host.userId(),
      published_at: this.host.clock(),
      tests_overridden: false,
      frozen: {
        workflow_id: id,
        version: number,
        test_snapshot_id: null,
        name: row.name,
        nodes: clone(row.graph.nodes) as Schemas["Node"][],
        edges: clone(row.graph.edges) as Schemas["Edge"][],
        settings: clone(row.settings),
        agent_pins: {},
        workflow_pins: {},
        error_workflow: null,
        tool_pins: {},
        bound_connections: [],
        expression_language_version: "1",
        workflow_image_version: "0.1.0",
        content_hash: `sha256:${id}:${number}`,
      },
    };
    this.versions.set(id, [...(this.versions.get(id) ?? []), version]);
    if (this.draftTrios.has(id)) this.versionTrios.set(`${id}@${number}`, this.draftTrios.get(id) ?? null);
    row.state = "published";
    row.published_version = number;
    row.last_live_version = number;
    row.first_published_at ??= this.host.clock();
    this.bump(row);
    this.locks.delete(id);
    this.host.published?.(id, number, version.frozen.nodes);
    return version;
  }

  /** The draft's trio as the service would derive it from its graph (`null`: the service sends null). */
  plantTrio(id: string, trio: WorkflowTrio | null): void {
    this.draftTrios.set(id, trio && { ...trio });
  }

  /** `trio` on the summary of `row`: the live version's while published, the draft's otherwise; none if not planted. */
  private trioPart(row: Omit<FakeWorkflow, "lock" | "problems">): { trio?: WorkflowTrio | null } {
    const live = row.state === "published" && row.published_version !== null;
    const key = live ? `${row.id}@${row.published_version}` : row.id;
    const trios = live ? this.versionTrios : this.draftTrios;
    return trios.has(key) ? { trio: clone(trios.get(key) ?? null) } : {};
  }

  /** Somebody else's lock, as a second person who opened the draft first holds it. */
  plantLock(id: string, holder: string, ageMs = 0): Lock {
    const renewed = Date.now() - ageMs;
    const lock: Lock = {
      holder,
      acquired_at: new Date(renewed).toISOString(),
      renewed_at: new Date(renewed).toISOString(),
      expires_at: new Date(renewed + LEASE_MS).toISOString(),
    };
    this.locks.set(id, lock);
    return lock;
  }

  /** The holder's save behind the screen: what a viewer's poll should pick up. */
  saveAsHolder(id: string, graph: WorkflowGraph): void {
    const row = this.row(id)!;
    row.graph = clone(graph) as Schemas["WorkflowGraph"];
    this.bump(row);
  }

  row(id: string) {
    return this.rows.find((r) => r.id === id);
  }

  private bump(row: Omit<FakeWorkflow, "lock" | "problems">): void {
    row.revision += 1;
    row.updated_at = this.host.clock();
  }

  private liveLock(id: string): Lock | null {
    const lock = this.locks.get(id);
    return lock && Date.parse(lock.expires_at) > Date.now() ? lock : null;
  }

  private take(id: string): Lock {
    const now = Date.now();
    const lock: Lock = {
      holder: this.host.userId(),
      acquired_at: new Date(now).toISOString(),
      renewed_at: new Date(now).toISOString(),
      expires_at: new Date(now + LEASE_MS).toISOString(),
    };
    this.locks.set(id, lock);
    return { ...lock };
  }

  /** Whether the draft differs from the live version's graph, name and settings (#597). */
  private unpublished(row: Omit<FakeWorkflow, "lock" | "problems">): boolean {
    if (row.state !== "published" || row.published_version === null) return false;
    const live = this.versions.get(row.id)?.find((v) => v.version === row.published_version)?.frozen;
    if (!live) return false;
    const draft = JSON.stringify([row.name, row.graph.nodes, row.graph.edges, row.settings]);
    return draft !== JSON.stringify([live.name, live.nodes, live.edges, live.settings]);
  }

  private view(row: Omit<FakeWorkflow, "lock" | "problems">): FakeWorkflow {
    return {
      ...clone(row),
      first_published_at: row.first_published_at ?? null,
      last_live_version: row.last_live_version ?? null,
      unpublished_changes: this.unpublished(row),
      ...(this.lastTests.has(row.id) ? { last_test: this.lastTests.get(row.id) ?? null } : {}),
      lock: this.liveLock(row.id),
      problems: checkDraft(row.graph as WorkflowGraph, indexKinds(this.kinds)) as Schemas["GraphProblem"][],
    };
  }

  /** The ETag of `row` as it stands now. */
  tagOf(id: string): string {
    const row = this.row(id)!;
    return `"${row.revision}-${lockPart(this.liveLock(id))}"`;
  }

  private tagged(row: Omit<FakeWorkflow, "lock" | "problems">, status = 200): Response {
    return this.host.json(this.view(row), status, { etag: this.tagOf(row.id) });
  }

  private can(action: string): boolean {
    return this.host.actions().includes(action);
  }

  /** The M08 operations, or `null` when `path` is not one of them. */
  route(req: WorkflowRequest, path: string): Response | null {
    const h = this.host;
    if (req.method === "GET" && path === "/v1/node-kinds") {
      const group = req.query.get("group");
      return h.page(
        this.kinds.filter((k) => group === null || k.group === group),
        "nkcur",
      );
    }
    if (req.method === "GET" && path === "/v1/workflows") {
      const q = req.query.get("q")?.trim().toLowerCase() ?? "";
      const state = req.query.get("state");
      const rows = this.rows
        .filter((r) => (q === "" || r.name.toLowerCase().includes(q)) && (state === null || r.state === state))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id.localeCompare(a.id))
        .map((r) => {
          const { graph: _graph, ...summary } = this.view(r);
          void _graph;
          const { problems: _problems, ...rest } = summary;
          void _problems;
          return { ...rest, ...this.trioPart(r) };
        });
      return h.page(rows, "wfcur");
    }
    if (req.method === "POST" && path === "/v1/workflows") {
      if (!this.can("workflow.edit")) return h.error(403, "auth.forbidden");
      const body = req.body as { name?: string; description?: string; graph?: WorkflowGraph | null } | undefined;
      if (!body?.name) return h.error(422, "request.validation", { field: "name" });
      const created = this.draft(body.name, body.graph ?? undefined);
      const row = this.row(created.id)!;
      if (body.description) row.description = body.description;
      // The creator holds the new draft's lock.
      this.take(row.id);
      return this.tagged(row, 201);
    }

    const snap = /^\/v1\/workflows\/([^/]+)\/test-snapshots\/([^/]+)$/.exec(path);
    if (snap && req.method === "GET") {
      // Any snapshot not of this workflow answers as one that does not exist, as the service does.
      const found = this.snapshots.get(snap[2]);
      return found && found.workflow_id === snap[1] && this.row(snap[1]) ? h.json(found) : h.error(404, "workflow.snapshot_not_found");
    }
    const migrate = /^\/v1\/workflows\/([^/]+)\/versions\/(\d+)\/migrate$/.exec(path);
    if (migrate && req.method === "POST") return this.migrate(req, migrate[1], Number(migrate[2]));
    const m = /^\/v1\/workflows\/([^/]+)(\/(copy|stop|rollback|lock|lock\/takeover|versions|memory)|\/versions\/(\d+))?$/.exec(path);
    if (!m) return null;
    const id = m[1];
    const sub = m[3] ?? (m[4] !== undefined ? "version" : "");
    const row = this.row(id);
    if (!row) return h.error(404, "workflow.not_found");

    if (sub === "" && req.method === "GET") {
      const tag = this.tagOf(id);
      if (req.headers.get("if-none-match")?.trim().replace(/^W\//, "") === tag) return new Response(null, { status: 304, headers: { etag: tag } });
      return this.tagged(row);
    }
    if (sub === "" && req.method === "PATCH") {
      if (!this.can("workflow.edit")) return h.error(403, "auth.forbidden");
      const lock = this.liveLock(id);
      if (!lock) return h.error(409, "workflow.lock_not_held");
      if (lock.holder !== h.userId()) return h.error(409, "workflow.locked", { holder: lock.holder });
      const sent = TAG.exec(req.headers.get("if-match")?.trim() ?? "");
      if (!sent || Number(sent[1]) !== row.revision) return h.error(412, "workflow.stale_draft");
      const change = (req.body ?? {}) as Partial<Pick<FakeWorkflow, "name" | "description" | "graph" | "settings">>;
      if (change.graph) {
        row.graph = clone(change.graph);
        this.saves.set(id, [...(this.saves.get(id) ?? []), clone(change.graph as WorkflowGraph)]);
      }
      if (change.name) row.name = change.name;
      if (change.description !== undefined) row.description = change.description;
      if (change.settings) row.settings = clone(change.settings);
      this.bump(row);
      return this.tagged(row);
    }
    if (sub === "" && req.method === "DELETE") {
      if (!this.can("workflow.delete")) return h.error(403, "auth.forbidden");
      this.rows.splice(this.rows.indexOf(row), 1);
      this.locks.delete(id);
      return new Response(null, { status: 204 });
    }
    if (sub === "copy" && req.method === "POST") {
      if (!this.can("workflow.edit")) return h.error(403, "auth.forbidden");
      const name = (req.body as { name?: string | null } | undefined)?.name ?? `${row.name} (copy)`;
      const source = row.state === "published" && row.published_version !== null ? this.versions.get(id)?.find((v) => v.version === row.published_version)?.frozen : null;
      const graph = (source ? { nodes: source.nodes, edges: source.edges } : row.graph) as WorkflowGraph;
      const created = this.draft(name.slice(0, 120), graph);
      this.take(created.id);
      return this.tagged(this.row(created.id)!, 201);
    }
    if (sub === "stop" && req.method === "POST") {
      // `stopWorkflow`: a draft again, its versions kept; `last_live_version` names the one that was live.
      if (!this.can("workflow.publish")) return h.error(403, "auth.forbidden");
      if (row.state !== "published") return h.error(409, "workflow.not_published");
      row.state = "draft";
      row.published_version = null;
      this.bump(row);
      this.lastStop = { workflowId: id, cancelRunning: (req.body as { cancel_running?: boolean } | undefined)?.cancel_running ?? false };
      return this.tagged(row);
    }
    if (sub === "rollback" && req.method === "POST") {
      // `rollbackWorkflow` (#597): a retained version made live, the draft untouched. Naming the live
      // version changes nothing and reconnects its triggers.
      if (!this.can("workflow.publish")) return h.error(403, "auth.forbidden");
      if (row.state !== "published" || row.published_version === null) return h.error(409, "workflow.not_published");
      const wanted = (req.body as { version?: unknown } | undefined)?.version;
      if (typeof wanted !== "number" || !Number.isInteger(wanted) || wanted < 1) return h.error(422, "request.validation", { field: "version" });
      const found = this.versions.get(id)?.find((v) => v.version === wanted);
      if (!found) return h.error(404, "workflow.version_not_found");
      this.lastRollback = { workflowId: id, version: wanted };
      if (wanted !== row.published_version) {
        row.published_version = wanted;
        row.last_live_version = wanted;
        this.bump(row);
      }
      this.host.published?.(id, wanted, found.frozen.nodes);
      return this.tagged(row);
    }
    if (sub === "lock" || sub === "lock/takeover") {
      const lock = this.liveLock(id);
      if (sub === "lock/takeover") {
        if (req.method !== "POST") return null;
        if (!this.can("workflow.lock_takeover")) return h.error(403, "auth.forbidden");
        this.lockCalls.takeover += 1;
        return h.json(this.take(id));
      }
      if (!this.can("workflow.edit")) return h.error(403, "auth.forbidden");
      if (req.method === "POST") {
        if (lock && lock.holder !== h.userId()) return h.error(409, "workflow.locked", { holder: lock.holder });
        this.lockCalls.acquire += 1;
        return h.json(this.take(id));
      }
      if (!lock || lock.holder !== h.userId()) return h.error(409, "workflow.lock_not_held");
      if (req.method === "PUT") {
        this.lockCalls.renew += 1;
        return h.json(this.take(id));
      }
      if (req.method === "DELETE") {
        this.lockCalls.release += 1;
        this.locks.delete(id);
        return new Response(null, { status: 204 });
      }
      return null;
    }
    if (sub === "memory" && req.method === "GET") return h.json({ items: this.memory.get(id) ?? [] });
    if (sub === "memory" && req.method === "DELETE") {
      if (!this.can("workflow.edit")) return h.error(403, "auth.forbidden");
      const key = req.query.get("key");
      this.memory.set(id, key === null ? [] : (this.memory.get(id) ?? []).filter((e) => e.key !== key));
      return new Response(null, { status: 204 });
    }
    if (sub === "versions" && req.method === "GET") {
      const rows = [...(this.versions.get(id) ?? [])].reverse().map(({ frozen, ...summary }) => ({ ...summary, release_generation: frozen.release_generation ?? null }));
      const current = h.currentGeneration?.();
      return h.page(rows, "wvcur", current === undefined ? {} : { current_release_generation: current });
    }
    if (sub === "version" && req.method === "GET") {
      const found = this.versions.get(id)?.find((v) => v.version === Number(m[4]));
      return found ? h.json(found) : h.error(404, "workflow.version_not_found");
    }
    return null;
  }

  /**
   * `migrateWorkflowGeneration`: the publish role, the ETag, then the planted refusal; otherwise the
   * source version is copied as the next version and made live, as the service makes it.
   */
  private migrate(req: WorkflowRequest, id: string, version: number): Response {
    const h = this.host;
    const row = this.row(id);
    if (!row) return h.error(404, "workflow.not_found");
    if (!this.can("workflow.publish")) return h.error(403, "auth.forbidden");
    const sent = TAG.exec(req.headers.get("if-match")?.trim() ?? "");
    if (!sent || Number(sent[1]) !== row.revision) return h.error(412, "workflow.stale_draft");
    const source = this.versions.get(id)?.find((v) => v.version === version);
    if (!source) return h.error(404, "workflow.version_not_found");
    const reason = (req.body as { override_failing_tests?: { reason?: string } } | undefined)?.override_failing_tests?.reason ?? null;
    const refusal = this.migrationRefusal;
    if (refusal) return h.error(refusal.status, refusal.code, refusal.details ?? {});
    const tests = migrationTestsRefusal(this.migrationTests, reason);
    if (tests) return h.error(409, "workflow.tests_failed", tests);
    const number = (this.versions.get(id)?.at(-1)?.version ?? 0) + 1;
    const made: FakeWorkflowVersion = {
      ...clone(source),
      version: number,
      published_by: h.userId(),
      published_at: h.clock(),
      tests_overridden: reason !== null,
      frozen: { ...clone(source.frozen), version: number, content_hash: `sha256:${id}:${number}`, release_generation: h.currentGeneration?.() ?? `sha256:${"b".repeat(64)}` },
    };
    this.versions.set(id, [...(this.versions.get(id) ?? []), made]);
    const from = `${id}@${version}`;
    if (this.versionTrios.has(from)) this.versionTrios.set(`${id}@${number}`, this.versionTrios.get(from) ?? null);
    row.state = "published";
    row.published_version = number;
    row.last_live_version = number;
    this.bump(row);
    this.lastMigration = { workflowId: id, version, made: number, reason };
    return h.json(made, 201);
  }
}
