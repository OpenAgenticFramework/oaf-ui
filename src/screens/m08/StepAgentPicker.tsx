// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent step's agent, by name** (workflow-2): the `AgentPicker` over the agents the person may read,
 * from the shared agent directory (`ds/avatar/directory.ts`, the same read that names the step on the
 * canvas). A choice writes the agent's id to `agent_id`, as before; a saved id the list does not hold
 * is kept and shown as not found, like `StepToolPicker.tsx` keeps a tool it does not list.
 *
 * When the list cannot be read, or the saved value is not an id at all, the field stays the text box it
 * was (`fallback`), so nothing is out of reach. A failed re-read keeps the list already read: the
 * fallback is for a list never read, not for a copy that is still good (review 314b P3-1).
 */
import type { ReactNode } from "react";
import { useApi } from "../../api/react";
import { useAgentDirectory } from "../../ds/avatar/directory";
import { AgentPicker, type AgentChoice } from "../../ds/patterns/AgentPicker";
import { useT } from "../../i18n";

addCatalogue(workflowsScreenWords);
import { addCatalogue } from "../../i18n/lazy";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";

export function StepAgentPicker({ value, editable, onCommit, fallback }: { value: unknown; editable: boolean; onCommit(id: string): void; fallback: ReactNode }) {
  const t = useT();
  // Read again whenever the step's panel shows it: publishing, a new agent or a deletion changes the choices (review 314 P2-1).
  const directory = useAgentDirectory(useApi(), true, true);
  if ((directory.isError && !directory.data) || (value !== undefined && typeof value !== "string")) return <>{fallback}</>;
  const agents: AgentChoice[] | undefined = directory.data
    ? [...directory.data].map(([id, entry]) => ({ id, name: entry.name, robotSeed: entry.robotSeed, pictureFileId: entry.pictureFileId, published: entry.published, version: entry.version }))
    : undefined;
  return <AgentPicker label={t("workflows.setting.agent_id")} value={value} agents={agents} disabled={!editable} onChange={onCommit} />;
}
