// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The in-memory draft's save check: what oaf-kernel's `workflows/graph.validate` reports on a draft
 * save, so the canvas can be built and tested before the API exists. **It is a stand-in, not the
 * rule.** The API runs the kernel's `validate` on every save and returns its problems; once the
 * adapter talks to `updateWorkflowDraft`, those are what the canvas shows and this is used by fixtures
 * and tests only.
 *
 * Rules 1, 2 and 4 to 9 follow the kernel's logic and order. Rule 3 (`settings_invalid`) checks the
 * node's mode and the kind's `required` settings only; the full JSON schema is the API's. Rule 10
 * (`expression_invalid`) is never checked here: the UI does not parse or evaluate expressions (ADR 0003).
 * Rule 11 (`agent_task_missing`) follows the kernel's logic. Rule 12 (`agent_input_missing`) needs an agent's
 * input fields, which only the API knows; rule 13 (`node_unreachable`) is not ported yet; and 14
 * (`connection_does_not_fit`) comes only from a publish. None of those is checked here.
 */
import { GRAPH_REASONS, type GraphProblem, type GraphReason, type WorkflowEdge, type WorkflowGraph, type WorkflowNode } from "./graph";
import { kindOf, portsOf, type NodeKind, type NodeKindIndex } from "./nodeKinds";

const CODES: Partial<Record<GraphReason, string>> = {
  unknown_node_kind: "workflow.node_kind_not_found",
  respond_paths_conflict: "workflow.duplicate_respond_node",
};

/** The kernel's agent kinds, the triggers whose items carry no message, and the fields that give one (`graph.py`). */
const AGENT_KINDS = new Set(["agent.published", "agent.quick"]);
const NO_TASK_TRIGGERS = new Set(["trigger.schedule", "trigger.email"]);
const MESSAGE_FIELDS: Record<string, RegExp> = { "agent.quick": /\btask\b/, "agent.published": /\b(?:task|input)\b/ };

function problem(reason: GraphReason, at: { node_id?: string; edge_index?: number } = {}, params: Record<string, unknown> = {}): GraphProblem {
  return { code: CODES[reason] ?? "workflow.graph_invalid", reason, node_id: at.node_id ?? null, edge_index: at.edge_index ?? null, message_key: `graph.${reason}`, params };
}

function reachable(start: Iterable<string>, succ: ReadonlyMap<string, Set<string>>): Set<string> {
  const seen = new Set<string>();
  const stack = [...start];
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    for (const m of succ.get(n) ?? []) stack.push(m);
  }
  return seen;
}

/** Strongly connected components that hold a cycle (Tarjan), each in graph order. */
function cycles(order: string[], succ: ReadonlyMap<string, Set<string>>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const found: string[][] = [];
  const pos = new Map(order.map((n, i) => [n, i]));
  let counter = 0;
  const visit = (v: string) => {
    index.set(v, counter);
    low.set(v, counter);
    counter++;
    stack.push(v);
    onStack.add(v);
    for (const w of [...(succ.get(v) ?? [])].sort()) {
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, index.get(w)!));
      }
    }
    if (low.get(v) === index.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      if (component.length > 1 || succ.get(v)?.has(v)) found.push(component.sort((a, b) => (pos.get(a) ?? 0) - (pos.get(b) ?? 0)));
    }
  };
  for (const n of order) if (!index.has(n)) visit(n);
  return found;
}

