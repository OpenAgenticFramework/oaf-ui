// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent's MCP tool name**, mirrored from `oaf_kernel.naming.mcp_tool_name` (glue M12 section 2b,
 * P3S-19, plan Gap 9) so the profile shows the name `list_tools` will serve. The rule: a lower-case
 * ASCII slug of the name with `_` separators, at most 48 characters, then `_` and the last six hex
 * characters of the id. Letters outside ASCII fold to their base letter where Unicode has one, and a
 * slug that does not start with a letter is prefixed with `agent`.
 *
 * Its tests are the kernel's own cases (`tests/test_naming.py`), so the two cannot drift silently.
 */
export const MCP_TOOL_NAME_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
export const MCP_TOOL_SLUG_MAX = 48;
const ID = /^[a-z][a-z0-9]*_([0-9a-fA-F]{6,})$/;

function slug(name: string): string {
  const ascii = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  let s = ascii.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!/^[a-z]/.test(s)) s = `agent_${s}`.replace(/_+$/, "");
  return s.slice(0, MCP_TOOL_SLUG_MAX).replace(/_+$/, "");
}

/** The MCP tool name of agent `agentId` called `agentName`; `null` for an id without six hex characters. */
export function mcpToolName(agentName: string, agentId: string): string | null {
  const match = ID.exec(agentId);
  if (!match) return null;
  const name = `${slug(agentName)}_${match[1].slice(-6).toLowerCase()}`;
  return MCP_TOOL_NAME_PATTERN.test(name) ? name : null;
}
