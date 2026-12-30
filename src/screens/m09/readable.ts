// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What the person may open** (oaf-ui#142, A8; a product decision: a person sees only the runs they
 * can open, and no screen asks for what it will be refused).
 *
 * `listAgents` and `listWorkflows` already answer with only the agents and workflows the caller may
 * read: below admin, what they made or what is shared with them (oaf-api `list_agents`, the same
 * per-row decision `getAgent` makes). Every page of both is read once and cached, and that is the
 * answer for every run on screen: a run of an agent or a workflow that is not among them is left
 * out of the runs list, and nothing reads that agent or workflow by id, so no `403` is ever asked
 * for. The name comes from the same lists.
 *
 * `listRuns` itself says nothing about it (`RunSummary` carries no name and no access), which is
 * why the lists are read: the API need is written in oaf-ui#142's report.
 *
 * Until both lists are in, the answer is `undefined`, and a screen waits rather than showing rows it
 * may then take away. If either cannot be read, it is `null`: nothing is hidden on a guess, and
 * nothing is read by id either.
 */
import { useQuery } from "@tanstack/react-query";
import type { ApiClient } from "../../api/client";
import { useApi } from "../../api/react";

/** `listAgents` and `listWorkflows` allow 1..200 a page. */
export const READABLE_PAGE = 200;
/** Pages read of each at most: far past any workspace this list is shown for. */
export const READABLE_PAGES = 25;

export const READABLE_KEY = ["readable-definitions"] as const;

export interface Readable {
  agents: ReadonlyMap<string, string>;
  workflows: ReadonlyMap<string, string>;
  /** The readable agents with no published version yet (`current_version` null): a workflow step cannot run them. */
  unpublishedAgents: ReadonlySet<string>;
  /** The readable agents' uploaded pictures (`avatar_file_id`), by agent id; an agent with none is absent. */
  agentPictures: ReadonlyMap<string, string>;
  /** The readable agents' robot seeds (`avatar_seed`), by agent id. */
  agentSeeds: ReadonlyMap<string, string>;
  /**
   * The readable published agents whose draft differs from their live version (`unpublished_changes`), by id
   * with that live version (`current_version`): a workflow step runs the live one, not those changes.
   */
  agentsWithChanges: ReadonlyMap<string, number>;
}

type Named = { id: string; name: string; current_version?: number | null; unpublished_changes?: boolean; avatar_seed?: string; avatar_file_id?: string | null };

type NamedPage = { items: Named[]; next_cursor?: string | null };

type AgentExtras = { unpublished: Set<string>; changed: Map<string, number>; pictures: Map<string, string>; seeds: Map<string, string> };

async function readAll(page: (cursor: string | undefined) => Promise<NamedPage>, extras?: AgentExtras): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let cursor: string | undefined;
  for (let n = 0; n < READABLE_PAGES; n += 1) {
    const data = await page(cursor);
    for (const item of data.items) {
      out.set(item.id, item.name);
      if (extras && item.current_version == null) extras.unpublished.add(item.id);
      if (extras && item.current_version != null && item.unpublished_changes === true) extras.changed.set(item.id, item.current_version);
      if (extras && item.avatar_file_id) extras.pictures.set(item.id, item.avatar_file_id);
      if (extras && item.avatar_seed) extras.seeds.set(item.id, item.avatar_seed);
    }
    // A page may come back short or empty and still go on: the service filters each page after
    // paging, so only the cursor says whether there is more.
    if (!data.next_cursor) return out;
    cursor = data.next_cursor;
  }
  return out;
}

async function agentsPage(client: ApiClient, cursor: string | undefined): Promise<NamedPage> {
  const { data, error } = await client.GET("/v1/agents", { params: { query: { limit: READABLE_PAGE, cursor } } });
  if (!data) throw error;
  return data as NamedPage;
}

async function workflowsPage(client: ApiClient, cursor: string | undefined): Promise<NamedPage> {
  const { data, error } = await client.GET("/v1/workflows", { params: { query: { limit: READABLE_PAGE, cursor } } });
  if (!data) throw error;
  return data as NamedPage;
}

/** The agents and workflows the person may open, by id with their names; see the module's notes. */
export function useReadable(): Readable | null | undefined {
  const client = useApi();
  const query = useQuery({
    queryKey: READABLE_KEY,
    staleTime: 60_000,
    retry: false,
    // Every row asks; a refusal is the answer for all of them, not a reason for each to ask again.
    retryOnMount: false,
    queryFn: async (): Promise<Readable> => {
      const extras: AgentExtras = { unpublished: new Set(), changed: new Map(), pictures: new Map(), seeds: new Map() };
      const [agents, workflows] = await Promise.all([readAll((c) => agentsPage(client, c), extras), readAll((c) => workflowsPage(client, c))]);
      return { agents, workflows, unpublishedAgents: extras.unpublished, agentsWithChanges: extras.changed, agentPictures: extras.pictures, agentSeeds: extras.seeds };
    },
  });
  if (query.isError) return null;
  return query.data;
}

/**
 * Whether a run of `definition` may be opened: `true` for an agent or workflow among the readable
 * ones, and for every other kind (the assistant's runs, which the service lists only to whoever may
 * see them); `false` for an agent or workflow that is not; `undefined` while the lists are not known.
 */
export function mayOpen(readable: Readable | null | undefined, definition: { kind: string; id: string }): boolean | undefined {
  if (readable === undefined) return undefined;
  if (readable === null) return true;
  if (definition.kind === "agent") return readable.agents.has(definition.id);
  if (definition.kind === "workflow") return readable.workflows.has(definition.id);
  return true;
}

/** The uploaded picture of an agent the person may read, from the same list; `undefined` when it has none or while reading. */
export function readablePicture(readable: Readable | null | undefined, agentId: string): string | undefined {
  return readable?.agentPictures.get(agentId);
}

/** The robot seed of an agent the person may read, from the same list; `undefined` while reading or otherwise (then its id's robot). */
export function readableSeed(readable: Readable | null | undefined, agentId: string): string | undefined {
  return readable?.agentSeeds.get(agentId);
}

/** The name of an agent or workflow the person may read, from the lists; `undefined` otherwise. */
export function readableName(readable: Readable | null | undefined, definition: { kind: string; id: string }): string | undefined {
  if (!readable) return undefined;
  if (definition.kind === "agent") return readable.agents.get(definition.id);
  if (definition.kind === "workflow") return readable.workflows.get(definition.id);
  return undefined;
}
