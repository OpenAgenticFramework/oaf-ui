// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Gives every signed-in screen the viewer's technical level from their onboarding profile (M15
 * rule 3: "later screens read `technical_level`").
 *
 * **It never holds a screen up.** The profile is read without suspending, so the page draws at once
 * in the non-technical view and switches if the profile says otherwise; a profile that cannot be
 * read (a refusal, the network) leaves the non-technical view, which hides raw detail rather than
 * showing it to somebody who did not ask for it. The read shares Home's cache key, so the wizard's
 * own reads keep it current.
 */
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useApi } from "../../api/react";
import { TechnicalLevelContext, technicalLevelOf } from "../../ds/technicalLevel";
import { PROFILE_KEY } from "./assistant";

export function TechnicalLevelProvider({ children }: { children: ReactNode }) {
  const client = useApi();
  const profile = useQuery({
    queryKey: PROFILE_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/assistant/profile");
      if (!data) throw error;
      return data;
    },
    retry: false,
  });
  return <TechnicalLevelContext.Provider value={technicalLevelOf(profile.data?.technical_level)}>{children}</TechnicalLevelContext.Provider>;
}
