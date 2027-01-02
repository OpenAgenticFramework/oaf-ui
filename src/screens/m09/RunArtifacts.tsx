// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The files a run produced, with a download for each** (oaf-ui#9; M18 `listFiles` with the run as
 * owner, then `createDownloadLink`).
 *
 * A download asks for a fresh link at the moment it is clicked, never ahead of time: a link lasts at
 * most 15 minutes (M18 rule 5) and carries its own one-file credential, so it is not kept in the
 * page, not put in an `href` a person could copy later, and not logged. The browser is then sent to
 * it, and the API answers `Content-Disposition: attachment`, so the page stays where it is.
 *
 * **The link is followed only when it points at the API this UI talks to** (same origin as the
 * configured base URL, `http:` or `https:`). The service builds it from its own public origin, so
 * anything else is not a link this screen should hand the browser — a refusal reads as
 * `ui.unknown_error_key` with the file named (through a code the catalogue deliberately has no
 * words for), rather than a navigation somewhere unexpected.
 *
 * A file's name is the uploader's and is rendered as text. Only a `stored` file can be downloaded;
 * one still uploading or already deleted says so instead of offering a button that would fail.
 *
 * On the run page they show in two places (oaf-ui#122): **beside the answer** (`RunAnswerFiles`: how many,
 * and the way to the list) and **in Details** (`RunArtifacts`: the full list, every state, paged). A run's
 * live card (Run tab, agent Chat, Run agent) lists the first few once the run has ended (`RunCardFiles`,
 * oaf-ui#174). All read the same query, so a page asks for the list once.
 *
 * **Keep and Delete live on the one full list** (oaf-ui#62; M18 `pinFile`, `unpinFile`, `deleteFile`), in a More
 * menu beside Download, as on the Providers rows. Each file says when it goes (`expires_at`, the run's keep time)
 * or that it is kept; a kept file outlives its run, and from then on only an admin can open it (M18 P2-G14), which
 * Keep says when it is done. Delete cannot be undone (the bytes go after a grace, and there is no undelete), so it
 * asks first, in the row and without a dialog (decision 20): the question takes the focus, no button is the default,
 * and its confirm is the normal primary because the person chose to delete (COMPONENTS.md "Destructive button
 * rule", oaf-ui#437). The menu is hidden when the role grants neither action (`useMyActionsWhenRead`, a hint only: a
 * refusal still shows in the row). The pointer beside the answer and the live card stay download only.
 */
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { Download, FileText, MoreHorizontal, Pin, PinOff, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { followDownload as follow, sameOriginLink } from "../../api/downloadLink";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { readPage } from "../../api/paging";
import { RUN_POLL_MS } from "../../api/poll";
import { useApi, useMyActionsWhenRead, useSessionHolder } from "../../api/react";
import type { components } from "../../api/schema";
import type { RunStatus } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import { ActionLink } from "../../ds/patterns/ActionLink";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { NothingHereYet } from "../shared/Pager";

addCatalogue(runsScreenWords);

type FileMeta = components["schemas"]["FileMeta"];
type FilePage = components["schemas"]["FilePage"];

/** One screenful of a run's files; `listFiles` allows 1..200. */
export const ARTIFACTS_PAGE = 50;

export { sameOriginLink };

/**
 * A file the run never finished saving: once the run has ended, a `pending` file will not finish, so
 * it says why rather than "Still uploading" for ever (OpenAgenticFramework#652).
 */
function stateKey(state: FileMeta["state"], status: RunStatus | undefined, over: boolean): string {
  if (state === "pending" && over && status !== undefined && status !== "succeeded") {
    return status === "failed" || status === "timed_out" ? "runs.artifacts.state.not_saved_failed" : "runs.artifacts.state.not_saved_ended";
  }
  return `runs.artifacts.state.${state}`;
}

/** What the role lets this person do to a run's files (`listRoles`): a hint for hiding, never the check. */
export interface FileManage {
  pin: boolean;
  del: boolean;
}

/** The M18 actions behind Keep and Delete (the role grant `listRoles` names; builder and up). */
export const FILE_PIN = "file.pin";
export const FILE_DELETE = "file.delete";

interface RowHandlers {
  manage: FileManage;
  /** The file as the API answered it after Keep or Stop keeping. */
  onChanged: (file: FileMeta) => void;
  /** The file is gone, deleted now or already (`file.not_found`): the list drops it, says so and takes the focus. */
  onDeleted: (file: FileMeta, already: boolean) => void;
}

function FileRow({ file, status, over, compact = false, handlers }: { file: FileMeta; status?: RunStatus; over: boolean; compact?: boolean; handlers?: RowHandlers }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const session = useSessionHolder();
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<"pin" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  /** Delete was chosen in the menu: as the menu closes, the focus goes to the question it opened, not back to ⋯. */
  const asking = useRef(false);
  const question = useRef<HTMLDivElement>(null);
  const questionId = `file-delete-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const size = new Intl.NumberFormat(i18n.language, { style: "unit", unit: "kilobyte", unitDisplay: "short", maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  const manage = handlers?.manage;
  const mayAct = file.state === "stored" && manage !== undefined && (manage.pin || manage.del);

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/files/{file_id}/download-link", { params: { path: { file_id: file.id } } });
      if (!data) throw refused;
      const url = sameOriginLink(data.url, session.baseUrl);
      if (url === null) {
        // Its own words (retrying gets the same link, so "try again" would never help), with the file as the
        // reference, which is what a person can quote to whoever runs OAF.
        const code = "ui.download_link_refused";
        setError({ error: { code, message: code, message_key: code, details: {}, request_id: file.id } });
        return;
      }
      follow(url);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  /** Keep, or Stop keeping: the answer is the file as stored, which the list takes in place of its row. */
  const togglePin = async () => {
    if (working !== null) return;
    setWorking("pin");
    setError(null);
    try {
      const path = { params: { path: { file_id: file.id } } };
      const { data, error: refused } = file.pinned ? await client.DELETE("/v1/files/{file_id}/pin", path) : await client.POST("/v1/files/{file_id}/pin", path);
      if (!data) throw refused;
      handlers?.onChanged(data);
    } catch (thrown) {
      const body = asErrorBody(thrown);
      // Someone else deleted it: not a dead row with a menu that can only fail again, but gone, and said so.
      if (body.error.code === "file.not_found") {
        handlers?.onDeleted(file, true);
        return;
      }
      setError(body);
    } finally {
      setWorking(null);
    }
    // The menu gave the focus back to ⋯, which stays enabled while Keep works; after the row redraws it is ⋯ still.
    requestAnimationFrame(() => more.current?.focus());
  };

  const remove = async () => {
    setWorking("delete");
    setError(null);
    try {
      const { response, error: refused } = await client.DELETE("/v1/files/{file_id}", { params: { path: { file_id: file.id } } });
      if (!response.ok) throw refused;
      handlers?.onDeleted(file, false);
    } catch (thrown) {
      const body = asErrorBody(thrown);
      if (body.error.code === "file.not_found") {
        handlers?.onDeleted(file, true);
        return;
      }
      setError(body);
      setConfirming(false);
      setWorking(null);
      requestAnimationFrame(() => more.current?.focus());
    }
  };

  const cancel = () => {
    setConfirming(false);
    requestAnimationFrame(() => more.current?.focus());
  };

  return (
    // Compact rows stack in a run's card: each is drawn 44 tall (`min-h-target`), so the Download targets meet and never overlap.
    <li data-file-id={file.id} className={cn("grid gap-stack-sm", compact ? "min-h-target content-center" : "border-b border-border pb-2 last:border-0 last:pb-0")}>
      {/* Icon, then the name with its size (wrapping under a long name), then the action, on one line: a Download that
          drops under its name on a phone reads as belonging to the next file (oaf-ui#174). On the full list, when
          Download and More cannot fit beside a name (a large text size on a phone), they go under it, from the row's
          start and More under Download if need be, still above the row's rule, so neither is pushed past the screen
          (oaf-ui#62, review #464 P2-4). */}
      <div className={cn("flex items-center gap-x-3", !compact && "flex-wrap justify-between gap-y-stack-xs")}>
        <FileText aria-hidden className="size-4 shrink-0 text-fg-muted" />
        <span className={cn("flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5", !compact && "basis-24")}>
          <span data-testid="artifact-name" className="text-sm break-all text-fg">
            {file.name}
          </span>
          <span className="text-xs text-fg-muted">{size.format(file.size / 1000)}</span>
          {/* A saved file with no content: the run wrote it, but it holds nothing. */}
          {file.state === "stored" && file.size === 0 && (
            <span data-testid="artifact-empty" className="text-xs font-medium text-fg">
              {t("runs.artifacts.empty_file")}
            </span>
          )}
          {/* When it goes, on the full list: kept, or the run's keep time (none while the run is live). */}
          {!compact && file.state === "stored" && file.pinned && (
            <Badge data-testid="artifact-kept" icon={Pin} className="self-center">
              {t("runs.artifacts.kept")}
            </Badge>
          )}
          {!compact && file.state === "stored" && !file.pinned && file.expires_at && (
            <span data-testid="artifact-expires" className="text-xs text-fg-muted">
              {t("runs.artifacts.deleted_on", { date: day.format(new Date(file.expires_at)) })}
            </span>
          )}
        </span>
        {file.state === "stored" ? (
          <span className={cn("flex shrink-0 items-center gap-1", !compact && "max-w-full flex-wrap")}>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              busy={busy}
              busyLabel={t("run_page.feedback.downloading")}
              onClick={() => void download()}
              aria-label={t("runs.artifacts.download_named", { name: file.name })}
            >
              <Download aria-hidden />
              {t("runs.artifacts.download")}
            </Button>
            {mayAct && (
              <Menu>
                <MenuTrigger asChild>
                  <Button
                    ref={more}
                    variant="ghost"
                    size="icon"
                    // Not disabled while Keep works: a disabled button drops the focus to the page (review #464 P1-1).
                    disabled={confirming}
                    aria-label={t("runs.artifacts.actions_named", { name: file.name })}
                  >
                    <MoreHorizontal aria-hidden />
                  </Button>
                </MenuTrigger>
                <MenuContent
                  align="end"
                  onCloseAutoFocus={(event) => {
                    if (!asking.current) return;
                    asking.current = false;
                    event.preventDefault();
                    question.current?.focus();
                  }}
                >
                  {manage.pin && (
                    <MenuItem onSelect={() => void togglePin()}>
                      {file.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                      {t(file.pinned ? "runs.artifacts.stop_keeping" : "runs.artifacts.keep")}
                    </MenuItem>
                  )}
                  {manage.pin && manage.del && <MenuSeparator />}
                  {manage.del && (
                    <MenuItem
                      onSelect={() => {
                        asking.current = true;
                        setConfirming(true);
                      }}
                    >
                      <Trash2 aria-hidden />
                      {t("runs.artifacts.delete")}…
                    </MenuItem>
                  )}
                </MenuContent>
              </Menu>
            )}
          </span>
        ) : (
          <span data-testid="artifact-state" className="max-w-1/2 shrink-0 text-right text-xs text-fg-muted">
            {t(stateKey(file.state, status, over))}
          </span>
        )}
      </div>
      {confirming && (
        // The question takes the focus as the menu closes: its words are read first and no button is the default; the
        // confirm is the normal primary, since the person chose to delete (COMPONENTS.md "Destructive button rule").
        <div
          ref={question}
          tabIndex={-1}
          role="group"
          aria-labelledby={questionId}
          onKeyDown={(event) => {
            // Escape cancels, as it does an alert (HIG alerts.md), and the focus goes back to ⋯.
            if (event.key === "Escape" && working !== "delete") {
              event.preventDefault();
              event.stopPropagation();
              cancel();
            }
          }}
          data-testid="artifact-delete-question"
          className="flex flex-wrap items-center justify-between gap-x-inline-lg gap-y-stack-sm rounded-md bg-surface-muted p-2 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <div className="grid min-w-0 gap-stack-xs wrap-anywhere">
            <p id={questionId} className="text-sm font-semibold text-fg">
              {t("runs.artifacts.delete_question", { name: file.name })}
            </p>
            <p className="text-xs text-fg-muted">{t(file.pinned ? "runs.artifacts.delete_body_kept" : "runs.artifacts.delete_body")}</p>
          </div>
          <div className="flex flex-wrap gap-inline-sm">
            <Button size="sm" variant="secondary" disabled={working === "delete"} onClick={cancel}>
              {t("runs.artifacts.cancel")}
            </Button>
            <Button size="sm" busy={working === "delete"} busyLabel={t("ds.busy.deleting")} onClick={() => void remove()}>
              <Trash2 aria-hidden />
              {t("runs.artifacts.delete_confirm")}
            </Button>
          </div>
        </div>
      )}
      {error && <ApiErrorMessage error={error} />}
    </li>
  );
}

/**
 * A run's files, read through `listFiles` with the run as owner. `over` is whether the run has ended. A
 * run writes its files while it runs, so while it has not ended the list is read again at the run page's
 * own cadence (`pollMs`), and once more when it ends; after that it is still. More pages follow
 * `next_cursor`. Every caller with the same run shares one query (`["run-files", runId]`).
 */
function useRunFiles(runId: string, over: boolean, pollMs: number, enabled = true) {
  const client = useApi();
  const files = useInfiniteQuery({
    queryKey: ["run-files", runId],
    enabled,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: FilePage) => last.next_cursor ?? undefined,
    refetchInterval: over ? false : pollMs,
    queryFn: (query): Promise<FilePage> =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/files", {
          signal,
          params: { query: { owner_kind: "run", owner_id: runId, limit: ARTIFACTS_PAGE, cursor } },
        });
        if (!data) throw error;
        return data;
      }, query.pageParam ?? undefined, { query }),
  });
  // The read at the end: what the run wrote in its last moments, after the last interval's read.
  const { refetch } = files;
  useEffect(() => {
    if (over && enabled) void refetch();
  }, [over, enabled, refetch]);
  return files;
}

/**
 * How many files the run kept (a deleted one aside), from the same shared read; `undefined` while it is
 * read or when it cannot be. A run that made a file made something (oaf-ui#142, A10).
 *
 * None kept on the pages read while more pages follow is not a count: the rest may hold one, so that is
 * `undefined` too, and nothing says the run ended without an answer above the way to its other files.
 */
export function useKeptFileCount(runId: string | null, over: boolean, pollMs: number = RUN_POLL_MS): number | undefined {
  const files = useRunFiles(runId ?? "", over, pollMs, runId !== null);
  if (!files.isSuccess) return undefined;
  const kept = files.data.pages.flatMap((page) => page.items).filter((file) => file.state !== "tombstoned").length;
  return kept === 0 && files.hasNextPage ? undefined : kept;
}

/**
 * **Under the answer, a pointer to the run's files** (oaf-ui#122; runs step 2, one place per component): how many
 * files the run kept, and a button to their one list, in the run summary (`onShowAll`). Nothing while there are
 * none or while the list is being read; "at least" while more pages follow. `level` is the heading's: 3 under the
 * "Answer" h2, 2 when the run left files and no answer.
 */
export function RunAnswerFiles({
  runId,
  over,
  pollMs = RUN_POLL_MS,
  level = 3,
  onShowAll,
}: {
  runId: string;
  over: boolean;
  pollMs?: number;
  level?: 2 | 3;
  onShowAll: () => void;
}) {
  const t = useT();
  const files = useRunFiles(runId, over, pollMs);
  const kept = (files.data?.pages.flatMap((page) => page.items) ?? []).filter((file) => file.state !== "tombstoned");
  if (kept.length === 0 && !files.hasNextPage) return null;
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div data-testid="run-answer-files" className="grid gap-1 border-t border-border pt-3">
      <Heading className={level === 2 ? "text-lg font-semibold text-fg" : "text-sm font-semibold text-fg"}>{t("runs.artifacts.title")}</Heading>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg">
        {kept.length === 0 ? t("run_page.files.kept_some") : t(files.hasNextPage ? "run_page.files.kept_more" : "run_page.files.kept", { count: kept.length })}
        <Button variant="link" size="sm" className="h-auto px-0" onClick={onShowAll} data-testid="run-answer-files-more">
          {t("run_page.files.more")}
        </Button>
      </p>
    </div>
  );
}

/** How many of a run's files its live card lists; the rest are on the run page. */
export const CARD_FILES = 3;

/**
 * **A run card's files** (oaf-ui#174): once the run has ended, the first `CARD_FILES` it kept or tried to keep,
 * each with its name, size and Download (or why it was not saved), and the way to the rest on the run page. Read
 * only once the run is over, so the card does not jump while it works and a file still being written is never
 * offered. A deleted file is left out, as it is beside the run page's answer. Nothing while there are none.
 */
export function RunCardFiles({ runId, over, status, pollMs = RUN_POLL_MS }: { runId: string; over: boolean; status?: RunStatus; pollMs?: number }) {
  const t = useT();
  const files = useRunFiles(runId, over, pollMs, over);
  const headingId = `run-card-files-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  if (!over) return null;
  const shown = (files.data?.pages.flatMap((page) => page.items) ?? []).filter((file) => file.state !== "tombstoned");
  if (shown.length === 0) return null;
  const more = shown.length > CARD_FILES || files.hasNextPage;
  return (
    <section aria-labelledby={headingId} data-testid="run-card-files" className="grid gap-stack-sm border-t border-border pt-3">
      <h3 id={headingId} className="text-sm font-semibold text-fg">
        {t("runs.artifacts.title")}
      </h3>
      {/* Named once, by its section: a list labelled too would be said twice ("Files, region", "Files, list"). */}
      <ul className="grid">
        {shown.slice(0, CARD_FILES).map((file) => (
          <FileRow key={file.id} file={file} status={status} over={over} compact />
        ))}
      </ul>
      {more && (
        // A link on its own line is a control: the 44 px target (TOKENS.md "Sizes").
        <ActionLink href={`/runs/${encodeURIComponent(runId)}`} data-testid="run-card-files-all" className="w-fit font-medium underline">
          {files.hasNextPage ? t("runs.live.files_all_more") : t("runs.live.files_all", { count: shown.length })}
        </ActionLink>
      )}
    </section>
  );
}

/** A date already behind us: a file let go after it goes at the sweep's next pass, not on a date to name. */
function hasPassed(iso: string): boolean {
  return new Date(iso).getTime() <= Date.now();
}

/** **The one list, in the run summary**: every file in every state, with "Show more" through `next_cursor`, and Keep and Delete. */
export function RunArtifacts({ runId, over, status, pollMs = RUN_POLL_MS, sectionId }: { runId: string; over: boolean; status?: RunStatus; pollMs?: number; sectionId?: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const queryClient = useQueryClient();
  // Not `useMyActions`: the run page paints a run's first status as it comes, so the menu waits for the roles, not the page.
  const actions = useMyActionsWhenRead();
  const manage: FileManage = { pin: actions.has(FILE_PIN), del: actions.has(FILE_DELETE) };
  const files = useRunFiles(runId, over, pollMs);
  const items = files.data?.pages.flatMap((page) => page.items);
  const heading = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState("");
  const day = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  // The run's keep time, which every file of the run shares (M9 pushes it to its files once the run ends).
  const until = items?.find((file) => file.expires_at !== null)?.expires_at ?? null;

  /** Puts `change` over the cached pages, so the row shows the answer at once without reading the list again. */
  const edit = (change: (items: FileMeta[]) => FileMeta[]) =>
    queryClient.setQueryData<InfiniteData<FilePage>>(["run-files", runId], (data) => data && { ...data, pages: data.pages.map((page) => ({ ...page, items: change(page.items) })) });

  const handlers: RowHandlers = {
    manage,
    onChanged: (file) => {
      edit((rows) => rows.map((row) => (row.id === file.id ? file : row)));
      if (file.pinned) setNotice(t("runs.artifacts.kept_done", { name: file.name }));
      else if (file.expires_at === null) setNotice(t("runs.artifacts.unkept_live", { name: file.name }));
      else if (hasPassed(file.expires_at)) setNotice(t("runs.artifacts.unkept_past", { name: file.name }));
      else setNotice(t("runs.artifacts.unkept_done", { name: file.name, date: day.format(new Date(file.expires_at)) }));
    },
    onDeleted: (file, already) => {
      // The API leaves a deleted file out of the list from now on: it is dropped here too, not read again.
      edit((rows) => rows.filter((row) => row.id !== file.id));
      setNotice(t(already ? "runs.artifacts.already_deleted" : "runs.artifacts.deleted", { name: file.name }));
      requestAnimationFrame(() => heading.current?.focus());
    },
  };

  return (
    <section aria-label={t("runs.artifacts.title")} className="grid gap-2">
      <h3
        ref={heading}
        id={sectionId}
        tabIndex={-1}
        className="w-fit rounded-sm text-sm font-semibold text-fg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {t("runs.artifacts.title")}
      </h3>
      {/* When the run's files go, and that Keep holds one back: said once, for the person who can keep. */}
      {over && manage.pin && until && items?.some((file) => file.state === "stored") && (
        <p data-testid="artifacts-until" className="max-w-prose text-xs text-fg-muted">
          {t("runs.artifacts.deleted_with_run", { date: day.format(new Date(until)) })}
        </p>
      )}
      {files.isError && <ApiErrorMessage error={asErrorBody(files.error)} />}
      {items && items.length === 0 && (files.hasNextPage ? <NothingHereYet /> : <p className="text-sm text-fg-muted">{t("runs.artifacts.none")}</p>)}
      {items && items.length > 0 && (
        <ul aria-label={t("runs.artifacts.title")} className="grid gap-2">
          {items.map((file) => (
            <FileRow key={file.id} file={file} status={status} over={over} handlers={handlers} />
          ))}
        </ul>
      )}
      {files.hasNextPage && (
        <Button variant="secondary" size="sm" className="w-fit" busy={files.isFetchingNextPage} busyLabel={t("ds.busy.loading")} onClick={() => void files.fetchNextPage()}>
          {t("runs.artifacts.load_more")}
        </Button>
      )}
      {/* What Keep, Stop keeping or Delete did, in the page rather than a toast (HIG feedback.md). */}
      <p role="status" data-testid="artifacts-notice" className={cn("text-sm text-fg", notice === "" && "sr-only")}>
        {notice}
      </p>
    </section>
  );
}
