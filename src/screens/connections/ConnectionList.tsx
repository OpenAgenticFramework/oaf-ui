// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The rows every Connections section lists its things in** (mockup V4, oaf-ui#132; audit W11).
 *
 * One row: the name with a line under it saying what it is · its state (a badge, and the reason when
 * something is wrong) · when it was last tested or used · the row's one action or its ⋯ menu. The
 * columns line up from row to row (a subgrid), and the list fills the page's list width.
 *
 * - **960 px and up:** the four columns.
 * - **600 to 959 px:** name · state · action; the time leaves the row, as the mockup draws it (it is on
 *   the thing's own page, or one test away).
 * - **Under 600 px:** each row stacks: the name and the action on the first line, the state under them,
 *   so nothing is cut at the right edge (the table this replaces cut "Last tested" at 390 px).
 *
 * A list, not a table: there are no column headings to read across, and each row reads as one sentence
 * to a screen reader ("Main provider, OpenAI, Key works, tested 2 hours ago, Actions for Main provider").
 */
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";

export function ConnectionList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul
      aria-label={label}
      className="grid overflow-hidden rounded-lg border border-border bg-surface tablet:grid-cols-[minmax(0,1fr)_auto_auto] desktop:grid-cols-[minmax(0,1fr)_auto_auto_auto]"
    >
      {children}
    </ul>
  );
}

export function ConnectionRow({
  title,
  meta,
  state,
  when,
  side,
  below,
  testId,
}: {
  title: ReactNode;
  meta?: ReactNode;
  state: ReactNode;
  when?: ReactNode;
  side?: ReactNode;
  /** A line across the whole row under it: what the thing holds (an MCP server's tools), folded. */
  below?: ReactNode;
  testId?: string;
}) {
  return (
    <li
      data-testid={testId}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1.5 border-border px-4 py-3 not-first:border-t focus-within:bg-surface-hover hover:bg-surface-hover tablet:col-span-full tablet:grid-cols-subgrid"
    >
      <div className="col-start-1 row-start-1 grid min-w-0 gap-0.5">
        <div className="min-w-0 font-medium wrap-anywhere text-fg">{title}</div>
        {meta && <p className="text-sm wrap-anywhere text-fg-muted">{meta}</p>}
      </div>
      <div className="col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 tablet:col-span-1 tablet:col-start-2 tablet:row-start-1">{state}</div>
      {when && <p className="hidden text-sm whitespace-nowrap text-fg-muted desktop:col-start-3 desktop:row-start-1 desktop:block">{when}</p>}
      <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 tablet:col-start-3 desktop:col-start-4">{side}</div>
      {below && <div className="col-span-full row-start-3 min-w-0 tablet:row-start-2">{below}</div>}
    </li>
  );
}

/** An address as people say it: its host and port, the scheme and path left out. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

/** A badge's reason, beside it: "team@acme.com no longer gives OAF access". */
export function StateReason({ children }: { children: ReactNode }) {
  return <span className="text-xs wrap-anywhere text-fg-muted">{children}</span>;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400],
  ["month", 30 * 86_400],
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
];

/** "2 hours ago", "yesterday", "now": the largest whole unit since `at`, in `language`. */
export function sinceNow(at: string, language: string, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const seconds = Math.round((Date.parse(at) - now) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.trunc(seconds / size), unit);
  }
  return rtf.format(0, "second");
}

/**
 * "Tested 2 hours ago" / "Never tested": `doneKey` takes `{when}`. The exact time is the `<time>`'s
 * `dateTime` and its tooltip.
 */
export function RowWhen({ at, doneKey, neverKey }: { at: string | null | undefined; doneKey: string; neverKey: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (!at) return <>{t(neverKey)}</>;
  const exact = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(at));
  return (
    <time dateTime={at} title={exact}>
      {t(doneKey, { when: sinceNow(at, i18n.language) })}
    </time>
  );
}

/**
 * **Removing asks first** (decision 20: a confirm is a short dialog). It says what stops, and a refusal
 * keeps it open with the reason, so nothing is assumed gone that is not.
 */
export function ConfirmRemove({ title, body, submit, onConfirm, onClose }: { title: string; body: string; submit: string; onConfirm(): Promise<void>; onClose(): void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{body}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t("ds.cancel")}
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void confirm()}>
            {submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
