// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Who started each run on the runs list** (the DevOps view): the credential or person behind a row.
 *
 * `RunSummary` does not say it. `getRun` does (`started_by`, an `Actor`), so the list reads it **once
 * per run on the page on screen**, never for a run that is not shown:
 *
 * - at most {@link STARTER_PARALLEL} reads go at once, however long the page: the rest wait their
 *   turn, and a read whose row has left the screen before its turn (a page gone on from) is never made;
 * - each answer is cached by run id while the list is open and for 30 minutes after: who started a run
 *   never changes, so going back to a page, or filtering and coming back, costs nothing. A run the person
 *   may not read, or that is gone, is an answer too (no starter, a dash), so it is not asked again either;
 * - until a run's answer is in, and when it cannot be had, the cell is a dash: nothing moves.
 *
 * What an actor is called, from what the person may already read: a user by the workspace's members
 * (`listMembers`, one cached read, refused to some roles: then "A member"), an API key by its name
 * (`listApiKeys`, one cached read, only when a row on the page needs it; refused or not listed: just
 * "API key"). Never a read per actor.
 */
import { useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { ApiClient } from "../../api/client";
import { useApi } from "../../api/react";
import { isUnavailable } from "../shared/DefinitionUnavailable";
import type { components } from "../../api/schema";
import { useT } from "../../i18n";
import { useMemberNames } from "../m06/catalogue";
import { Link } from "../../shell/router";

export type Actor = components["schemas"]["Actor"];

/** How many `getRun` reads of a page are in flight at once. */
export const STARTER_PARALLEL = 4;

export const STARTER_KEY = "run-starter";

/** A queue of `STARTER_PARALLEL` lanes shared by every list on the page. */
let running = 0;
const waiting: (() => void)[] = [];

/** Whether anything on screen still asks for `runId`'s starter. */
function wanted(client: QueryClient, runId: string): boolean {
  return (client.getQueryCache().find({ queryKey: [STARTER_KEY, runId] })?.getObserversCount() ?? 0) > 0;
}

async function lane<T>(skip: () => boolean, work: () => Promise<T>): Promise<T> {
  if (running >= STARTER_PARALLEL) {
    await new Promise<void>((go) => waiting.push(go));
  } else {
    running += 1;
  }
  try {
    if (skip()) throw new Error("run-starter: nobody is looking");
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

async function readActor(api: ApiClient, client: QueryClient, runId: string): Promise<Actor | null> {
  // A row gone from the screen while it waited is never asked: its query ends as failed, which nothing
  // shows, and is read again if the row comes back (a failed query is retried on mount).
  return lane(
    () => !wanted(client, runId),
    async () => {
      const { data, error } = await api.GET("/v1/runs/{run_id}", { params: { path: { run_id: runId } } });
      // Refused or gone stays so: kept as "no starter" rather than failed, which a row would ask again on mount.
      if (!data && isUnavailable("run", error)) return null;
      if (!data) throw error;
      return data.started_by ?? null;
    },
  );
}

/** `undefined` while a run's starter is being read, `null` when it could not be (a dash), else the actor. */
export type Starter = Actor | null | undefined;

/** The starter of each of `runIds`, by run id. */
export function useStarters(runIds: readonly string[]): ReadonlyMap<string, Starter> {
  const api = useApi();
  const client = useQueryClient();
  const answers = useQueries({
    queries: runIds.map((id) => ({
      queryKey: [STARTER_KEY, id],
      staleTime: Infinity,
      gcTime: 30 * 60_000,
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: () => readActor(api, client, id),
    })),
  });
  return new Map(runIds.map((id, i): [string, Starter] => [id, answers[i].isError ? null : answers[i].data]));
}

/** The names of API keys, by id: one cached read, only `enabled` when a row needs one. */
export function useApiKeyNames(enabled: boolean): ReadonlyMap<string, string> | undefined {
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
  return query.isError ? undefined : query.data;
}

/** The words for an actor kind, as `runs.list_v1.who.<kind>`; a kind this build does not know shows as sent. */
const KINDS: ReadonlySet<string> = new Set(["user", "api_key", "run", "publisher", "system", "assistant", "job"]);

/** What a list's cells need to name actors, read once for the page. */
export function useActorNames(starters: ReadonlyMap<string, Starter>) {
  const actors = [...starters.values()];
  const memberNames = useMemberNames(actors.some((a) => a?.kind === "user"));
  // As for API keys: names read before a refused re-read are not shown.
  const members = memberNames.isError ? undefined : memberNames.data;
  const keys = useApiKeyNames(actors.some((a) => a?.kind === "api_key"));
  return { members, keys };
}

export type ActorNames = ReturnType<typeof useActorNames>;

/**
 * An actor in the row's cell: its name on the first line when there is one (a member, an API key), the
 * kind under it; with no name, the kind alone. Another run is a link to it. No starter yet is a dash.
 */
export function StartedBy({ starter, names }: { starter: Starter; names: ActorNames }) {
  const t = useT();
  if (!starter) {
    return (
      <span data-testid="run-started-by" data-state={starter === undefined ? "loading" : "unknown"}>
        <span aria-hidden="true" className="text-fg-muted">
          —
        </span>
        <span className="sr-only">{t(starter === undefined ? "runs.list_v1.who.loading" : "runs.list_v1.who.unknown")}</span>
      </span>
    );
  }
  const kind = KINDS.has(starter.kind) ? t(`runs.list_v1.who.${starter.kind}`) : starter.kind;
  const name = starter.kind === "user" ? names.members?.get(starter.id) : starter.kind === "api_key" ? names.keys?.get(starter.id) : undefined;
  if (starter.kind === "run") {
    return (
      <span data-testid="run-started-by" data-kind="run" className="grid">
        <Link href={`/runs/${encodeURIComponent(starter.id)}`} className="w-fit whitespace-nowrap text-accent underline-offset-4 hover:underline">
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
