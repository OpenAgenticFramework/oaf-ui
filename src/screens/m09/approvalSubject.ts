// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What a pending action asks, in the reader's language.**
 *
 * A `tool_approval` or `unknown_outcome` names the tool of the operation it is about (`tool_id`,
 * derived from the operation ledger: oaf-kernel#189, oaf-orchestrator#85). The subject is built
 * from it, with the tool's catalogue name (M05 `listTools`), so it reads the same in English and
 * Spanish. `subject` is the service's English sentence for clients that do not localize: it is the
 * fallback for every other kind, and for an action that names no tool.
 */
import { useT } from "../../i18n";
import { useTools } from "../m06/catalogue";
import type { PendingAction } from "./PendingActions";

export type PendingActionWithTool = PendingAction;

const SUBJECT_KEY: Partial<Record<PendingAction["kind"], string>> = {
  tool_approval: "runs.pending.tool_subject",
  unknown_outcome: "runs.pending.unknown_outcome_subject",
};

export function useActionSubject(): (action: PendingActionWithTool) => string {
  const t = useT();
  const tools = useTools();
  return (action) => {
    const key = SUBJECT_KEY[action.kind];
    const toolId = action.tool_id;
    if (!key || !toolId) return action.subject;
    const name = tools.data?.find((tool) => tool.tool_id === toolId)?.name ?? toolId;
    return t(key, { tool: name });
  };
}
