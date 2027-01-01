// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → Export data** (oaf-ui#60): a copy of the whole workspace as one file. A section of the settings page
 * (`Settings.tsx`), offered only to whoever holds `tenancy.export`, which M02 gives the owner alone; it still works
 * while the workspace is suspended.
 *
 * What the service allows decides the screen (oaf-api `m02_tenancy/service.py` and `export.py`):
 *
 * - **What goes in the file is said before the button**, and what does not: the file holds every person's email,
 *   and no secret value (HIG `privacy.md`; `writing.md`). The list follows `export.py`'s docstring.
 * - **`createTenantExport` answers the export's id and nothing reads it back by any other way**: there is no list
 *   and no "current" read (oaf-api#216). So the id is kept in this browser, per workspace, and read again when the
 *   section opens (the user's answer to the mockup's question, 2027-01-01). Another browser cannot see it. It is
 *   kept only while the export is unfinished: once it is done or failed it is shown on that visit and forgotten, so
 *   an old result is not brought back on every visit (review-440 P1-1).
 * - **One export at a time**: a second start is `tenant.export_in_progress`, said by its own words with what it most
 *   likely means (one started elsewhere) and that this page cannot show it.
 * - **No progress figure**: the export is `queued`, `running`, `done` or `failed`, so the wait is an indeterminate
 *   indicator with when it started and that the page may be left (HIG `loading.md`, `progress-indicators.md`). It is
 *   read every few seconds while it is not finished, and the icon stands still under reduced motion.
 * - **Each read of a finished export issues a new 15-minute link**, so Download reads it again and follows that link,
 *   on OAF's own origin only (as a run's files do).
 * - **A failed export says why by its `error_key`** (`file.too_large` when the file passes 256 MB) and offers to try
 *   again.
 *
 * Loaded with its section, with its own words (`lazy/exportData.json`).
 */
import { useQuery } from "@tanstack/react-query";
import { Check, CircleAlert, CircleCheck, Download, LoaderCircle, Minus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { followDownload, sameOriginLink } from "../../api/downloadLink";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useCurrentTenant, useSessionHolder } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/exportData.json";
import { LiveSentence } from "./LiveSentence";

addCatalogue(words);

type TenantExport = components["schemas"]["TenantExport"];

/** How often an unfinished export is read again. */
export const EXPORT_POLL_MS = 3_000;
const INCLUDED = ["settings", "people", "definitions", "runs"] as const;
const LEFT_OUT = ["secrets", "teams", "files"] as const;

/** Where this browser keeps the export it started in a workspace (`{ id, started_at }`). */
export const exportStorageKey = (tenantId: string) => `oaf.tenantExport.${tenantId}`;
type Kept = { id: string; started_at: string };

function readKept(key: string): Kept | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(key) ?? "null") as Partial<Kept> | null;
    return raw && typeof raw.id === "string" && typeof raw.started_at === "string" ? { id: raw.id, started_at: raw.started_at } : null;
  } catch {
    return null;
  }
}

function keep(key: string, kept: Kept | null): void {
  try {
    if (kept) window.localStorage.setItem(key, JSON.stringify(kept));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage refused (private mode, full): the export still runs; this page just will not find it again.
  }
}

