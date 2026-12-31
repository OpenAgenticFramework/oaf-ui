// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Which step of a workflow asks** (oaf-ui#157 follow-up): a workflow waits while its agent step runs, and an
 * approval that step asks for belongs to the step's agent run. The open request is the one `useOpenAction` finds
 * with `children` (the same cached read as the run page's status and panel); its `run_id` is the agent run, and
 * the workflow's own events say which node started that run (`nodeOfChild`) when that is certain. The run page's
 * panel names that step and the diagram marks it Needs you, so the status, the panel and the diagram say the same
 * thing. When the step is not certain (parallel branches), neither names one: the request is still answered.
 */
import { useMemo } from "react";
import type { Run, RunEvent } from "../../api/runs";
import { asksAPerson, pendingEventsOf, useOpenAction } from "./conversationRun";
import { usePendingAction } from "./PendingActionInline";
import { workflowRunModel, type WorkflowRunModel } from "./workflowRun";

/** The node whose agent run holds the open request a workflow run waits on, and that request; `null` otherwise. */
export interface StepAsk {
  nodeId: string;
  actionId: string;
}

/**
 * The step of workflow run `run` that asks a person, or `null` when no step's run holds the open request (the
 * request is the workflow's own, there is none, or it is not known yet). `model` is the run's model when the caller
 * already has it; otherwise it is read from `events`.
 */
export function useStepAsk(run: Run | undefined, events: readonly RunEvent[], model?: WorkflowRunModel): StepAsk | null {
  const workflow = run !== undefined && run.definition.kind === "workflow";
  const seen = pendingEventsOf(events);
  const status = run?.status ?? "queued";
  const open = useOpenAction(run?.id ?? "", status, workflow && asksAPerson(status, seen), seen, { children: true });
  const action = usePendingAction(workflow && typeof open === "string" ? open : null);
  const childRun = action.data?.run_id ?? null;
  const own = childRun === null || childRun === run?.id;
  const nodeId = useMemo(() => {
    if (own) return undefined;
    const read = model ?? workflowRunModel(events);
    const node = read.nodeOfChild.get(childRun);
    // Only a step still working can be the one that asks: a name for a step that ended would be wrong.
    const row = node === undefined ? undefined : read.nodes.get(node);
    return row && row.state === "running" && row.attempts.some((a) => a.endedAt === null) ? node : undefined;
  }, [own, model, events, childRun]);
  if (!workflow || typeof open !== "string" || action.data?.id !== open || nodeId === undefined) return null;
  return { nodeId, actionId: open };
}
