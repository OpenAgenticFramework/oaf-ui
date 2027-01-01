// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Operator console → Workspaces and Users** (`listWorkspaceDirectory`, `listUserDirectory`): every
 * workspace and every account on this server, for the installation operator only.
 *
 * **Suspend and reactivate** (oaf-ui#61, `suspendWorkspaceAsOperator`, `reactivateWorkspaceAsOperator`): an active
 * workspace offers Suspend, which asks in its row, as Remove does in Egress: it is reversible, so no dialog (HIG
 * `alerts.md`, "Avoid displaying alerts for common, undoable actions"), but it locks people out, so it says who and
 * takes an optional reason for the audit log. Reactivate does not ask. The operator's own workspace offers neither:
 * oaf-api refuses it (`auth.forbidden`, `_not_own_workspace`). The reason cannot be read back yet (oaf-api#220).
 *
 * A workspace row is its name, state, member count and owners; a user row is the account, its state,
 * whether two-factor is on, the last sign-in the server still has on record, and each workspace with
 * the person's role in it. The search box filters by name (and, for users, email) on the server, so
 * it reaches past the first page. More rows load on request.
 */
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Info, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, uiError, type ApiErrorBody } from "../../api/errors";
import { workspaceId } from "../../api/ids";
import { readPage } from "../../api/paging";
import { useApi, useCurrentTenant } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge, type BadgeTone } from "../../ds/patterns/Badge";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { EmptyState, NoMatch, NoMatchStatus } from "../../ds/patterns/EmptyState";
import { Loading } from "../../ds/patterns/Loading";
import { NothingHereYet } from "../shared/Pager";
import { useSettled } from "../shared/useSettled";
import { OperatorFrame } from "./OperatorFrame";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/directory.json";

addCatalogue(words);

type WorkspaceEntry = components["schemas"]["WorkspaceDirectoryEntry"];
type UserEntry = components["schemas"]["UserDirectoryEntry"];
export type DirectoryView = "workspaces" | "users";

const PAGE_SIZE = 50;
/** `SuspensionReason.reason` in oaf-api: up to 500 characters. */
const REASON_MAX = 500;
const TONES: Record<string, BadgeTone> = { active: "ok", suspended: "danger", deleted: "danger", disabled: "danger", unverified: "neutral" };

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
type ReadPage<T> = (query: PageQuery, signal: AbortSignal | undefined) => Promise<{ items: T[]; next_cursor?: string | null }>;

