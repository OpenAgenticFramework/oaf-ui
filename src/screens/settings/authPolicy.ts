// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace's sign-in policy (`getTenantAuthPolicy` / `updateTenantAuthPolicy`, oaf-ui#56):
 * today, whether every member must use two-factor verification.
 *
 * **One read, shared**, under one query key, by the workspace setting and by the account screen —
 * which asks it to say *why* two-factor cannot be removed instead of waiting for the refusal.
 *
 * **The read is allowed to fail and the caller carries on.** Only the owner may change the policy,
 * and the document does not say who may read it, so a role that cannot is a possibility this cannot
 * rule out. A screen that treated a failed read as "two-factor is not required" would state
 * something it does not know, so each caller says what it does with `undefined` instead.
 *
 * Reached only from lazily loaded screens, so neither this nor its words are in the first load.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import type { components } from "../../api/schema";

export type AuthPolicy = components["schemas"]["AuthPolicy"];

export const AUTH_POLICY_KEY = ["tenant", "auth-policy"] as const;

/** The policy, re-read whenever a screen that shows it mounts. `undefined` until (or unless) it answers. */
export function useAuthPolicy() {
  const client = useApi();
  return useQuery({
    queryKey: AUTH_POLICY_KEY,
    refetchOnMount: "always",
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/tenant/auth-policy", { signal });
      if (!data) throw error;
      return data;
    },
  });
}

/**
 * `updateTenantAuthPolicy`, storing the answer as the shared read so every screen follows it.
 *
 * The answer is stored and then the read is invalidated, as the assistant setting does: what the
 * server holds is what stays on screen, whichever order the answers come back in.
 */
export function useSetRequireTwoFactor() {
  const client = useApi();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (on: boolean) => {
      await queryClient.cancelQueries({ queryKey: AUTH_POLICY_KEY });
      const { data, error } = await client.PUT("/v1/tenant/auth-policy", { body: { require_two_factor: on } });
      if (!data) throw error;
      await queryClient.cancelQueries({ queryKey: AUTH_POLICY_KEY });
      queryClient.setQueryData(AUTH_POLICY_KEY, data);
      return data;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: AUTH_POLICY_KEY }),
  });
  const set = async (on: boolean): Promise<boolean> => {
    try {
      await mutation.mutateAsync(on);
      return true;
    } catch {
      return false;
    }
  };
  const error: ApiErrorBody | null = mutation.isError ? asErrorBody(mutation.error) : null;
  return { set, busy: mutation.isPending, error };
}
