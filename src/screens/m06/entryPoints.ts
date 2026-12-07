// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Shared pieces of the Triggers & API tab (phase 3 Task 7a): the trigger reads and writes, the
 * actions that gate them, and copying text.
 *
 * **Who may do what** is read from `listRoles` (a hint for hiding; M11 decides every call):
 * `trigger.read` to see the agent's triggers, `trigger.edit` to add, change, switch or delete one, and
 * `trigger.test` to fire a test. Adding one also needs **`agent.run`** on the agent: a trigger starts
 * the agent on its creator's behalf, and oaf-triggers asks for it at create (oaf-triggers#29).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { walkPages } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";

export type Trigger = components["schemas"]["Trigger"];
export type ScheduleSpec = components["schemas"]["ScheduleSpec"];

export const triggersKey = (agentId: string) => ["triggers", { agentId }] as const;

export function useAgentTriggers(agentId: string, enabled: boolean) {
  const client = useApi();
  return useQuery({
    queryKey: triggersKey(agentId),
    enabled,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/triggers", {
          params: { query: { target_kind: "agent", target_id: agentId, limit: 100, cursor } },
        });
        if (!data) throw error;
        return data;
      }),
  });
}

/** Puts a changed trigger into the list on screen (or takes a deleted one out). */
export function useStoreTrigger(agentId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    (trigger: Trigger | null, removedId?: string) =>
      queryClient.setQueryData<Trigger[]>(triggersKey(agentId), (old = []) => {
        if (trigger === null) return old.filter((t) => t.id !== removedId);
        const at = old.findIndex((t) => t.id === trigger.id);
        return at === -1 ? [...old, trigger] : old.map((t) => (t.id === trigger.id ? trigger : t));
      }),
    [queryClient, agentId],
  );
}

export interface EntryPermissions {
  read: boolean;
  /** `trigger.edit` and `agent.run`: add a trigger. */
  create: boolean;
  /** `trigger.edit`: change, switch, rotate or delete one. */
  edit: boolean;
  test: boolean;
}

export function useEntryPermissions(): EntryPermissions {
  const actions = useMyActions();
  return {
    read: actions.has("trigger.read"),
    create: actions.has("trigger.edit") && actions.has("agent.run"),
    edit: actions.has("trigger.edit"),
    test: actions.has("trigger.test"),
  };
}

/**
 * `TriggerCreate`'s limits at the values the service itself defaults them to (M11: 10 running, 60
 * starts a minute). Sent because the generated type makes a defaulted field required on the request.
 */
export const DEFAULT_LIMITS = { max_running: 10, max_starts_per_minute: 60 } as const;
/** `WebhookSpec`'s defaults (M11): a signature, an answer at once, 30 s. */
export const DEFAULT_WEBHOOK = { auth_mode: "signature", response_mode: "at_once", timeout_s: 30 } as const;

// Shared with the workflow webhook step (oaf-ui#129); they live in the design system now.
export { copyText, useCopy, useLatestRequest } from "../../ds/patterns/SecretOnce";
