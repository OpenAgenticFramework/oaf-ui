// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Runs** on the agent profile (phase 3 Task 7a): this agent's runs only (`listRuns?agent_id=`),
 * newest first, each opening the run view (phase 3 Task 5f). The table, its filters and its pager are
 * the runs screen's own (`RunsTable`), narrowed to the agent, so the two never disagree; a profile
 * with no runs yet says how one starts rather than showing an empty table.
 */
import { useT } from "../../i18n";
import { RunsTable } from "../m09/RunsList";
import type { Agent } from "./agents";
import { addCatalogue } from "../../i18n/lazy";
import agentTriggersWords from "../../i18n/lazy/agentTriggers.json";

addCatalogue(agentTriggersWords);

export function AgentRunsTab({ agent }: { agent: Pick<Agent, "id"> }) {
  const t = useT();
  return (
    <RunsTable
      agentId={agent.id}
      emptyState={
        <div className="grid gap-1 rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center" data-testid="agent-runs-empty">
          <h2 className="text-base font-semibold text-fg">{t("agents.entry.no_runs_title")}</h2>
          <p className="text-sm text-fg-muted">{t("agents.entry.no_runs_body")}</p>
        </div>
      }
    />
  );
}
