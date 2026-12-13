// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The four addresses of export and import, **and nothing else** (oaf-ui#73).
 *
 * Its own module because `App.tsx` routes on them and `App.tsx` is the entry script: an import of
 * `portability.ts` for four strings would pull the words, the reads and `react-query`'s
 * `queryOptions` into the first load, which had about a kilobyte of its 300 KB budget left when this
 * was written. `portability.ts` re-exports these, so a screen still has one place to import from.
 */

/** Which list a screen was opened from: it decides where "back" goes and which section leads. */
export type Area = "agents" | "workflows";

export const AGENT_EXPORT_PATH = "/agents/export";
export const AGENT_IMPORT_PATH = "/agents/import";
export const WORKFLOW_EXPORT_PATH = "/workflows/export";
export const WORKFLOW_IMPORT_PATH = "/workflows/import";

export const exportPath = (area: Area): string => (area === "agents" ? AGENT_EXPORT_PATH : WORKFLOW_EXPORT_PATH);
export const importPath = (area: Area): string => (area === "agents" ? AGENT_IMPORT_PATH : WORKFLOW_IMPORT_PATH);
export const listPath = (area: Area): string => (area === "agents" ? "/agents" : "/workflows");

/** The Export action on one agent's page, and on one workflow's: its own list, already ticked. */
export const exportOneAgentPath = (agentId: string): string => `${AGENT_EXPORT_PATH}/${encodeURIComponent(agentId)}`;
export const exportOneWorkflowPath = (workflowId: string): string => `${WORKFLOW_EXPORT_PATH}/${encodeURIComponent(workflowId)}`;
