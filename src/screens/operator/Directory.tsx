// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Operator console → Workspaces and Users** (`listWorkspaceDirectory`, `listUserDirectory`): every
 * workspace and every account on this server, for the installation operator only. Read only.
 *
 * A workspace row is its name, state, member count and owners; a user row is the account, its state,
 * whether two-factor is on, the last sign-in the server still has on record, and each workspace with
 * the person's role in it. The search box filters by name (and, for users, email) on the server, so
 * it reaches past the first page. More rows load on request.
 */
import { useInfiniteQuery } from "@tanstack/react-query";
import { Building2, Search, Users } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { readPage } from "../../api/paging";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Input } from "../../ds/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { Badge, type BadgeTone } from "../../ds/patterns/Badge";
import { EmptyState, NoMatch, NoMatchStatus } from "../../ds/patterns/EmptyState";
import { Loading } from "../../ds/patterns/Loading";
import { NothingHereYet } from "../shared/Pager";
import { OperatorFrame } from "./OperatorFrame";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/directory.json";

addCatalogue(words);

type WorkspaceEntry = components["schemas"]["WorkspaceDirectoryEntry"];
type UserEntry = components["schemas"]["UserDirectoryEntry"];
export type DirectoryView = "workspaces" | "users";

const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 300;
const TONES: Record<string, BadgeTone> = { active: "ok", suspended: "danger", deleted: "danger", disabled: "danger", unverified: "neutral" };