export function checkDraft(graph: WorkflowGraph, kinds: NodeKindIndex): GraphProblem[] {
  const problems: GraphProblem[] = [];
  const nodes = graph.nodes;
  const edges = graph.edges;

  // 1. duplicate_node_id
  const seen = new Set<string>();
  for (const n of nodes) {
    if (seen.has(n.id)) problems.push(problem("duplicate_node_id", { node_id: n.id }));
    seen.add(n.id);
  }
  const byId = new Map<string, WorkflowNode>();
  for (const n of nodes) if (!byId.has(n.id)) byId.set(n.id, n);
  const order = [...byId.keys()];

  // 2. unknown_node_kind
  const kindById = new Map<string, NodeKind>();
  for (const n of byId.values()) {
    const k = kindOf(kinds, n);
    if (!k) problems.push(problem("unknown_node_kind", { node_id: n.id }, { kind: `${n.kind.slug}@${n.kind.version}` }));
    else kindById.set(n.id, k);
  }

  // 3. settings_invalid (mode and required settings only; see the file comment)
  for (const [id, k] of kindById) {
    const n = byId.get(id)!;
    const required = (k.settings_schema.required as string[] | undefined) ?? [];
    const missing = required.filter((name) => n.settings[name] === undefined || n.settings[name] === null);
    if (!k.modes.includes(n.mode) || missing.length) problems.push(problem("settings_invalid", { node_id: id }, { missing }));
  }

  // 4. no_entry_trigger
  const triggers = new Set([...kindById].filter(([, k]) => k.group === "trigger").map(([id]) => id));
  if (triggers.size === 0) problems.push(problem("no_entry_trigger"));

  // 5. trigger_has_input
  edges.forEach((e, i) => {
    if (triggers.has(e.to_node)) problems.push(problem("trigger_has_input", { node_id: e.to_node, edge_index: i }));
  });

  // 6. port_not_found
  const valid: [number, WorkflowEdge][] = [];
  edges.forEach((e, i) => {
    if (triggers.has(e.to_node)) return; // reported once, as trigger_has_input
    let ok = true;
    for (const [end, port, side] of [
      [e.from_node, e.from_port, "outputs"],
      [e.to_node, e.to_port, "inputs"],
    ] as const) {
      const n = byId.get(end);
      if (!n) ok = false;
      else {
        const k = kindById.get(end);
        if (k && !portsOf(k, n)[side].includes(port)) ok = false;
      }
    }
    if (ok) valid.push([i, e]);
    else problems.push(problem("port_not_found", { node_id: e.from_node, edge_index: i }));
  });

  // 7. cycle_outside_loop
  const loops = new Set([...kindById].filter(([, k]) => k.slug === "logic.loop").map(([id]) => id));
  const forward = new Map<string, Set<string>>();
  const backEdges: [number, WorkflowEdge][] = [];
  for (const [i, e] of valid) {
    if (loops.has(e.to_node) && e.to_port === "loop_back") backEdges.push([i, e]);
    else forward.set(e.from_node, (forward.get(e.from_node) ?? new Set()).add(e.to_node));
  }
  for (const component of cycles(order, forward)) problems.push(problem("cycle_outside_loop", { node_id: component[0] }, { nodes: component }));
  for (const [i, e] of backEdges) {
    const loop = e.to_node;
    const bodyStarts = valid.filter(([, x]) => x.from_node === loop && x.from_port === "body").map(([, x]) => x.to_node);
    const otherStarts = valid.filter(([, x]) => x.from_node === loop && x.from_port !== "body").map(([, x]) => x.to_node);
    const inside = reachable(bodyStarts, forward);
    if (e.from_node === loop || !inside.has(e.from_node) || reachable(otherStarts, forward).has(e.from_node)) {
      problems.push(problem("cycle_outside_loop", { node_id: loop, edge_index: i }, { nodes: [loop] }));
    }
  }

  // 8. respond_paths_conflict
  const responders = order.filter((id) => kindById.get(id)?.slug === "output.respond_webhook");
  for (const first of responders) {
    const after = reachable(forward.get(first) ?? [], forward);
    for (const second of responders) {
      if (second !== first && after.has(second)) problems.push(problem("respond_paths_conflict", { node_id: second }, { reachable_from: first }));
    }
  }

  // 9. deadline_outcome_not_allowed
  for (const [id, k] of kindById) {
    if (k.group === "human" && byId.get(id)!.settings.deadline_outcome === "approve") problems.push(problem("deadline_outcome_not_allowed", { node_id: id }));
  }

  // 11. agent_task_missing (OpenAgenticFramework#534): a connection into an agent step that gives it no message.
  for (const [i, e] of valid) {
    const to = kindById.get(e.to_node);
    if (!to || !AGENT_KINDS.has(to.slug)) continue;
    const from = kindById.get(e.from_node);
    let missing: boolean;
    if (e.mapping) {
      const fields = e.mapping.fields;
      missing = !("task" in fields) && !(to.slug === "agent.published" && "input" in fields);
    } else if (from?.slug === "data.code") {
      missing = !MESSAGE_FIELDS[to.slug].test(String(byId.get(e.from_node)!.settings.source ?? ""));
    } else {
      missing = from !== undefined && NO_TASK_TRIGGERS.has(from.slug);
    }
    if (missing) problems.push(problem("agent_task_missing", { node_id: e.to_node, edge_index: i }));
  }

  const rank = new Map(GRAPH_REASONS.map((r, i) => [r, i]));
  return problems.map((p, i) => [p, i] as const).sort((a, b) => rank.get(a[0].reason)! - rank.get(b[0].reason)! || a[1] - b[1]).map(([p]) => p);
}
