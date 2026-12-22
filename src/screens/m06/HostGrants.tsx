// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The sites an agent was allowed from a run** (oaf-ui#222, OpenAgenticFramework#55, M06
 * `listAgentHostGrants` / `revokeAgentHostGrant`): beside the sites listed on the agent, the ones a
 * person allowed with **Always for this agent** on a site card. Each says where it came from, "allowed
 * from run X by Ana on 17 Dec 2026", the run linked and the person by name (`useMemberNames`; the id when the name cannot be read).
 *
 * - **Not part of the draft.** A grant belongs to the agent, not to a version, so it is shown on a
 *   draft and on a published agent alike, and removed at once rather than saved with the draft.
 * - **Removed by people who may edit the agent** (`agent.edit`); everyone else sees the list only.
 * - **Nothing at all when there is none**, so an agent nobody allowed anything adds no empty heading.
 *   A list that could not be read says so, since an empty list would read as "none".
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { useMemberNames } from "./catalogue";
import { agentAllowed } from "./allowedActions";
import type { Agent } from "./agents";

export type HostGrant = components["schemas"]["HostGrant"];

export const hostGrantsKey = (agentId: string) => ["agent-host-grants", agentId] as const;

/** Where the run's link goes inside the translated sentence: split around a marker no word holds. */
const RUN_MARK = "\u0000run\u0000";

/** `allowedActions`: the agent's `getAgent` answer (oaf-api#160); without it, the role decides. */
export function HostGrants({ agentId, allowedActions }: { agentId: string; allowedActions?: Agent["allowed_actions"] }) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const mayEdit = agentAllowed({ allowed_actions: allowedActions }, useMyActions()).edit;
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [removed, setRemoved] = useState<string | null>(null);
  const grants = useQuery({
    queryKey: hostGrantsKey(agentId),
    queryFn: async () => {
      const { data, error: refused } = await client.GET("/v1/agents/{agent_id}/host-grants", { params: { path: { agent_id: agentId } } });
      if (!data) throw refused;
      return data.items;
    },
  });

  const remove = async (host: string) => {
    if (busy) return;
    setBusy(host);
    setError(null);
    setRemoved(null);
    try {
      const { error: refused, response } = await client.DELETE("/v1/agents/{agent_id}/host-grants/{host}", { params: { path: { agent_id: agentId, host } } });
      if (!response.ok) throw refused;
      queryClient.setQueryData<HostGrant[]>(hostGrantsKey(agentId), (rows) => rows?.filter((g) => g.host !== host));
      setRemoved(host);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(null);
      void queryClient.invalidateQueries({ queryKey: hostGrantsKey(agentId) });
    }
  };

  if (grants.isError) return <ApiErrorMessage error={asErrorBody(grants.error)} />;
  const rows = grants.data ?? [];
  if (rows.length === 0 && removed === null) return null;

  return (
    <div className="grid gap-2" data-testid="host-grants">
      <p id={`${id}-title`} className="text-sm font-medium">
        {t("agents.profile.host_grants")}
      </p>
      <p className="text-sm text-fg-muted">{t("agents.profile.host_grants_hint")}</p>
      {rows.length > 0 && (
        <ul className="grid gap-1" aria-labelledby={`${id}-title`}>
          {rows.map((grant) => (
            <GrantRow key={grant.host} grant={grant} mayEdit={mayEdit} busy={busy} onRemove={() => void remove(grant.host)} />
          ))}
        </ul>
      )}
      {error && <ApiErrorMessage error={error} />}
      {/* Mounted always, filled once a site is removed: a success, its check drawn (feedback states). */}
      <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success" data-testid="host-grant-removed">
        {removed !== null && (
          <>
            <DrawIcon icon={CircleCheck} className="size-4" />
            {t("agents.profile.host_grant_removed", { host: removed })}
          </>
        )}
      </p>
    </div>
  );
}

function GrantRow({ grant, mayEdit, busy, onRemove }: { grant: HostGrant; mayEdit: boolean; busy: string | null; onRemove(): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  const names = useMemberNames(true);
  const person = (grant.granted_by.kind === "user" ? names.data?.get(grant.granted_by.id) : undefined) ?? grant.granted_by.id;
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(new Date(grant.granted_at));
  const [before, after = ""] = t("agents.profile.host_grant_from", { run: RUN_MARK, person, date }).split(RUN_MARK);
  return (
    <li className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1" data-testid="host-grant" data-host={grant.host}>
      <span className="grid min-w-0 gap-stack-xs">
        <span className="font-mono text-xs break-all">{grant.host}</span>
        <span className="text-xs text-fg-muted">
          {before}
          <Link href={`/runs/${encodeURIComponent(grant.from_run_id)}`} className="font-mono text-accent underline underline-offset-4">
            {grant.from_run_id}
          </Link>
          {after}
        </span>
      </span>
      {mayEdit && (
        // The one being removed is busy (the activity tint, its spinner in the bin's place); the others wait.
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("agents.profile.host_grant_remove", { host: grant.host })}
          onClick={onRemove}
          busy={busy === grant.host}
          disabled={busy !== null && busy !== grant.host}
        >
          {busy !== grant.host && <Trash2 aria-hidden />}
        </Button>
      )}
    </li>
  );
}
