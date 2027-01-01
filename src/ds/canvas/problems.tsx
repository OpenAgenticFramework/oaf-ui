// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useT, type Translate } from "../../i18n";
import type { GraphProblem, GraphReason, WorkflowGraph } from "./graph";

/**
 * A problem's text is M08's, by its `message_key` (`graph.<reason>` or an `expression.*` code), from
 * the `errors` catalogue. A key this UI does not know falls back to the code's own text.
 */
export function problemText(t: Translate, exists: (key: string) => boolean, problem: GraphProblem): string {
  const key = `errors.${problem.message_key}`;
  if (exists(key)) return t(key);
  const byCode = `errors.${problem.code}`;
  return exists(byCode) ? t(byCode) : t("errors.workflow.graph_invalid");
}

export function problemsFor(problems: readonly GraphProblem[] | undefined, nodeId: string): GraphProblem[] {
  return (problems ?? []).filter((p) => p.node_id === nodeId);
}

/**
 * The reasons fixed on a connection, not on the step they are reported for (oaf-ui#380): an agent step's
 * message (`task`) or structured input (`input`) is mapped on the connection that leads to it. The kernel
 * names both the step (`node_id`) and that connection (`edge_index`).
 */
export const CONNECTION_REASONS: ReadonlySet<GraphReason> = new Set(["agent_task_missing", "agent_input_missing"]);

/** The connection a problem is fixed on, when it is one of `CONNECTION_REASONS` and names one; else `null`. */
export function connectionOf(problem: GraphProblem, graph: WorkflowGraph): number | null {
  const at = problem.edge_index;
  if (!CONNECTION_REASONS.has(problem.reason) || typeof at !== "number" || !graph.edges[at]) return null;
  return at;
}

/** The problems fixed on connection `index` (`CONNECTION_REASONS`). */
export function connectionProblems(problems: readonly GraphProblem[] | undefined, graph: WorkflowGraph, index: number): GraphProblem[] {
  return (problems ?? []).filter((p) => connectionOf(p, graph) === index);
}

/** The problems no step of the graph owns: about no step, or about a step the graph does not hold. */
export function generalProblems(problems: readonly GraphProblem[] | undefined, graph: WorkflowGraph): GraphProblem[] {
  const names = new Set(graph.nodes.map((n) => n.id));
  return (problems ?? []).filter((p) => !p.node_id || !names.has(p.node_id));
}

/**
 * A list of problems with an error icon and text: never colour alone. The circle is the DS's error
 * mark (the triangle is a warning's), matching the danger colour these problems are shown in.
 */
export function ProblemList({ problems, id, action }: { problems: readonly GraphProblem[]; id?: string; action?(problem: GraphProblem): ReactNode }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (problems.length === 0) return null;
  return (
    <ul id={id} className="grid gap-1 text-sm text-danger">
      {problems.map((p, i) => (
        <li key={`${p.reason}-${p.node_id ?? ""}-${p.edge_index ?? ""}-${i}`} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-inline-sm gap-y-2">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 wrap-anywhere">{problemText(t, (k) => i18n.exists(k), p)}</span>
          {action && <ActionSlot>{action(p)}</ActionSlot>}
        </li>
      ))}
    </ul>
  );
}

/**
 * A problem's action, under its text across the whole row (the icon's column too), in the foreground colour, not
 * the danger one. The whole row, so a long label at 200 % text on a 320 px screen still fits (review of #435, F2).
 */
function ActionSlot({ children }: { children: ReactNode }) {
  if (children === null || children === undefined || children === false) return null;
  return <div className="col-span-2 min-w-0 text-fg">{children}</div>;
}

/**
 * The class of a problem's action button (`Button size="sm" variant="secondary"`): it grows to its words and wraps
 * them between words, never wider than the row; only a word longer than the whole row is broken. Its words and icon
 * go in one `<span>`, the icon inline (`PROBLEM_ACTION_ICON_*`), so the icon does not take a column of its own and
 * narrow the words' one (review of #435, N3).
 */
export const PROBLEM_ACTION = "h-auto min-h-control-sm max-w-full py-1 text-left whitespace-normal break-words";
/** An inline icon before a problem action's words. */
export const PROBLEM_ACTION_ICON_START = "me-1 inline align-[-0.125em]";
/** An inline icon after a problem action's words. */
export const PROBLEM_ACTION_ICON_END = "ms-1 inline align-[-0.125em]";
