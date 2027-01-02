// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** React bindings for the client and the session holder: `useApi`, `useSession`, `useRunEvents`. */
import { QueryClient, QueryClientProvider, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ApiClient } from "./client";
import type { components } from "./schema";
import type { SessionHolder, SessionState } from "./session";
import { RunEventReader, type RunEvent, type StreamStatus } from "./sse";
import { uiError, type ApiErrorBody } from "./errors";
import { walkPages } from "./paging";

export type Me = components["schemas"]["CurrentUser"];
export type CurrentTenant = components["schemas"]["TenantState"];
export type Membership = components["schemas"]["MyMembership"];

interface ApiContextValue {
  client: ApiClient;
  session: SessionHolder;
}

const ApiContext = createContext<ApiContextValue | null>(null);

/**
 * The states only a token in hand reaches. Leaving one of them for `signed_out` crosses a session
 * boundary; arriving at `signed_out` from `signed_out` or `signing_in` does not.
 *
 * The event does not say which happened — a sign-out and a sign-in attempt that failed both end in
 * the same `signed_out` state event — so the state before it is what tells them apart.
 */
const HOLDS_A_TOKEN: ReadonlySet<SessionState> = new Set<SessionState>(["signed_in", "refreshing", "step_up", "switching"]);

export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
}

/** The profile itself, and not the other things kept under `["me", …]`. */
const isMe = (key: readonly unknown[]) => key.length === ME_KEY.length && key[0] === ME_KEY[0];

/** How often an open page asks again who it is for, and so how long a changed role goes unseen. */
const ME_POLL_MS = 60_000;
/** A refusal asks again at once, but not for every refusal of a page that polls something refused. */
const ME_FRESH_MS = 5_000;

export function ApiProvider(props: { client: ApiClient; session: SessionHolder; queryClient?: QueryClient; children: ReactNode }) {
  const [queryClient] = useState(() => props.queryClient ?? createQueryClient());
  const { session, client } = props;
  useEffect(() => {
    // Nothing read with one session is shown under another. **Leaving** a session drops the cache —
    // which is not the same as arriving at `signed_out`, and the difference is why this keeps the
    // state it last saw. A refused `beginRedirectLogin` goes `signing_in` → `signed_out` and emits
    // the same event a sign-out does; clearing on it drops what the signed-out page itself read —
    // the sign-in options that decide which provider buttons are drawn — and takes the buttons away
    // at the moment the person needs them to try again. Nothing was read under a session, so there
    // is no boundary to clear across.
    //
    // A refreshed token (this tab's or another's) lands on the family's last workspace, which
    // another tab may have changed: if it did, drop everything at once; if not, re-read in the
    // background.
    let held = HOLDS_A_TOKEN.has(session.state);
    return session.subscribe((e) => {
      if (e.type === "state") {
        const left = held;
        held = HOLDS_A_TOKEN.has(e.state);
        if (e.state === "signed_out" && left) queryClient.clear();
      } else if (e.type === "forbidden") {
        const read = queryClient.getQueryState(ME_KEY)?.dataUpdatedAt ?? 0;
        if (read > 0 && Date.now() - read > ME_FRESH_MS) void queryClient.invalidateQueries({ queryKey: ME_KEY, exact: true }, { cancelRefetch: false });
      } else if (e.type === "enrolled") {
        // Another tab confirmed the code. What this one was refused may be read now; a tab that was
        // refused nothing only has an old profile, and keeps what is on its screen.
        void (e.wasRequired ? queryClient.resetQueries() : queryClient.invalidateQueries({ queryKey: ME_KEY }));
      } else if (e.type === "token" && e.state !== "switching") void reconcileWorkspace(client, queryClient);
    });
  }, [session, client, queryClient]);
  useEffect(() => {
    // A role changed by an admin while this page was open: the server already goes by the new one, so
    // everything read under the old one is read again. Another workspace is `switchTenant`'s to handle.
    let seen = queryClient.getQueryData<Me>(ME_KEY);
    // Here and not on `useMe`, where every component that reads the profile would run its own timer.
    const asking = setInterval(() => {
      if (document.visibilityState === "visible" && queryClient.getQueryData(ME_KEY)) void queryClient.invalidateQueries({ queryKey: ME_KEY, exact: true });
    }, ME_POLL_MS);
    const off = queryClient.getQueryCache().subscribe((e) => {
      if (e.type !== "updated" || !isMe(e.query.queryKey)) return;
      const now = e.query.state.data as Me | undefined;
      if (!now || now === seen) return;
      const changed = seen !== undefined && seen.membership_id === now.membership_id && seen.role !== now.role;
      seen = now;
      if (changed) void queryClient.invalidateQueries({ predicate: (q) => !isMe(q.queryKey) });
    });
    return () => {
      clearInterval(asking);
      off();
    };
  }, [queryClient]);
  const value = useMemo(() => ({ client: props.client, session: props.session }), [props.client, props.session]);
  return (
    <ApiContext.Provider value={value}>
      <QueryClientProvider client={queryClient}>{props.children}</QueryClientProvider>
    </ApiContext.Provider>
  );
}

