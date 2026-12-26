// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the first-run screens share: the status every one of them reads, and recording a step.
 *
 * **The wizard keeps no step state of its own.** Which step is current is derived from
 * `getSetupStatus` on every render, so a reload, a restart of the API, or a second tab all land on
 * the same step — the one the server says is first unfinished (Review Focus 4). Anything remembered
 * here instead would be a second source of truth, and the one that survives a reload is the server's.
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { useApi } from "../../api/react";
import type { ApiErrorBody } from "../../api/errors";
import type { components } from "../../api/schema";

export type SetupStatus = components["schemas"]["SetupStatus"];
export type StepState = components["schemas"]["StepStatus"]["state"];

export const SETUP_KEY = ["setup"] as const;

/**
 * The steps the wizard itself drives, in order, and the one it ends on.
 *
 * Step 1 (the services are up) is the server's own, recorded by `first-boot` before anybody opens
 * this page. **Step 6 (the runner check) is here from phase 2 on** (oaf-api#384): `finishSetup`
 * now requires steps 1–4 and 6 `done` and step 5 `done` or `skipped`, so a wizard that offered the
 * finish before the check had passed would offer one the server refuses `setup.step_incomplete`.
 *
 * Step 6 is also the one step **no button records**: `runRunnerCheck` writes it from the latest
 * check, so `completeSetupStep(6, "done")` is refused while it is pending and writes nothing once
 * it has passed (M17 section 3).
 */
export const WIZARD_STEPS = [2, 3, 4, 5, 6] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

/** Every step in the order the wizard lists them, with the name its catalogue key uses. */
export const STEP_NAMES = {
  1: "services",
  2: "admin",
  3: "master_key",
  4: "provider",
  5: "sign_in",
  6: "runner",
  7: "home",
} as const;

/** Where the wizard is: a step it drives, or `finish` once every required step is settled. */
export type Place = WizardStep | "finish";

/**
 * The first step the server does not report settled. Anything other than `done` or `skipped` is
 * unsettled — not only `pending` — so a state this screen does not know about stops the wizard on
 * that step rather than skipping it and offering a finish the server would refuse.
 */
export function placeOf(status: SetupStatus): Place {
  const states = stateByStep(status);
  return WIZARD_STEPS.find((step) => states[step] !== "done" && states[step] !== "skipped") ?? "finish";
}

export function stateByStep(status: SetupStatus): Record<number, StepState> {
  const out: Record<number, StepState> = {};
  for (const { step, state } of status.steps) out[step] = state;
  return out;
}

/**
 * Whether a refusal of `finishSetup` means the wizard's picture of the steps is out of date:
 * `setup.step_incomplete`, or any refusal whose details name step 6. The service names no step in
 * its details today, so the code is what decides; a step named in the details is read as well, so a
 * service that starts naming it is still understood.
 */
export function refusalNamesRunnerStep(refusal: ApiErrorBody): boolean {
  if (refusal.error.code === "setup.step_incomplete") return true;
  return Object.values(refusal.error.details ?? {}).some((value) => value === 6 || (Array.isArray(value) && value.includes(6)));
}

/** The catalogue key for a place's name; `finish` is step 7, landing on Home. */
export function stepNameKey(place: Place): string {
  return `setup.step.${place === "finish" ? STEP_NAMES[7] : STEP_NAMES[place]}`;
}

/**
 * The setup link's token, held **in memory only** once it has been read. The one exception is the
 * moment of the page's own reload (`keepSetupTokenForReload`).
 *
 * `undefined` until a token has been read. Module state rather than component state so that
 * StrictMode's second render, a remount after a failed status read, or the boot gate in `App` all
 * see the one value read the first time — the address bar no longer has it to read again.
 *
 * **Only a token is held, never its absence.** A page opened without one tells the operator to fetch
 * the link, and the likeliest next thing is pasting it into the same tab: only the fragment changes,
 * so the page does not reload, and a held `null` would leave the live token in the bar while the
 * page still said it was missing. So an absent token is looked for again on every call.
 */
let heldToken: string | undefined;

const RELOAD_TOKEN_KEY = "oaf.setup-token-for-reload";

/**
 * Hands the held token to the page that replaces this one, for `lazyRoute`'s reload after the wizard's
 * file failed to load: the token has left the address by then, so the reload would lose the link.
 * Called right before that reload and at no other time. `sessionStorage` is this tab's only, and
 * `takeSetupToken` removes the entry as it reads it.
 */
export function keepSetupTokenForReload(): void {
  if (heldToken !== undefined) window.sessionStorage.setItem(RELOAD_TOKEN_KEY, heldToken);
}

/** The token kept across a reload, removed as it is read. Blocked storage kept none. */
function takeKeptToken(): string | null {
  try {
    const kept = window.sessionStorage.getItem(RELOAD_TOKEN_KEY);
    window.sessionStorage.removeItem(RELOAD_TOKEN_KEY);
    return kept;
  } catch {
    return null;
  }
}

/**
 * Reads the setup link's token **and takes it out of the address bar in the same step**, before any
 * network call and before any branch of the wizard is drawn (rule 2). Every path through `/setup`
 * calls this first — the status read failing, a session already existing, a later step being
 * current — so none of them leaves a live, pre-admin token in the bar or the session history.
 *
 * The fragment is where the printed link carries it; the query string is read too, for the same
 * reason `useLinkToken` reads it, and is scrubbed with it.
 */
/**
 * The token in the address's fragment. `oaf-admin` prints the link as `<ui_origin>/setup#<token>`
 * (M17 section 7), so a bare fragment is the token; `#token=<token>` is read too.
 */
function tokenInFragment(hash: string): string | null {
  const raw = hash.replace(/^#/, "");
  if (raw === "") return null;
  if (!raw.includes("=")) return decodeURIComponent(raw);
  return new URLSearchParams(raw).get("token");
}

export function takeSetupToken(): string | null {
  if (heldToken !== undefined) return heldToken;
  // Always taken, so it never outlives this read; a link in the address is newer and wins.
  const kept = takeKeptToken();
  const read = tokenInFragment(window.location.hash) ?? new URLSearchParams(window.location.search).get("token") ?? kept;
  if (read === null) return null;
  heldToken = read;
  window.history.replaceState(null, "", window.location.pathname);
  return heldToken;
}

/**
 * Forgets the held token: once the first admin exists it opens nothing, and a test that opens a
 * fresh `/setup` must not inherit the previous one's link.
 */
export function forgetSetupToken(): void {
  heldToken = undefined;
}

/** `getSetupStatus`: no credential, and it names no user and no workspace. */
export function useSetupStatus(): SetupStatus {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: SETUP_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/setup");
      if (!data) throw error;
      return data;
    },
  }).data;
}

/**
 * Records a step as `done` or `skipped` and puts the answer in the cache, so the wizard moves on
 * from what the **server** now says rather than from what this screen just did.
 *
 * It throws the refusal: a step whose own work is not finished is `setup.step_incomplete`, and that
 * is the screen's to show rather than to swallow — a button that silently did nothing would be the
 * worst of the three outcomes.
 */
export function useCompleteStep(): (step: number, state: "done" | "skipped") => Promise<void> {
  const client = useApi();
  const queryClient = useQueryClient();
  return useCallback(
    async (step, state) => {
      const { data, error } = await client.POST("/v1/setup/steps/{step}", {
        params: { path: { step } },
        body: { state },
      });
      if (!data) throw error;
      queryClient.setQueryData(SETUP_KEY, data);
    },
    [client, queryClient],
  );
}