/** The search text, settled: what the person typed once they stop typing for a moment. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value.trim()), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [value]);
  return settled;
}

export default function Directory({ view }: { view: DirectoryView }) {
  const t = useT();
  const [typed, setTyped] = useState("");
  const search = useSettled(typed);
  const searchId = useId();
  return (
    <OperatorFrame current={view}>
      <p className="text-sm text-fg-muted">{t(`directory.${view}.intro`)}</p>
      <div className="relative max-w-sm">
        <label htmlFor={searchId} className="sr-only">
          {t(`directory.${view}.search`)}
        </label>
        <Search aria-hidden className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-fg-muted" />
        <Input id={searchId} type="search" className="pl-8" placeholder={t(`directory.${view}.search`)} value={typed} onChange={(e) => setTyped(e.target.value)} />
      </div>
      {view === "workspaces" ? <WorkspaceList search={search} onClearSearch={() => setTyped("")} /> : <UserList search={search} onClearSearch={() => setTyped("")} />}
    </OperatorFrame>
  );
}

type PageQuery = { limit: number; cursor?: string; search?: string };
type ReadPage<T> = (query: PageQuery) => Promise<{ items: T[]; next_cursor?: string | null }>;

function useDirectory<T>(view: DirectoryView, search: string, fetchPage: ReadPage<T>) {
  return useInfiniteQuery({
    queryKey: ["operator", "directory", view, search],
    initialPageParam: null as string | null,
    // A page with no rows but a cursor is read on from (`readPage`), so "More" brings rows when it can.
    queryFn: ({ pageParam }) =>
      readPage((cursor) => fetchPage({ limit: PAGE_SIZE, ...(cursor ? { cursor } : {}), ...(search ? { search } : {}) }), pageParam ?? undefined),
    getNextPageParam: (last) => last.next_cursor ?? null,
  });
}

function useDate() {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  return (iso: string) => format.format(new Date(iso));
}

function State({ state }: { state: string }) {
  const t = useT();
  return <Badge tone={TONES[state] ?? "neutral"}>{t(`directory.state.${state}`, { defaultValue: state })}</Badge>;
}

function More({ query }: { query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown } }) {
  const t = useT();
  if (!query.hasNextPage) return null;
  return (
    <Button variant="secondary" className="justify-self-start" busy={query.isFetchingNextPage} busyLabel={t("ds.busy.loading")} onClick={() => void query.fetchNextPage()}>
      {t("directory.more")}
    </Button>
  );
}

function WorkspaceList({ search, onClearSearch }: { search: string; onClearSearch(): void }) {
  const t = useT();
  const date = useDate();
  const client = useApi();
  const query = useDirectory<WorkspaceEntry>("workspaces", search, async (q) => {
    const { data, error } = await client.GET("/v1/operator/directory/workspaces", { params: { query: q } });
    if (!data) throw error;
    return data;
  });
  if (query.isPending) return <Loading />;
  if (query.isError) return <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />;
  const rows = query.data.pages.flatMap((p) => p.items);
  // No rows yet but more further on: not an empty directory, and "More" reads on.
  if (rows.length === 0 && query.hasNextPage)
    return (
      <>
        <NothingHereYet />
        <More query={query} />
      </>
    );
  // Nothing at all, or nothing that matches (feedback states, empty A): the teal tile whose icon draws once; a
  // search that matches nothing offers Clear search, and one polite line says it for a screen reader.
  if (rows.length === 0)
    return (
      <>
        <NoMatchStatus query={search} matches={0} />
        {search ? (
          <NoMatch title={t("directory.no_match")} body={t("ds.no_match.sentence", { query: search })} onClearSearch={onClearSearch} />
        ) : (
          <EmptyState icon={Building2} titleKey="directory.workspaces.empty" bodyKey="directory.workspaces.empty_body" />
        )}
      </>
    );
  return (
    <>
      <NoMatchStatus query={search} matches={rows.length} />
      <Table stack>
        <TableHeader>
          <TableRow>
            <TableHead>{t("directory.workspaces.name")}</TableHead>
            <TableHead>{t("directory.workspaces.state")}</TableHead>
            <TableHead>{t("directory.workspaces.members")}</TableHead>
            <TableHead>{t("directory.workspaces.owners")}</TableHead>
            <TableHead>{t("directory.workspaces.created")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((w) => (
            <TableRow key={w.id}>
              <TableCell slot="title" className="font-medium">{w.name}</TableCell>
              <TableCell slot="status">
                <State state={w.state} />
              </TableCell>
              <TableCell label={t("directory.workspaces.members")}>{w.member_count}</TableCell>
              <TableCell label={t("directory.workspaces.owners")}>
                {w.owners.length === 0 ? (
                  <span className="text-fg-muted">{t("directory.workspaces.no_owner")}</span>
                ) : (
                  <ul className="grid gap-stack-xs">
                    {w.owners.map((o) => (
                      <li key={o.id}>
                        {o.name} <span className="text-fg-muted">{o.email}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </TableCell>
              <TableCell label={t("directory.workspaces.created")} className="whitespace-nowrap">{date(w.created_at)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <More query={query} />
    </>
  );
}

function UserList({ search, onClearSearch }: { search: string; onClearSearch(): void }) {
  const t = useT();
  const date = useDate();
  const client = useApi();
  const query = useDirectory<UserEntry>("users", search, async (q) => {
    const { data, error } = await client.GET("/v1/operator/directory/users", { params: { query: q } });
    if (!data) throw error;
    return data;
  });
  if (query.isPending) return <Loading />;
  if (query.isError) return <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />;
  const rows = query.data.pages.flatMap((p) => p.items);
  // No rows yet but more further on: not an empty directory, and "More" reads on.
  if (rows.length === 0 && query.hasNextPage)
    return (
      <>
        <NothingHereYet />
        <More query={query} />
      </>
    );
  // Nothing at all, or nothing that matches (feedback states, empty A): the teal tile whose icon draws once; a
  // search that matches nothing offers Clear search, and one polite line says it for a screen reader.
  if (rows.length === 0)
    return (
      <>
        <NoMatchStatus query={search} matches={0} />
        {search ? (
          <NoMatch title={t("directory.no_match")} body={t("ds.no_match.sentence", { query: search })} onClearSearch={onClearSearch} />
        ) : (
          <EmptyState icon={Users} titleKey="directory.users.empty" bodyKey="directory.users.empty_body" />
        )}
      </>
    );
  return (
    <>
      <NoMatchStatus query={search} matches={rows.length} />
      <Table stack>
        <TableHeader>
          <TableRow>
            <TableHead>{t("directory.users.name")}</TableHead>
            <TableHead>{t("directory.users.state")}</TableHead>
            <TableHead>{t("directory.users.two_factor")}</TableHead>
            <TableHead>{t("directory.users.workspaces")}</TableHead>
            <TableHead>{t("directory.users.last_sign_in")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((u) => (
            <TableRow key={u.id}>
              <TableCell slot="title">
                <div className="font-medium">{u.name}</div>
                <div className="text-fg-muted">{u.email}</div>
              </TableCell>
              <TableCell slot="status">
                <State state={u.state} />
              </TableCell>
              <TableCell label={t("directory.users.two_factor")}>{t(u.two_factor_enrolled ? "directory.users.two_factor_on" : "directory.users.two_factor_off")}</TableCell>
              <TableCell label={t("directory.users.workspaces")}>
                {u.workspaces.length === 0 ? (
                  <span className="text-fg-muted">{t("directory.users.no_workspace")}</span>
                ) : (
                  <ul className="grid gap-stack-xs">
                    {u.workspaces.map((w) => (
                      <li key={w.workspace_id}>
                        {w.workspace_name ?? t("directory.users.unknown_workspace")}{" "}
                        <span className="text-fg-muted">{t(`directory.role.${w.role}`, { defaultValue: w.role })}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </TableCell>
              <TableCell label={t("directory.users.last_sign_in")} className="whitespace-nowrap">{u.last_sign_in_at ? date(u.last_sign_in_at) : <span className="text-fg-muted">{t("directory.users.never")}</span>}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <More query={query} />
    </>
  );
}
