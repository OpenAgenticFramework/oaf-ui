// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the M05 screens share: the shapes, the cache keys and the paged reads.
 *
 * Every list is read in full, a page of 100 at a time, with the walk capped rather than trusting
 * the cursor (the same bound `Providers` uses).
 */
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import type { components } from "../../api/schema";
import { useApi } from "../../api/react";

type Schemas = components["schemas"];
export type Connection = Schemas["Connection"];
export type ConnectionKind = Schemas["ConnectionKind"];
export type ConnectionTest = Schemas["ConnectionTest"];
export type McpServer = Schemas["McpServer"];
export type OAuthApp = Schemas["OAuthApp"];
export type ExtensionPackage = Schemas["ExtensionPackage"];
export type TrustRoot = Schemas["TrustRootView"];
export type ToolSummary = Schemas["ToolSummary"];
/** The write-only secret fields `createConnection` and `replaceConnectionSecret` take. */
export type SecretField = keyof Schemas["ConnectionSecret"];
/** The non-secret settings a kind may ask for. */
export type SettingField = keyof Schemas["NewConnectionSettings"];

export const CONNECTIONS_KEY = ["m05", "connections"] as const;
export const KINDS_KEY = ["m05", "connection-kinds"] as const;
export const MCP_KEY = ["m05", "mcp-servers"] as const;
export const OAUTH_APPS_KEY = ["m05", "oauth-apps"] as const;
export const PACKAGES_KEY = ["m05", "extension-packages"] as const;
export const TRUST_ROOTS_KEY = ["m05", "trust-roots"] as const;
export const MCP_TOOLS_KEY = ["m05", "mcp-tools"] as const;

export const PAGE = 100;

/** An agent or workflow a secret is assigned to (OpenAgenticFramework#671). */
export type TargetKind = "agent" | "workflow";
/** Every target's connections list (`listTargetConnections`), invalidated by an assign or a remove. */
export const TARGET_CONNECTIONS_KEY = ["m05", "target-connections"] as const;
/**
 * Every agent and workflow the viewer can list, with the agents' robots and pictures (ConnectionUsers): an agent
 * page that changes a name, robot or picture refreshes it.
 */
export const TARGET_NAMES_KEY = ["m05", "assignment-target-names"] as const;

/** The address of one service connection's page (`Connections`), for the screens that point at a secret. */
export function connectionPage(connectionId: string): string {
  return `/connections/services/${encodeURIComponent(connectionId)}`;
}
const MAX_PAGES = 10;

/** What a paged read returned, and whether the walk stopped at the cap with pages still to read. */
export type PagedRead<T> = { items: T[]; truncated: boolean };

/**
 * Every page of a list, up to the cap, saying whether the cap cut it short. A refusal is thrown as
 * the error body. `keep` drops what is not an item the screens can use (a `null`, or an object
 * missing a field they read) before it is counted, so one bad entry cannot throw during a render.
 */
export async function readPages<T>(
  read: (cursor: string | undefined) => Promise<{ data?: { items: T[]; next_cursor?: string | null }; error?: unknown }>,
  keep: (item: unknown) => boolean = () => true,
): Promise<PagedRead<T>> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await read(cursor);
    if (!data) throw error;
    items.push(...data.items.filter(keep));
    cursor = data.next_cursor ?? undefined;
    if (!cursor) return { items, truncated: false };
  }
  return { items, truncated: true };
}

/**
 * Every page of a list, up to the cap. A refusal is thrown as the error body. A list that hit the
 * cap comes back as read so far: a caller that draws a verdict from the absence of an item reads
 * `readPages` instead.
 */
export async function readAll<T>(read: (cursor: string | undefined) => Promise<{ data?: { items: T[]; next_cursor?: string | null }; error?: unknown }>): Promise<T[]> {
  return (await readPages(read)).items;
}

/** An item of the packages list the screens can use: an object that names its package. */
function namesAPackage(item: unknown): boolean {
  return typeof item === "object" && item !== null && typeof (item as { package?: unknown }).package === "string" && (item as { package: string }).package !== "";
}

/**
 * The installed extension packages, in full, and whether the read stopped at the cap. The one read
 * behind the Extensions list and the assistant gate, which share `PACKAGES_KEY` and so share its shape.
 */
export function extensionPackagesQuery(client: ReturnType<typeof useApi>) {
  return queryOptions({
    queryKey: PACKAGES_KEY,
    queryFn: () => readPages<ExtensionPackage>((cursor) => client.GET("/v1/extension-packages", { params: { query: { limit: PAGE, cursor } } }), namesAPackage),
  });
}

/** The secret fields the API takes. A kind's OAuth token fields are the service's, never typed. */
const TYPED_SECRETS: readonly SecretField[] = ["api_key", "token", "username", "password"];

/** What a person types for `kind`: its key fields (none for an OAuth kind). */
export function secretFieldsOf(kind: ConnectionKind): SecretField[] {
  if (kind.auth_method === "oauth") return [];
  return kind.secret_fields.filter((f): f is SecretField => (TYPED_SECRETS as readonly string[]).includes(f));
}

const SETTINGS: readonly SettingField[] = ["repository", "base_url", "header_name", "imap_host", "smtp_host", "sender"];

export function settingFieldsOf(kind: ConnectionKind): SettingField[] {
  return kind.settings.filter((f): f is SettingField => (SETTINGS as readonly string[]).includes(f));
}

export function useConnectionKinds(): ConnectionKind[] {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: KINDS_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/connection-kinds", { params: { query: { limit: PAGE, cursor } } })),
  }).data;
}

/** `listConnections` in full: what the person may read. One read, whichever screen asks for it. */
export function connectionsQuery(client: ReturnType<typeof useApi>) {
  return queryOptions({
    queryKey: CONNECTIONS_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/connections", { params: { query: { limit: PAGE, cursor } } })),
  });
}

export function useConnections(): Connection[] {
  return useSuspenseQuery(connectionsQuery(useApi())).data;
}

/** The address the OAuth callback sends the popup back to: a page that only closes itself. */
export const OAUTH_DONE_PATH = "/connections/oauth-done";

/** `raw` as a parsed `https:` URL, or `null` when it does not parse or names any other scheme. */
export function httpsUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