async function reconcileWorkspace(client: ApiClient, queryClient: QueryClient): Promise<void> {
  const cached = queryClient.getQueryData<CurrentTenant>(TENANT_KEY);
  const { data } = await client.GET("/v1/tenant").catch(() => ({ data: undefined }));
  if (!data || (cached && cached.id !== data.id)) {
    // Another workspace, or we cannot tell: nothing from before may stay on screen.
    await queryClient.resetQueries();
  } else {
    queryClient.setQueryData(TENANT_KEY, data);
    await queryClient.invalidateQueries();
  }
}

function useApiContext(): ApiContextValue {
  const ctx = useContext(ApiContext);
  if (!ctx) throw new Error("useApi needs an <ApiProvider>");
  return ctx;
}

/** M16: the generated client with the session's transport applied. */
export function useApi(): ApiClient {
  return useApiContext().client;
}

export function useSessionHolder(): SessionHolder {
  return useApiContext().session;
}

/**
 * The client and session when an `ApiProvider` is above, else `null`: for a design-system part that
 * reads the API only to enrich what it draws (an agent's picture or name) and must still draw without one.
 */
export function useOptionalApiContext(): { client: ApiClient; session: SessionHolder } | null {
  return useContext(ApiContext);
}

/** The session holder's state, re-rendering on change. */
export function useSessionState(): SessionState {
  const session = useSessionHolder();
  return useSyncExternalStore(
    (cb) => session.subscribe(cb),
    () => session.state,
  );
}

/**
 * Whether this session has been refused for want of two-factor enrolment (`enrolmentRequired`).
 *
 * A hook rather than a read, because the answer arrives from a *refusal* and not from a render: the
 * screen that is on when it lands is whichever one asked, and it has to be replaced by the enrolment
 * screen without anybody navigating.
 */
export function useEnrolmentRequired(): boolean {
  const session = useSessionHolder();
  return useSyncExternalStore(
    (cb) => session.subscribe(cb),
    () => session.enrolmentRequired,
  );
}

/** Throws the API error body so an error boundary (or the caller) can show it by `message_key`. */
function unwrap<T>(result: { data?: T; error?: unknown }): T {
  if (result.data === undefined) throw result.error;
  return result.data;
}

export const ME_KEY = ["me"] as const;
export const TENANT_KEY = ["tenant"] as const;
export const MEMBERSHIPS_KEY = ["memberships"] as const;
export const ROLES_KEY = ["roles"] as const;

export function useMe(): Me {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: ME_KEY,
    queryFn: async () => unwrap(await client.GET("/v1/me")),
    // An admin can change this person's role at any time, and nothing tells the page. It asks when
    // the person comes back to it, and `ApiProvider` asks every minute while it is in front.
    refetchOnWindowFocus: "always",
  }).data;
}

export function useCurrentTenant(): CurrentTenant {
  const client = useApi();
  return useSuspenseQuery({ queryKey: TENANT_KEY, queryFn: async () => unwrap(await client.GET("/v1/tenant")) }).data;
}

