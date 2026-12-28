// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow's agent step, as the canvas draws it**: the agent's avatar in the step's icon tile and
 * the agent's name beside the kind ("Agent · Web researcher"). The step keeps only the agent's id
 * (`settings.agent_id` of `agent.published`), so the name and the uploaded picture come from `listAgents` (`directory.ts`):
 * an agent the person may not read, or a list not yet in, leaves the kind alone, and the robot (drawn
 * from the id alone) still tells the steps apart. The id-only robot is also what shows without an
 * `ApiProvider` above (a gallery, a design-system test).
 */
import type { ReactNode } from "react";
import { useOptionalApiContext } from "../../api/react";
import type { ApiClient } from "../../api/client";
import { useT } from "../../i18n";
import { AgentRobotAvatar } from "./AgentRobotAvatar";
import { useAgentDirectory, useAgentEntry } from "./directory";

/** The kind whose steps run a published agent, and the setting that names it. */
export const AGENT_STEP_KIND = "agent.published";

/** The agent a step runs, when it is a published-agent step with an id; else `null`. */
export function agentStepId(node: { kind: { slug: string }; settings: Record<string, unknown> }): string | null {
  if (node.kind.slug !== AGENT_STEP_KIND) return null;
  const id = node.settings.agent_id;
  return typeof id === "string" && id !== "" ? id : null;
}

/** The step's icon tile: the agent's avatar (its uploaded picture from the directory, else its robot), at the tile's own 32 px. */
export function AgentStepAvatar({ agentId }: { agentId: string }) {
  const api = useOptionalApiContext();
  if (!api) return <AgentRobotAvatar agentId={agentId} size={32} />;
  return <PicturedStep client={api.client} agentId={agentId} />;
}

function PicturedStep({ client, agentId }: { client: ApiClient; agentId: string }) {
  const entry = useAgentEntry(client, agentId);
  return <AgentRobotAvatar agentId={agentId} pictureFileId={entry?.pictureFileId} size={32} />;
}

/**
 * The kind line with the agent's name once known: `kindLabel` alone until then. Once the list is in
 * and the agent is not in it (deleted, or not the person's to read), it says so in the warning tone:
 * "Agent · not found". A failed read leaves the kind alone.
 */
export function AgentStepKind({ agentId, kindLabel }: { agentId: string; kindLabel: string }): ReactNode {
  const api = useOptionalApiContext();
  if (!api) return kindLabel;
  return <NamedKind client={api.client} agentId={agentId} kindLabel={kindLabel} />;
}

function NamedKind({ client, agentId, kindLabel }: { client: ApiClient; agentId: string; kindLabel: string }) {
  const t = useT();
  const directory = useAgentDirectory(client);
  const name = directory.data?.get(agentId)?.name;
  if (name) return t("canvas.agent_step_kind", { kind: kindLabel, name });
  if (directory.data) return <span className="text-warning">{t("canvas.agent_step_missing", { kind: kindLabel })}</span>;
  return kindLabel;
}

/** A published-agent step with no agent yet: "Agent · choose one", in the warning tone. */
export function AgentStepUnchosen({ kindLabel }: { kindLabel: string }) {
  const t = useT();
  return <span className="text-warning">{t("canvas.agent_step_choose", { kind: kindLabel })}</span>;
}
