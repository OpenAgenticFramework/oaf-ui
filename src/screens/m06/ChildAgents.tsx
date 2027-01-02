// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Agents it uses as tools** (`child_agents`, oaf-ui#58): the agents this one may hand a piece of
 * work to.
 *
 * A **draft names ids**; publish pins each one at its live version, which is why only a published
 * agent can be chosen (`usePublishedAgents`) and why a published version shows the version it
 * pinned. The newer-versions notice beside this section is how a pin that has fallen behind is seen.
 *
 * A chosen agent the picker cannot name is still listed: what the agent is set to is exactly what
 * somebody reviewing it needs to see, and an id with no row could not be removed. Its name and picture
 * come from the agent directory (every agent the person may read, published or not). An agent the
 * person may not read keeps its row with its robot and "An agent you can't see", never its id, and no
 * link to a page that would refuse; while the directory is read, its name is left empty. Every row and
 * option starts with the agent's avatar.
 */
import { Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { AgentRobotAvatar, useAgentDirectory } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { Link } from "../../shell/router";
import { usePublishedAgents } from "./catalogue";
import { MAX_CHILD_AGENTS } from "./draft";
import type { FrozenAgent } from "./profile";

addCatalogue(agentsScreenWords);

export function ChildAgents({
  agentId,
  chosen,
  frozen,
  editable,
  onChange,
}: {
  agentId: string;
  chosen: string[];
  /** The version's own list, with the version each child was pinned at; absent on a draft. */
  frozen: FrozenAgent["child_agents"] | undefined;
  editable: boolean;
  onChange(ids: string[]): void;
}) {
  const t = useT();
  const id = useId();
  // Only read while the draft is on screen: a published version carries its own pinned list.
  const agents = usePublishedAgents(frozen === undefined);
  const [adding, setAdding] = useState("");
  const directoryRead = useAgentDirectory(useApi());
  const directory = directoryRead.data;
  const known = new Map((agents.data ?? []).map((agent) => [agent.id, { name: agent.name, robotSeed: agent.avatar_seed ?? null, pictureFileId: agent.avatar_file_id ?? null }]));
  const available = (agents.data ?? []).filter((agent) => agent.id !== agentId && !chosen.includes(agent.id));
  const row = (id: string, version: number | null) => {
    const entry = known.get(id) ?? directory?.get(id);
    const name = entry?.name ?? (directoryRead.isPending ? "" : t("runs.trace.agent_unnamed"));
    // Neither list in yet: the empty tile, so the robot never changes in front of the person.
    const pending = entry === undefined && (directoryRead.isPending || (frozen === undefined && agents.isPending));
    return { id, name, readable: entry !== undefined, robotSeed: entry?.robotSeed ?? null, pictureFileId: entry?.pictureFileId ?? null, pending, version };
  };
  const rows = frozen ? frozen.map((child) => row(child.agent_id, child.version)) : chosen.map((childId) => row(childId, null));

  return (
    <section aria-labelledby={`${id}-children`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 id={`${id}-children`} className="text-base font-semibold">
        {t("agents.profile.child_agents")}
      </h2>
      {!frozen && <p className="text-sm text-fg-muted">{t("agents.profile.child_agents_hint")}</p>}
      {agents.isError && <ApiErrorMessage error={asErrorBody(agents.error)} />}
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("agents.profile.child_none")}</p>
      ) : (
        <ul className="grid gap-2 text-sm" aria-label={t("agents.profile.child_agents")}>
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border p-3" data-testid="child-agent">
              <AgentRobotAvatar agentId={row.id} robotSeed={row.robotSeed} pictureFileId={row.pictureFileId} pending={row.pending} size={20} />
              {row.readable ? (
                <Link href={`/agents/${encodeURIComponent(row.id)}`} className="text-accent underline-offset-4 hover:underline">
                  {row.name}
                </Link>
              ) : (
                <span className="text-fg-muted" data-testid="child-agent-unnamed">
                  {row.name}
                </span>
              )}
              {row.version !== null && <span className="text-fg-muted">{t("agents.profile.pinned_version", { version: row.version })}</span>}
              {editable && !frozen && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  aria-label={t("agents.profile.child_remove", { name: row.name })}
                  onClick={() => onChange(chosen.filter((held) => held !== row.id))}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && !frozen && (
        <div className="grid gap-stack-sm sm:max-w-sm">
          <label htmlFor={`${id}-add`} className="text-sm font-medium">
            {t("agents.profile.child_add")}
          </label>
          {chosen.length >= MAX_CHILD_AGENTS ? (
            <p className="text-sm text-fg-muted">{t("agents.profile.child_full", { max: MAX_CHILD_AGENTS })}</p>
          ) : (
            <Select
              value={adding}
              disabled={available.length === 0}
              onValueChange={(childId) => {
                setAdding("");
                onChange([...chosen, childId]);
              }}
            >
              <SelectTrigger id={`${id}-add`}>
                <SelectValue placeholder={available.length === 0 ? t("agents.profile.child_no_more") : t("ds.select.placeholder")} />
              </SelectTrigger>
              <SelectContent>
                {available.map((agent) => (
                  <SelectItem key={agent.id} value={agent.id} textValue={agent.name}>
                    <span className="flex items-center gap-2">
                      <AgentRobotAvatar agentId={agent.id} robotSeed={agent.avatar_seed} pictureFileId={agent.avatar_file_id} size={20} />
                      {agent.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      )}
    </section>
  );
}
