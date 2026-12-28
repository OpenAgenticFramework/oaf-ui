// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Who started each run on the runs list** (the DevOps view): the credential or person behind a row.
 *
 * `listRuns` says it on each row (`RunSummary.started_by`, an `Actor`, oaf-api#141), so the list reads
 * nothing more per run. A row without it (an oaf-api older than that change) shows a dash.
 *
 * What an actor is called, from what the person may already read: a user by the workspace's members
 * (`listMembers`, one cached read, refused to some roles: then "A member"), an API key by its name
 * (`listApiKeys`, one cached read, only when a row on the page needs it; refused or not listed: just
 * "API key"). Never a read per actor.
 */
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import type { RunSummary } from "../../api/runs";
import type { components } from "../../api/schema";
import { useT } from "../../i18n";
import { useMemberNames } from "../m06/catalogue";
import { Link } from "../../shell/router";
import { Skeleton } from "../../ds/patterns/Loading";

export type Actor = components["schemas"]["Actor"];

/** Who started a run, or `null` when the row does not say (a dash). */
export type Starter = Actor | null;

/** The row's starter. The contract makes it required; an older oaf-api leaves it out, read as not known. */
export function starterOf(run: Pick<RunSummary, "started_by">): Starter {
  return (run.started_by as Actor | undefined) ?? null;
}

/** The names of API keys, by id: one cached read, only `enabled` when a row needs one. */
export function useApiKeyNames(enabled: boolean): ReadonlyMap<string, string> | undefined {
  return useApiKeyNamesRead(enabled).names;
}

/** `useApiKeyNames`, and whether the names are still being read. */
function useApiKeyNamesRead(enabled: boolean): { names: ReadonlyMap<string, string> | undefined; reading: boolean } {
  const client = useApi();
  const query = useQuery({
    queryKey: ["api-key-names"],
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/api-keys");
      if (!data) throw error;
      return new Map(data.items.map((key) => [key.api_key_id, key.name] as const));
    },
  });
  // A re-read refused (the role changed) hides the names read before: only what the person may read now shows.
  return { names: query.isError ? undefined : query.data, reading: enabled && query.isPending };
}

/** The words for an actor kind, as `runs.list_v1.who.<kind>`; a kind this build does not know shows as sent. */
const KINDS: ReadonlySet<string> = new Set(["user", "api_key", "run", "publisher", "system", "assistant", "job"]);

/** What a list's cells need to name actors, read once for the page. */
export function useActorNames(actors: readonly Starter[]) {
  const memberNames = useMemberNames(actors.some((a) => a?.kind === "user"));
  // As for API keys: names read before a refused re-read are not shown.
  const members = memberNames.isError ? undefined : memberNames.data;
  const keys = useApiKeyNamesRead(actors.some((a) => a?.kind === "api_key"));
  // While a name is still being read its cell shows a placeholder, not the kind it would replace (F-024).
  return { members, keys: keys.names, readingMembers: memberNames.isPending && actors.some((a) => a?.kind === "user"), readingKeys: keys.reading };
}

export type ActorNames = ReturnType<typeof useActorNames>;

/**
 * An actor in the row's cell: its name on the first line when there is one (a member, an API key), the
 * kind under it; with no name, the kind alone. Another run is a link to it. No starter is a dash.
 */
export function StartedBy({ starter, names }: { starter: Starter; names: ActorNames }) {
  const t = useT();
  if (!starter) {
    return (
      <span data-testid="run-started-by" data-state="unknown">
        <span aria-hidden="true" className="text-fg-muted">
          —
        </span>
        <span className="sr-only">{t("runs.list_v1.who.unknown")}</span>
      </span>
    );
  }
  const kind = KINDS.has(starter.kind) ? t(`runs.list_v1.who.${starter.kind}`) : starter.kind;
  const name = starter.kind === "user" ? names.members?.get(starter.id) : starter.kind === "api_key" ? names.keys?.get(starter.id) : undefined;
  // The name is on its way: a neutral placeholder the width of a name (loading A), and the words for a
  // screen reader, so it never reads as a dash or as the kind it is about to become.
  if (name === undefined && ((starter.kind === "user" && names.readingMembers) || (starter.kind === "api_key" && names.readingKeys))) {
    return (
      <span data-testid="run-started-by" data-kind={starter.kind} data-state="reading" className="grid">
        <Skeleton className="h-3 w-24" />
        <span className="sr-only">{t("runs.list_v1.who.reading")}</span>
      </span>
    );
  }
  if (starter.kind === "run") {
    return (
      <span data-testid="run-started-by" data-kind="run" className="grid">
        <Link href={`/runs/${encodeURIComponent(starter.id)}`} className="hit-target w-fit whitespace-nowrap text-accent underline-offset-4 hover:underline">
          {kind}
          {/* Every row's link reads "Another run": the run's id tells them apart in a list of links. */}
          <span className="sr-only">{t("runs.list_v1.who.run_id", { id: starter.id })}</span>
        </Link>
      </span>
    );
  }
  return (
    <span data-testid="run-started-by" data-kind={starter.kind} className="grid">
      <span className="max-w-48 truncate text-fg whitespace-nowrap max-tablet:max-w-full" title={name}>
        {name ?? kind}
      </span>
      {name && <span className="whitespace-nowrap text-caption text-fg-muted">{starter.kind === "user" ? t("runs.list_v1.who.user_named") : kind}</span>}
    </span>
  );
}