export default function ExportData({ pollMs = EXPORT_POLL_MS }: { pollMs?: number }) {
  const t = useT();
  const client = useApi();
  const tenant = useCurrentTenant();
  const storageKey = exportStorageKey(tenant.id);
  const [stored, setStored] = useState<Kept | null>(() => readKept(storageKey));
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<ApiErrorBody | null>(null);
  // The export started on this visit: until its first read answers, it is said to be preparing.
  const [startedHere, setStartedHere] = useState<string | null>(null);

  const current = useQuery({
    queryKey: ["tenant-export", stored?.id ?? ""],
    enabled: stored !== null,
    retry: false,
    queryFn: async (): Promise<TenantExport | null> => {
      const { data, error, response } = await client.GET("/v1/tenant/exports/{export_id}", { params: { path: { export_id: stored!.id } } });
      if (data) {
        // Finished: shown on this visit (Download reads it by the id in hand), not on the next one.
        if (data.state === "done" || data.state === "failed") keep(storageKey, null);
        return data;
      }
      // The export this browser kept is not there any more: it is forgotten, and the page says so.
      if (response.status === 404) {
        keep(storageKey, null);
        return null;
      }
      throw error;
    },
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      return state === "queued" || state === "running" ? pollMs : false;
    },
  });
  const lost = stored !== null && current.data === null;
  const kept = lost ? null : stored;

  const start = async () => {
    if (starting) return;
    setStarting(true);
    setStartError(null);
    try {
      const { data, error } = await client.POST("/v1/tenant/exports");
      if (!data) throw error;
      const next = { id: data.id, started_at: new Date().toISOString() };
      keep(storageKey, next);
      setStartedHere(next.id);
      setStored(next);
    } catch (thrown) {
      setStartError(asErrorBody(thrown));
    } finally {
      setStarting(false);
    }
  };

  const exp = kept ? current.data : undefined;
  const unfinished = kept !== null && (exp?.state === "queued" || exp?.state === "running" || (exp === undefined && startedHere === kept.id));
  const said =
    current.isError || !kept
      ? null
      : unfinished
        ? t("exportData.running_title")
        : exp?.state === "done"
          ? t("exportData.done_title")
          : exp?.state === "failed"
            ? t("exportData.failed_title")
            : null;
  const prepare = (
    <Button className="w-fit max-sm:w-full" busy={starting} busyLabel={t("exportData.preparing")} onClick={() => void start()}>
      {t("exportData.prepare")}
    </Button>
  );

  return (
    <section className="grid gap-4" aria-labelledby="export-title">
      <h2 id="export-title" className="flex min-h-control-md items-center text-base font-semibold text-fg">
        {t("exportData.title")}
      </h2>
      <p className="max-w-prose text-sm text-fg-muted">{t("exportData.intro")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <WhatList title={t("exportData.includes")} items={INCLUDED.map((k) => t(`exportData.include.${k}`))} included />
        <WhatList title={t("exportData.leaves_out")} items={LEFT_OUT.map((k) => t(`exportData.leave_out.${k}`))} included={false} />
      </div>
      <p className="max-w-prose text-sm text-fg-muted">{t("exportData.format")}</p>
      <LiveSentence text={said} testId="export-said" />
      {lost && <p className="text-sm text-fg">{t("exportData.lost")}</p>}
      {current.isError && <ApiErrorBanner error={asErrorBody(current.error)} onRetry={() => void current.refetch()} />}
      {kept && unfinished && !current.isError && <Running startedAt={kept.started_at} />}
      {kept && exp?.state === "done" && <Ready exportId={exp.id} onAgain={() => void start()} starting={starting} />}
      {kept && exp?.state === "failed" && <Failed errorKey={exp.error_key} onRetry={() => void start()} starting={starting} />}
      {startError && (
        <div className="grid gap-1">
          <ApiErrorMessage error={startError} />
          {startError.error.code === "tenant.export_in_progress" && <p className="max-w-prose text-sm text-fg-muted">{t("exportData.busy_next")}</p>}
        </div>
      )}
      {/* A read that fails for another reason than "not found" still leaves a way to start a new one. */}
      {(!kept || current.isError) && prepare}
    </section>
  );
}

