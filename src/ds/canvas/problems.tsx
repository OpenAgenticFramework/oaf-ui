// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { CircleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useT, type Translate } from "../../i18n";
import type { GraphProblem, WorkflowGraph } from "./graph";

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

/** The problems no step of the graph owns: about no step, or about a step the graph does not hold. */
export function generalProblems(problems: readonly GraphProblem[] | undefined, graph: WorkflowGraph): GraphProblem[] {
  const names = new Set(graph.nodes.map((n) => n.id));
  return (problems ?? []).filter((p) => !p.node_id || !names.has(p.node_id));
}

/**
 * A list of problems with an error icon and text: never colour alone. The circle is the DS's error
 * mark (the triangle is a warning's), matching the danger colour these problems are shown in.
 */
export function ProblemList({ problems, id }: { problems: readonly GraphProblem[]; id?: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (problems.length === 0) return null;
  return (
    <ul id={id} className="grid gap-1 text-sm text-danger">
      {problems.map((p, i) => (
        <li key={`${p.reason}-${p.node_id ?? ""}-${p.edge_index ?? ""}-${i}`} className="flex items-start gap-inline-sm">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{problemText(t, (k) => i18n.exists(k), p)}</span>
        </li>
      ))}
    </ul>
  );
}
