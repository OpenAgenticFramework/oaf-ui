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
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { useAgent } from "../m06/agents";
import { useTools } from "../m06/catalogue";
import type { PendingAction } from "./PendingActions";
import { useWorkflowName } from "./RunDetails";

addCatalogue(runsScreenWords);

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

/**
 * **A site card** (`host_access`, OpenAgenticFramework#55): what it asks, read from its subject. The
 * orchestrator writes it from the run's own definition and the host only ("Agent agt_1 wants to open
 * mistral.ai"; "Workflow" for a workflow's run), so nothing a page said can word it. `null` for any
 * other kind, or a subject in another shape (then the subject is shown as it is).
 */
export interface SiteAsk {
  of: "agent" | "workflow";
  definitionId: string;
  host: string;
}

const SITE_SUBJECT = /^(Agent|Workflow) (\S+) wants to open (\S+)$/;

export function siteAskOf(action: Pick<PendingAction, "kind" | "subject">): SiteAsk | null {
  if (action.kind !== "host_access") return null;
  const m = SITE_SUBJECT.exec(action.subject.trim());
  if (!m) return null;
  return { of: m[1] === "Agent" ? "agent" : "workflow", definitionId: m[2], host: m[3] };
}

/**
 * The site card's ask with the agent's or workflow's name once read. An agent is never named by its id
 * (TOKENS.md "Agent avatars"): its name is empty while it is read, and "An agent you can't see" once the
 * read is refused. A workflow keeps its id until its name is read, or when it cannot be.
 */
export function useSiteAsk(action: Pick<PendingAction, "kind" | "subject">): (SiteAsk & { name: string }) | null {
  const t = useT();
  const ask = siteAskOf(action);
  const agent = useAgent(ask?.of === "agent" ? ask.definitionId : null);
  const workflow = useWorkflowName(ask?.of === "workflow" ? ask.definitionId : null);
  if (!ask) return null;
  if (ask.of === "agent") return { ...ask, name: agent.data?.name ?? (agent.isPending ? "" : t("runs.trace.agent_unnamed")) };
  return { ...ask, name: workflow ?? ask.definitionId };
}

/**
 * One action's subject in the reader's language: a site card names the agent and the site. While the
 * agent's name is read, the subject says "An agent" (no id).
 */
export function useSubject(action: PendingActionWithTool): string {
  const t = useT();
  const subjectOf = useActionSubject();
  const site = useSiteAsk(action);
  if (!site) return subjectOf(action);
  if (!site.name) return t("runs.pending.site.subject_pending", { site: site.host });
  return t("runs.pending.site.subject", { agent: site.name, site: site.host });
}
