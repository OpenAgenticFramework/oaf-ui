// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent's MCP tool name** (Gaps 9): shown **only when the installation reports an MCP server**
 * (phase 5). oaf-api does not report one yet, so the tab passes `mcpServer={null}` and the row is not
 * drawn; the name itself always comes from the kernel's rule, mirrored in `mcpToolName`.
 */
import { useT } from "../../i18n";
import type { Agent } from "./agents";
import { mcpToolName } from "./mcpToolName";
import { addCatalogue } from "../../i18n/lazy";
import agentTriggersWords from "../../i18n/lazy/agentTriggers.json";

addCatalogue(agentTriggersWords);

export function McpNameRow({ agent, mcpServer }: { agent: Pick<Agent, "id" | "name">; mcpServer: string | null }) {
  const t = useT();
  const name = mcpToolName(agent.name, agent.id);
  if (mcpServer === null || name === null) return null;
  return (
    <p className="text-sm" data-testid="mcp-name">
      <span className="text-fg-muted">{t("agents.entry.mcp_name")}: </span>
      <code className="font-mono text-xs">{name}</code>
    </p>
  );
}
