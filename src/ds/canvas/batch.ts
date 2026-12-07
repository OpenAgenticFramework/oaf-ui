// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { WorkflowGraph } from "./graph";

export type GraphEdit = (graph: WorkflowGraph) => WorkflowGraph;

/**
 * Folds every edit queued in one tick into a single graph update.
 *
 * One gesture can reach the canvas through two handlers: deleting a node makes React Flow report the
 * node's removal and its edges' removal separately, in the same tick. If each handler built its result
 * from the graph prop, the second `onChange` would be computed from a graph that still held the node
 * and would put it back. Here both edits are applied in order to the latest graph, and the host hears
 * one change.
 */
export class GraphChangeBatch {
  private queue: GraphEdit[] = [];
  private latest: WorkflowGraph;
  private emit: ((graph: WorkflowGraph) => void) | undefined;

  constructor(graph: WorkflowGraph, emit?: (graph: WorkflowGraph) => void) {
    this.latest = graph;
    this.emit = emit;
  }

  /** The host's graph and handler, as of its last render: later edits start from that graph. */
  sync(graph: WorkflowGraph, emit?: (graph: WorkflowGraph) => void): void {
    this.latest = graph;
    this.emit = emit;
  }

  push(edit: GraphEdit): void {
    this.queue.push(edit);
    if (this.queue.length === 1) queueMicrotask(() => this.flush());
  }

  private flush(): void {
    const edits = this.queue;
    this.queue = [];
    let next = this.latest;
    for (const edit of edits) next = edit(next);
    if (next === this.latest) return;
    this.latest = next;
    this.emit?.(next);
  }
}
