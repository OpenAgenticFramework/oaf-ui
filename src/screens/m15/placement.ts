// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Where the builder draws the assistant's nodes** (ADR 0008 point 7; P4S-34): the assistant writes
 * nodes and edges only, so a node it adds carries no placement of its own. The canvas lays those out
 * with dagre, and only those: a node somebody has placed keeps its place.
 *
 * - **A node first seen after the view opened** is placed by dagre (the assistant's, and a step the
 *   person added from the palette, whose position the palette chose anyway).
 * - **On the first graph, only stacked nodes are placed**: two or more nodes on one position, which
 *   is what an assistant-built graph nobody has arranged looks like. A workflow somebody laid out by
 *   hand opens as they left it.
 * - **A placement holds while the node is still where it was found.** Once the node has moved — a
 *   drag, or the save of a hand edit, which carries the drawn position — its own position is drawn.
 *
 * - **No two nodes overlap after the assistant adds some** (OpenAgenticFramework#646). Placing only
 *   the new nodes could still put one on top of a node that keeps its place (nodes stacked on one
 *   row, an agent hidden under another). So a graph that opens with nodes on top of each other is
 *   laid out whole, left to right by depth; and a node that arrives later keeps its column and moves
 *   down until it covers no other node, while the nodes already there keep their place. A person's
 *   own drag never triggers either.
 *
 * **Nothing here is ever saved.** The editor hands every edit back through `undisplay`, so a save
 * carries the positions the API returned or the person set, never this layout. Saving a layout
 * would move the draft's revision for a change nobody made: every assistant change would read
 * "changed since — can't undo" (M15 rule 7), and a request the assistant asked would go stale.
 */
import { layout, NODE_HEIGHT, NODE_WIDTH } from "../../ds/canvas/layout";
import type { NodePosition, WorkflowGraph } from "../../ds/canvas/graph";

interface Placed {
  /** The position the node had when it was placed. */
  from: NodePosition;
  to: NodePosition;
}

const same = (a: NodePosition, b: NodePosition) => a.x === b.x && a.y === b.y;

/** The ids of nodes that share their position with another node. */
export function stackedNodes(graph: WorkflowGraph): Set<string> {
  const byPosition = new Map<string, string[]>();
  for (const n of graph.nodes) {
    const key = `${n.position.x},${n.position.y}`;
    byPosition.set(key, [...(byPosition.get(key) ?? []), n.id]);
  }
  return new Set([...byPosition.values()].filter((ids) => ids.length > 1).flat());
}

/** The space kept between a moved node and the one it would have covered. */
const GAP = 40;
const covers = (a: NodePosition, b: NodePosition) => a.x < b.x + NODE_WIDTH && b.x < a.x + NODE_WIDTH && a.y < b.y + NODE_HEIGHT && b.y < a.y + NODE_HEIGHT;

/** The ids of nodes whose boxes overlap another node's (the size the layout lays out). */
export function overlappingNodes(graph: WorkflowGraph): Set<string> {
  const out = new Set<string>();
  const nodes = graph.nodes;
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      if (covers(nodes[i].position, nodes[j].position)) {
        out.add(nodes[i].id);
        out.add(nodes[j].id);
      }
    }
  return out;
}

export class Placement {
  private readonly known = new Set<string>();
  private readonly placed = new Map<string, Placed>();
  private opened = false;

  /** The graph to draw for `graph`. Idempotent: the same graph twice draws the same. */
  draw(graph: WorkflowGraph): WorkflowGraph {
    const first = !this.opened;
    const fresh = this.opened ? graph.nodes.filter((n) => !this.known.has(n.id)).map((n) => n.id) : [...stackedNodes(graph)];
    this.opened = true;
    for (const n of graph.nodes) this.known.add(n.id);
    if (fresh.length > 0) {
      const laid = layout(graph);
      for (const id of fresh) {
        const node = graph.nodes.find((n) => n.id === id);
        if (node && laid[id]) this.placed.set(id, { from: node.position, to: laid[id] });
      }
    }
    let drawn = this.apply(graph);
    if (first && overlappingNodes(drawn).size > 0) {
      // Opened on a graph nobody arranged (nodes on top of each other): lay all of it out.
      const laid = layout(graph);
      for (const n of graph.nodes) if (laid[n.id]) this.placed.set(n.id, { from: n.position, to: laid[n.id] });
      drawn = this.apply(graph);
    } else if (fresh.length > 0) {
      // New nodes keep their column (their depth) and move down until they cover nothing; the
      // nodes already there keep their place.
      for (const id of fresh) {
        const p = this.placed.get(id);
        if (!p) continue;
        const others = drawn.nodes.filter((n) => n.id !== id).map((n) => n.position);
        let to = p.to;
        // Each step down clears more than a node's height, so one node blocks at most two steps:
        // this bound always ends on a free spot.
        for (let i = 0; i <= 2 * others.length && others.some((o) => covers(o, to)); i++) to = { x: to.x, y: to.y + NODE_HEIGHT + GAP };
        if (to !== p.to) {
          this.placed.set(id, { from: p.from, to });
          drawn = this.apply(graph);
        }
      }
    }
    return drawn;
  }

  private apply(graph: WorkflowGraph): WorkflowGraph {
    if (this.placed.size === 0) return graph;
    let changed = false;
    const nodes = graph.nodes.map((n) => {
      const p = this.placed.get(n.id);
      if (!p || !same(p.from, n.position) || same(p.to, n.position)) return n;
      changed = true;
      return { ...n, position: p.to };
    });
    return changed ? { ...graph, nodes } : graph;
  }
}