/** `listMyMemberships` takes `limit` 1..100 and refuses anything else with 422. */
const MEMBERSHIPS_PAGE = 100;

export function useMemberships(): Membership[] {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: MEMBERSHIPS_KEY,
    queryFn: () =>
      walkPages(async (cursor) =>
        unwrap(await client.GET("/v1/me/memberships", { params: { query: { limit: MEMBERSHIPS_PAGE, cursor } } })),
      ),
  }).data;
}

/**
 * What this person's **role** alone allows, read from `listRoles` rather than decided here.
 *
 * It is a hint for hiding a control nobody can use, never the permission check: a share or a team
 * can allow an action this set does not name, and the server decides every call either way. So a
 * screen may hide on a missing action but must still show the refusal when one comes back.
 */
export function useMyActions(): ReadonlySet<string> {
  const client = useApi();
  const me = useMe();
  const roles = useSuspenseQuery({ queryKey: ROLES_KEY, queryFn: async () => unwrap(await client.GET("/v1/roles")) }).data;
  return useMemo(() => new Set(roles.find((r) => r.role === me.role)?.actions ?? []), [roles, me.role]);
}

/**
 * `useMyActions` without holding the page: empty until `listRoles` is read, then the same set. For a control that may
 * appear a moment later (a row's More menu) on a page whose first paint must not wait for the roles (the run page
 * shows a run's first status as it comes).
 */
export function useMyActionsWhenRead(): ReadonlySet<string> {
  const client = useApi();
  const role = useQuery({ queryKey: ME_KEY, queryFn: async () => unwrap(await client.GET("/v1/me")), refetchOnWindowFocus: "always" }).data?.role;
  const roles = useQuery({ queryKey: ROLES_KEY, queryFn: async () => unwrap(await client.GET("/v1/roles")) }).data;
  return useMemo(() => new Set(roles?.find((r) => r.role === role)?.actions ?? []), [roles, role]);
}

/** M16: `useSession()` — the signed-in user, the current workspace, and the workspace switch. */
export function useSession(): { me: Me; tenant: CurrentTenant; switchTenant(membershipId: string): Promise<void> } {
  const session = useSessionHolder();
  const queryClient = useQueryClient();
  const me = useMe();
  const tenant = useCurrentTenant();
  const switchTenant = useCallback(
    async (membershipId: string) => {
      await session.switchTenant(membershipId);
      // Everything cached belongs to the old workspace: drop it and read again with the new token.
      await queryClient.resetQueries();
    },
    [session, queryClient],
  );
  return { me, tenant, switchTenant };
}

export interface RunEventStream {
  events: RunEvent[];
  status: StreamStatus;
  /** `ui.stream_interrupted` while reconnecting, or the API's refusal once closed. */
  error: ApiErrorBody | null;
}

/** M16: `useRunEvents(runId, { after })` — the run's live events, resumed across drops and refreshes. */
export function useRunEvents(runId: string, opts: { after?: string } = {}): RunEventStream {
  const client = useApi();
  const after = opts.after;
  const key = `${runId}\u0000${after ?? ""}`;
  const [state, setState] = useState<RunEventStream & { key: string }>({ key, events: [], status: "connecting", error: null });
  useEffect(() => {
    const reader = new RunEventReader(client, runId, { after });
    const update = (f: (s: RunEventStream) => Partial<RunEventStream>) =>
      setState((s) => {
        const base = s.key === key ? s : { key, events: [], status: "connecting" as const, error: null };
        return { ...base, ...f(base) };
      });
    reader.onEvent = (e) => update((s) => ({ events: [...s.events, e] }));
    reader.onReset = () => update(() => ({ events: [] }));
    reader.onStatus = (status) =>
      update(() => ({
        status,
        error: status === "interrupted" ? uiError("ui.stream_interrupted") : status === "closed" ? reader.error : null,
      }));
    reader.start();
    return () => reader.stop();
  }, [client, runId, after, key]);
  // A new run or cursor starts empty until its own stream answers.
  if (state.key !== key) return { events: [], status: "connecting", error: null };
  return { events: state.events, status: state.status, error: state.error };
}
