// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent's avatar when the place knows only the agent's id** (a usage row, a connection's users, a
 * held run, a banner). The robot's seed and the uploaded picture come from the agent directory
 * (`directory.ts`, one cached `listAgents` read shared with the workflow steps); for an agent the person may not
 * read, `AgentRobotAvatar` finds the seed by id (`agentRobots.ts`), and while either is not in it shows its empty
 * tile, never the id's robot first. A place that holds the agent itself (its `avatar_seed` and `avatar_file_id`) uses
 * `AgentRobotAvatar` directly and reads nothing.
 *
 * Without an `ApiProvider` above (a gallery, a design-system test) the robot is drawn and nothing is read.
 */
import { useOptionalApiContext } from "../../api/react";
import type { ApiClient } from "../../api/client";
import { AgentRobotAvatar, type AgentAvatarSize } from "./AgentRobotAvatar";
import { useAgentDirectory } from "./directory";

export interface AgentAvatarByIdProps {
  agentId: string;
  size?: AgentAvatarSize;
  className?: string;
}

export function AgentAvatarById({ agentId, size = 20, className }: AgentAvatarByIdProps) {
  const api = useOptionalApiContext();
  if (!api) return <AgentRobotAvatar agentId={agentId} size={size} className={className} />;
  return <Pictured client={api.client} agentId={agentId} size={size} className={className} />;
}

function Pictured({ client, agentId, size, className }: { client: ApiClient; agentId: string; size: AgentAvatarSize; className?: string }) {
  const directory = useAgentDirectory(client);
  const entry = directory.data?.get(agentId);
  return <AgentRobotAvatar agentId={agentId} robotSeed={entry?.robotSeed} pictureFileId={entry?.pictureFileId} pending={directory.isPending} size={size} className={className} />;
}
