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
 */
import { useInfiniteQuery } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { readPage } from "../../api/paging";
import { RUN_POLL_MS } from "../../api/poll";
import { useApi, useSessionHolder } from "../../api/react";
import type { components } from "../../api/schema";
import type { RunStatus } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { ActionLink } from "../../ds/patterns/ActionLink";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { NothingHereYet } from "../shared/Pager";
import { safeHttpUrl } from "./events";

type FileMeta = components["schemas"]["FileMeta"];
type FilePage = components["schemas"]["FilePage"];

/** One screenful of a run's files; `listFiles` allows 1..200. */
export const ARTIFACTS_PAGE = 50;

/** `url` when it is an absolute `http(s)` address on the same origin as `apiBaseUrl`, else `null`. */
export function sameOriginLink(url: unknown, apiBaseUrl: string): string | null {
  const safe = safeHttpUrl(url);
  if (safe === null) return null;
  return new URL(safe).origin === new URL(apiBaseUrl).origin ? safe : null;
}

/** Sends the browser to a download link without leaving the page (the answer is an attachment). */
function follow(url: string): void {
  const a = document.createElement("a");
  a.href = url;
  // The link's own credential is in its query; neither header would add anything but a leak.
  a.rel = "noopener noreferrer";
  a.click();
}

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

function FileRow({ file, status, over, compact = false }: { file: FileMeta; status?: RunStatus; over: boolean; compact?: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const session = useSessionHolder();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const size = new Intl.NumberFormat(i18n.language, { style: "unit", unit: "kilobyte", unitDisplay: "short", maximumFractionDigits: 1 });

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

  return (
    // Compact rows stack in a run's card: each is drawn 44 tall (`min-h-target`), so the Download targets meet and never overlap.
    <li data-file-id={file.id} className={cn("grid gap-stack-sm", compact ? "min-h-target content-center" : "border-b border-border pb-2 last:border-0 last:pb-0")}>
      {/* Icon, then the name with its size (wrapping under a long name), then the action, on one line at any width:
          a Download that drops under its name on a phone reads as belonging to the next file (oaf-ui#174). */}
      <div className="flex items-center gap-x-3">
        <FileText aria-hidden className="size-4 shrink-0 text-fg-muted" />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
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
        </span>
        {file.state === "stored" ? (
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
        ) : (
          <span data-testid="artifact-state" className="max-w-[45%] shrink-0 text-right text-xs text-fg-muted">
            {t(stateKey(file.state, status, over))}
          </span>
        )}
      </div>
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

/** **The one list, in the run summary**: every file in every state, with "Show more" through `next_cursor`. */
export function RunArtifacts({ runId, over, status, pollMs = RUN_POLL_MS, sectionId }: { runId: string; over: boolean; status?: RunStatus; pollMs?: number; sectionId?: string }) {
  const t = useT();
  const files = useRunFiles(runId, over, pollMs);
  const items = files.data?.pages.flatMap((page) => page.items);

  return (
    <section aria-label={t("runs.artifacts.title")} className="grid gap-2">
      <h3 id={sectionId} tabIndex={-1} className="text-sm font-semibold text-fg outline-none">
        {t("runs.artifacts.title")}
      </h3>
      {files.isError && <ApiErrorMessage error={asErrorBody(files.error)} />}
      {items && items.length === 0 && (files.hasNextPage ? <NothingHereYet /> : <p className="text-sm text-fg-muted">{t("runs.artifacts.none")}</p>)}
      {items && items.length > 0 && (
        <ul aria-label={t("runs.artifacts.title")} className="grid gap-2">
          {items.map((file) => (
            <FileRow key={file.id} file={file} status={status} over={over} />
          ))}
        </ul>
      )}
      {files.hasNextPage && (
        <Button variant="secondary" size="sm" className="w-fit" busy={files.isFetchingNextPage} busyLabel={t("ds.busy.loading")} onClick={() => void files.fetchNextPage()}>
          {t("runs.artifacts.load_more")}
        </Button>
      )}
    </section>
  );
}