function WhatList({ title, items, included }: { title: string; items: string[]; included: boolean }) {
  const id = included ? "export-includes" : "export-leaves-out";
  return (
    <div className="grid content-start gap-2 rounded-lg border border-border bg-surface p-4">
      <h3 id={id} className="text-sm font-semibold text-fg">
        {title}
      </h3>
      <ul aria-labelledby={id} className="grid gap-1.5 text-sm">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-inline-xs">
            {included ? (
              <Check aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-success" />
            ) : (
              <Minus aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-fg-muted" />
            )}
            <span className={included ? "text-fg" : "text-fg-muted"}>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function useWhen() {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  return (iso: string) => format.format(new Date(iso));
}

const STATE_BOX = "grid max-w-content gap-3 rounded-lg border border-border bg-surface p-4";

function Running({ startedAt }: { startedAt: string }) {
  const t = useT();
  const when = useWhen();
  return (
    <div className={STATE_BOX} data-export-state="running">
      <p className="inline-flex items-center gap-inline-xs text-sm font-semibold text-fg">
        <LoaderCircle aria-hidden className="size-icon-sm shrink-0 animate-spin text-fg-muted motion-reduce:animate-none" />
        {t("exportData.running_title")}
      </p>
      <p className="text-sm text-fg-muted">{t("exportData.started_at", { when: when(startedAt) })}</p>
      <p className="max-w-prose text-sm text-fg-muted">{t("exportData.running_body")}</p>
    </div>
  );
}

function Ready({ exportId, onAgain, starting }: { exportId: string; onAgain(): void; starting: boolean }) {
  const t = useT();
  const client = useApi();
  const session = useSessionHolder();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  // A new link for each download: the one an earlier read gave may have run out (15 minutes).
  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.GET("/v1/tenant/exports/{export_id}", { params: { path: { export_id: exportId } } });
      if (!data) throw refused;
      const url = sameOriginLink(data.download_url, session.baseUrl);
      if (url === null) {
        const code = "exportData.link_refused";
        setError({ error: { code, message: code, message_key: code, details: {}, request_id: exportId } });
        return;
      }
      followDownload(url);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={STATE_BOX} data-export-state="done">
      <p className="inline-flex items-center gap-inline-xs text-sm font-semibold text-fg">
        <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0 text-success" />
        {t("exportData.done_title")}
      </p>
      <p className="font-mono text-xs text-fg-muted">{exportId}</p>
      <p className="inline-flex max-w-prose items-start gap-inline-xs text-sm text-fg">
        <CircleAlert aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-warning" />
        {t("exportData.done_note")}
      </p>
      {error && <ApiErrorMessage error={error} />}
      <div className="flex flex-wrap gap-2 max-sm:flex-col max-sm:[&>button]:w-full">
        <Button busy={busy} busyLabel={t("exportData.downloading")} onClick={() => void download()}>
          <Download aria-hidden />
          {t("exportData.download")}
        </Button>
        <Button variant="secondary" busy={starting} busyLabel={t("exportData.preparing")} onClick={onAgain}>
          <RefreshCw aria-hidden />
          {t("exportData.again")}
        </Button>
      </div>
      <p className="text-sm text-fg-muted">{t("exportData.footnote")}</p>
    </div>
  );
}

function Failed({ errorKey, onRetry, starting }: { errorKey: string | null; onRetry(): void; starting: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const key = errorKey ? `errors.${errorKey}` : null;
  return (
    <div className={STATE_BOX} data-export-state="failed">
      <p className="inline-flex items-center gap-inline-xs text-sm font-semibold text-fg">
        <CircleAlert aria-hidden className="size-icon-sm shrink-0 text-danger" />
        {t("exportData.failed_title")}
      </p>
      {key && i18n.exists(key) && <p className="text-sm text-fg">{t(key)}</p>}
      <p className="max-w-prose text-sm text-fg-muted">
        {errorKey === "file.too_large" && `${t("exportData.failed_limit")} `}
        {t("exportData.failed_again")}
      </p>
      <Button variant="secondary" className="w-fit max-sm:w-full" busy={starting} busyLabel={t("exportData.preparing")} onClick={onRetry}>
        <RefreshCw aria-hidden />
        {t("exportData.retry")}
      </Button>
    </div>
  );
}
