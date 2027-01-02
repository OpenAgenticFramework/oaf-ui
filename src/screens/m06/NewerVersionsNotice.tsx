// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **"A newer version exists"** (design 6.6, `getAgentNewerVersions`): every child agent this agent
 * pins at an older published version than the child's current one. Reported, never applied: a pin
 * moves only when somebody publishes this agent again.
 *
 * Nothing is shown while there is nothing newer, and a refused read shows nothing either — this is a
 * hint beside the profile, not something the profile depends on.
 */
import { useQuery } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { useApi } from "../../api/react";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { Link } from "../../shell/router";

addCatalogue(agentsScreenWords);

export const newerVersionsKey = (agentId: string) => ["agent-newer-versions", agentId] as const;

export function NewerVersionsNotice({ agentId }: { agentId: string }) {
  const t = useT();
  const client = useApi();
  const newer = useQuery({
    queryKey: newerVersionsKey(agentId),
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/agents/{agent_id}/newer-versions", { params: { path: { agent_id: agentId } } });
      if (!data) throw error;
      return data.child_agents;
    },
  });
  const rows = newer.data ?? [];
  if (rows.length === 0) return null;
  return (
    <section role="status" aria-label={t("agents.profile.newer_title")} className="grid gap-2 rounded-lg border border-border bg-surface-muted p-4 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <Info aria-hidden className="size-4" />
        {t("agents.profile.newer_title")}
      </p>
      <ul className="grid gap-1">
        {rows.map((row) => (
          <li key={row.agent_id}>
            <Link href={`/agents/${encodeURIComponent(row.agent_id)}`} className="text-accent underline-offset-4 hover:underline">
              {row.agent_id}
            </Link>{" "}
            {t("agents.profile.newer_row", { pinned: row.pinned, newer: row.newer })}
          </li>
        ))}
      </ul>
      <p className="text-fg-muted">{t("agents.profile.newer_hint")}</p>
    </section>
  );
}