function useDirectory<T>(view: DirectoryView, search: string, fetchPage: ReadPage<T>) {
  return useInfiniteQuery({
    queryKey: ["operator", "directory", view, search],
    initialPageParam: null as string | null,
    // A page with no rows but a cursor is read on from (`readPage`), so "More" brings rows when it can.
    queryFn: (query) =>
      readPage((cursor, signal) => fetchPage({ limit: PAGE_SIZE, ...(cursor ? { cursor } : {}), ...(search ? { search } : {}) }, signal), query.pageParam ?? undefined, { query }),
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
  const query = useDirectory<WorkspaceEntry>("workspaces", search, async (q, signal) => {
    const { data, error } = await client.GET("/v1/operator/directory/workspaces", { params: { query: q }, signal });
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
        <NothingHereYet className="oaf-plate w-fit" />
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
          <EmptyState titleKey="directory.workspaces.empty" bodyKey="directory.workspaces.empty_body" />
        )}
      </>
    );
  return (
    <>
      <NoMatchStatus query={search} matches={rows.length} />
      <Suspensions rows={rows} date={date} />
      <More query={query} />
    </>
  );
}

/**
 * The workspace table with its Actions column. Suspend opens a question in a row under the workspace's own, with the
 * reason field and Cancel / Suspend; the outcome is said once above the table, and the keyboard focus goes back to the
 * row's action button (Reactivate after a suspension), so it does not fall to the page when the question row goes.
 */
function Suspensions({ rows, date }: { rows: WorkspaceEntry[]; date: (iso: string) => string }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const current = useCurrentTenant().id;
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  /** What the last write did, or that the workspace had already changed under the question (`changed`). */
  const [notice, setNotice] = useState<{ text: string; tone: "done" | "changed" } | null>(null);
  const [error, setError] = useState<{ id: string; body: ApiErrorBody } | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const focusOn = useRef<string | null>(null);
  useEffect(() => {
    const id = focusOn.current;
    if (id === null || asking !== null || busy !== null) return;
    focusOn.current = null;
    buttons.current.get(id)?.focus();
  }, [asking, busy, rows]);

  const change = async (w: WorkspaceEntry, suspend: boolean) => {
    setBusy(w.id);
    setError(null);
    setNotice(null);
    // The directory lists the plain UUID; the workspace routes take `ten_<hex>`. An id in neither form is not sent.
    const id = workspaceId(w.id);
    if (id === null) {
      setError({ id: w.id, body: uiError("ui.workspace_id_unusable") });
      setBusy(null);
      return;
    }
    const params = { params: { path: { workspace_id: id } } };
    const { error: refused } = suspend
      ? await client.POST("/v1/operator/workspaces/{workspace_id}/suspension", { ...params, body: { reason: reason.trim() || null } })
      : await client.POST("/v1/operator/workspaces/{workspace_id}/reactivation", params);
    const body = refused ? asErrorBody(refused) : null;
    if (body?.error.code === "tenant.invalid_state") {
      // Someone else (another operator, a publisher) changed it first: the question no longer fits the row. Close it,
      // say what happened and that the list now shows the state, and give the focus to the row's action for that state.
      setNotice({ text: t(suspend ? "directory.suspend.changed" : "directory.reactivate.changed", { name: w.name }), tone: "changed" });
      setAsking(null);
      setReason("");
      focusOn.current = w.id;
    } else if (body) setError({ id: w.id, body });
    else {
      setNotice({ text: t(suspend ? "directory.suspend.done" : "directory.reactivate.done", { name: w.name }), tone: "done" });
      setAsking(null);
      setReason("");
      focusOn.current = w.id;
    }
    // Read again, refused or not: another operator may have changed it, and a refusal leaves it as the server has it.
    await queryClient.invalidateQueries({ queryKey: ["operator", "directory", "workspaces"] });
    setBusy(null);
  };

  const cancel = (id: string) => {
    setAsking(null);
    setReason("");
    setError(null);
    focusOn.current = id;
  };

  return (
    <>
      <p role="status" className={`oaf-plate inline-flex w-fit items-center gap-inline-xs text-sm empty:hidden ${notice?.tone === "changed" ? "text-fg" : "text-success"}`}>
        {notice && (
          <>
            {notice.tone === "done" ? <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" /> : <Info aria-hidden className="size-icon-sm shrink-0" />}
            {notice.text}
          </>
        )}
      </p>
      {error && error.id !== asking && <ApiErrorMessage error={error.body} />}
      <Table stack aria-label={t("operator.frame.section.workspaces")}>
        <TableHeader>
          <TableRow>
            <TableHead>{t("directory.workspaces.name")}</TableHead>
            <TableHead>{t("directory.workspaces.state")}</TableHead>
            <TableHead>{t("directory.workspaces.members")}</TableHead>
            <TableHead>{t("directory.workspaces.owners")}</TableHead>
            <TableHead>{t("directory.workspaces.created")}</TableHead>
            <TableHead className="sr-only">{t("directory.workspaces.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((w) => (
            <WorkspaceRows
              key={w.id}
              w={w}
              date={date}
              own={workspaceId(w.id) === current}
              asking={asking === w.id}
              locked={busy !== null || asking !== null}
              busy={busy === w.id}
              reason={reason}
              error={error?.id === w.id && asking === w.id ? error.body : null}
              button={(el) => {
                if (el) buttons.current.set(w.id, el);
                else buttons.current.delete(w.id);
              }}
              onAsk={() => {
                setError(null);
                setNotice(null);
                setAsking(w.id);
              }}
              onReason={setReason}
              onCancel={() => cancel(w.id)}
              onSuspend={() => void change(w, true)}
              onReactivate={() => void change(w, false)}
            />
          ))}
        </TableBody>
      </Table>
      <p className="text-xs text-fg-muted">{t("directory.suspend.note")}</p>
    </>
  );
}

function WorkspaceRows({
  w,
  date,
  own,
  asking,
  locked,
  busy,
  reason,
  error,
  button,
  onAsk,
  onReason,
  onCancel,
  onSuspend,
  onReactivate,
}: {
  w: WorkspaceEntry;
  date: (iso: string) => string;
  own: boolean;
  asking: boolean;
  locked: boolean;
  busy: boolean;
  reason: string;
  error: ApiErrorBody | null;
  button: (el: HTMLButtonElement | null) => void;
  onAsk(): void;
  onReason(reason: string): void;
  onCancel(): void;
  onSuspend(): void;
  onReactivate(): void;
}) {
  const t = useT();
  const questionId = `suspend-${w.id}`;
  let action: ReactNode = null;
  if (own) action = <span className="text-sm text-fg-muted">{t("directory.workspaces.yours")}</span>;
  else if (asking) action = null;
  else if (w.state === "active")
    action = (
      <Button ref={button} size="sm" variant="secondary" aria-label={t("directory.suspend.label", { name: w.name })} disabled={locked} onClick={onAsk}>
        {t("directory.suspend.open")}
      </Button>
    );
  else if (w.state === "suspended")
    action = (
      <Button
        ref={button}
        size="sm"
        variant="secondary"
        aria-label={t("directory.reactivate.label", { name: w.name })}
        busy={busy}
        busyLabel={t("ds.busy.working")}
        disabled={locked && !busy}
        onClick={onReactivate}
      >
        {t("directory.reactivate.go")}
      </Button>
    );
  return (
    <>
      <TableRow>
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
        <TableCell slot="actions" className="text-right">{action}</TableCell>
      </TableRow>
      {asking && (
        <TableRow className="bg-surface-muted">
          <TableCell slot="title" colSpan={6}>
            <form
              role="group"
              aria-labelledby={questionId}
              className="grid max-w-content gap-stack-md"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                onSuspend();
              }}
            >
              <div className="grid gap-stack-xs">
                <p id={questionId} className="font-semibold text-fg">
                  {t("directory.suspend.question", { name: w.name })}
                </p>
                <p className="text-sm text-fg-muted">{t("directory.suspend.body")}</p>
              </div>
              <Field label={t("directory.suspend.reason")} mark={t("directory.suspend.optional")} description={t("directory.suspend.reason_hint", { max: REASON_MAX })}>
                {(p) => <Textarea {...p} rows={2} maxLength={REASON_MAX} value={reason} onChange={(e) => onReason(e.target.value)} />}
              </Field>
              {error && <ApiErrorMessage error={error} />}
              <div className="flex flex-wrap justify-end gap-inline-sm">
                <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onCancel}>
                  {t("directory.suspend.cancel")}
                </Button>
                <Button type="submit" size="sm" variant="danger" autoFocus busy={busy} busyLabel={t("ds.busy.working")}>
                  {t("directory.suspend.go")}
                </Button>
              </div>
            </form>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

function UserList({ search, onClearSearch }: { search: string; onClearSearch(): void }) {
  const t = useT();
  const date = useDate();
  const client = useApi();
  const query = useDirectory<UserEntry>("users", search, async (q, signal) => {
    const { data, error } = await client.GET("/v1/operator/directory/users", { params: { query: q }, signal });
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
        <NothingHereYet className="oaf-plate w-fit" />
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
          <EmptyState titleKey="directory.users.empty" bodyKey="directory.users.empty_body" />
        )}
      </>
    );
  return (
    <>
      <NoMatchStatus query={search} matches={rows.length} />
      <Table stack aria-label={t("operator.frame.section.users")}>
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
