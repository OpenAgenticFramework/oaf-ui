// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What the builders read from the undo log**: every change of a conversation, and the workflow a conversation
 * is about. Its own module so the agent builder reads the log without loading the workflow builder.
 */
import type { useApi } from "../../api/react";
import type { Conversation } from "./assistant";
import type { Change } from "./BuilderLog";

/** The undo log's pages are at most 200 (the kernel's page bound); the cap bounds the walk. */
const CHANGES_PAGE = 200;
const MAX_CHANGE_PAGES = 50;

/**
 * Every change of a conversation, newest first, all of `listAssistantChanges`' pages: the build's
 * `createWorkflow` is its oldest change, so on a long build it is on the last page, not the first.
 */
export async function listAllChanges(client: ReturnType<typeof useApi>, conversationId: string): Promise<Change[]> {
  const out: Change[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_CHANGE_PAGES; page++) {
    const { data, error } = await client.GET("/v1/assistant/changes", { params: { query: { conversation_id: conversationId, limit: CHANGES_PAGE, cursor } } });
    if (!data) throw error;
    out.push(...data.items);
    if (!data.next_cursor) break;
    cursor = data.next_cursor;
  }
  return out;
}

/** The workflow a conversation is about: its target, or the one its assistant created. */
export function workflowOf(conversation: Pick<Conversation, "target_id" | "mode">, changes: readonly Change[]): string | null {
  if (conversation.mode === "change_workflow" && conversation.target_id) return conversation.target_id;
  // Newest first: the oldest `createWorkflow` is the workflow this build started with.
  const created = [...changes].reverse().find((c) => c.operation_id === "createWorkflow" && c.target_kind === "workflow" && c.state !== "undone");
  return created?.target_id ?? conversation.target_id ?? null;
}
