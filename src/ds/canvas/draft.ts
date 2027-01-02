// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The seam between the canvas and wherever a draft lives.
 *
 * The canvas edits a `WorkflowGraph` and reports each change; it never saves. Whoever hosts it (the
 * workflow editor, oaf-ui#24) holds a `WorkflowDraftSource` and calls it. Today the only source is
 * `InMemoryDraft`, over fixtures. When M08's API exists (oaf-api#57) the editor adds a source over
 * the generated client that maps, one to one:
 *
 * - `listNodeKinds()` → `listNodeKinds` (`GET /v1/node-kinds`, every page)
 * - `load()`          → `getWorkflow` (the `Workflow`'s `graph`, `revision` (its ETag) and `problems`)
 * - `save(g, rev)`    → `updateWorkflowDraft` with `If-Match: rev` and `{graph}`; graph problems come back
 *                       in `problems` and the save is kept (P4S-22); `workflow.stale_draft`,
 *                       `workflow.locked`, `workflow.lock_not_held` reject it.
 *
 * No other operation is assumed. The revision is the draft's integer counter (oaf-kernel#194 ruling 1);
 * the UI only echoes it back.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { checkDraft } from "./draftRules";
import type { GraphProblem, WorkflowGraph } from "./graph";
import { indexKinds, type NodeKind } from "./nodeKinds";

addCatalogue(canvasScreenWords);
import { addCatalogue } from "../../i18n/lazy";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";

export interface DraftSnapshot {
  graph: WorkflowGraph;
  revision: number;
  problems: GraphProblem[];
}

/** A refusal the source reports by the API's error code, shown through the catalogue. */
export class DraftSaveError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export interface WorkflowDraftSource {
  listNodeKinds(): Promise<NodeKind[]>;
  load(): Promise<DraftSnapshot>;
  save(graph: WorkflowGraph, revision: number): Promise<DraftSnapshot>;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** A draft held in memory, with the save rules the API will have: `If-Match`, problems kept. */
export class InMemoryDraft implements WorkflowDraftSource {
  private graph: WorkflowGraph;
  private revision = 1;
  private readonly kinds: readonly NodeKind[];
  /** Every graph a save accepted, newest last: what a test reads to see what reached the source. */
  readonly saves: WorkflowGraph[] = [];

  constructor(opts: { graph: WorkflowGraph; kinds: readonly NodeKind[] }) {
    this.graph = clone(opts.graph);
    this.kinds = opts.kinds;
  }

  private snapshot(): DraftSnapshot {
    return { graph: clone(this.graph), revision: this.revision, problems: checkDraft(this.graph, indexKinds(this.kinds)) };
  }

  async listNodeKinds(): Promise<NodeKind[]> {
    return [...this.kinds];
  }

  async load(): Promise<DraftSnapshot> {
    return this.snapshot();
  }

  async save(graph: WorkflowGraph, revision: number): Promise<DraftSnapshot> {
    if (revision !== this.revision) throw new DraftSaveError("workflow.stale_draft");
    this.graph = clone(graph);
    this.revision += 1;
    this.saves.push(clone(graph));
    return this.snapshot();
  }

  /** Somebody else saved: what a stale-draft refusal needs. */
  replaceBehindTheScenes(graph: WorkflowGraph): void {
    this.graph = clone(graph);
    this.revision += 1;
  }
}

export type DraftStatus = "loading" | "saved" | "saving" | "error";

export interface WorkflowDraftState {
  status: DraftStatus;
  graph: WorkflowGraph | null;
  kinds: NodeKind[];
  problems: GraphProblem[];
  /** The last save's refusal code, if it was refused. */
  error: string | null;
  /** Shows `graph` at once and saves it after `saveDelayMs`; later changes replace a pending one. */
  change(graph: WorkflowGraph): void;
  /**
   * Saves a pending change now and waits until nothing is pending or in flight: the revision the
   * last save returned, to name in a write that follows (publish), or `null` when a save was refused.
   */
  flush(): Promise<number | null>;
  /** The draft moved on the server by another write (a test added): later saves name `revision`. */
  adopt(revision: number): void;
}

/**
 * Coalesces saves: one in flight at a time, the newest pending graph next, each sent with the revision
 * the previous save returned (`If-Match`).
 */
class DraftSaver {
  private revision: number | null = null;
  private pending: WorkflowGraph | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = false;
  private refused = false;
  private waiting: (() => void)[] = [];
  private readonly source: WorkflowDraftSource;
  private readonly delay: number;
  private readonly report: { saved(snap: DraftSnapshot, more: boolean): void; failed(code: string): void };

  constructor(source: WorkflowDraftSource, delay: number, report: DraftSaver["report"]) {
    this.source = source;
    this.delay = delay;
    this.report = report;
  }

  start(revision: number): void {
    this.revision = revision;
  }

  queue(graph: WorkflowGraph): void {
    this.pending = graph;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delay);
  }

  /** See `WorkflowDraftState.flush`. */
  async flushNow(): Promise<number | null> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.inFlight && this.pending) void this.flush();
    // Bounded by the saves themselves: each wait ends when one finishes, and a refusal ends the queue.
    while (this.inFlight || (this.pending && this.revision !== null)) await new Promise<void>((resolve) => this.waiting.push(resolve));
    return this.refused ? null : this.revision;
  }

  /** Revisions only grow: an older one (a save that answered meanwhile is newer) is ignored. */
  adopt(revision: number): void {
    if (this.revision === null || revision > this.revision) this.revision = revision;
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async flush(): Promise<void> {
    this.timer = null;
    if (this.inFlight || !this.pending || this.revision === null) return;
    const next = this.pending;
    this.pending = null;
    this.inFlight = true;
    try {
      const snap = await this.source.save(next, this.revision);
      this.adopt(snap.revision);
      this.refused = false;
      this.report.saved(snap, this.pending !== null);
    } catch (e) {
      this.refused = true;
      this.report.failed(e instanceof DraftSaveError ? e.code : "canvas.draft.save_failed");
    } finally {
      this.inFlight = false;
      if (this.pending) void this.flush();
      else for (const resolve of this.waiting.splice(0)) resolve();
    }
  }
}

/**
 * Holds a draft from `source`: the canvas shows each change at once, and saves are coalesced so a drag
 * is one save, not sixty. Problems are the ones the last save returned, never computed here.
 */
export function useWorkflowDraft(source: WorkflowDraftSource, opts: { saveDelayMs?: number } = {}): WorkflowDraftState {
  const delay = opts.saveDelayMs ?? 500;
  const [graph, setGraph] = useState<WorkflowGraph | null>(null);
  const [kinds, setKinds] = useState<NodeKind[]>([]);
  const [problems, setProblems] = useState<GraphProblem[]>([]);
  const [status, setStatus] = useState<DraftStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const saver = useMemo(
    () =>
      new DraftSaver(source, delay, {
        saved(snap, more) {
          setProblems(snap.problems);
          setError(null);
          setStatus(more ? "saving" : "saved");
        },
        failed(code) {
          setError(code);
          setStatus("error");
        },
      }),
    [source, delay],
  );

  useEffect(() => {
    let live = true;
    void Promise.all([source.listNodeKinds(), source.load()]).then(([k, snap]) => {
      if (!live) return;
      saver.start(snap.revision);
      setKinds(k);
      setGraph(snap.graph);
      setProblems(snap.problems);
      setStatus("saved");
    });
    return () => {
      live = false;
      saver.dispose();
    };
  }, [source, saver]);

  const change = useCallback(
    (next: WorkflowGraph) => {
      setGraph(next);
      setStatus("saving");
      saver.queue(next);
    },
    [saver],
  );

  const flush = useCallback(() => saver.flushNow(), [saver]);
  const adopt = useCallback((revision: number) => saver.adopt(revision), [saver]);
  return { status, graph, kinds, problems, error, change, flush, adopt };
}
