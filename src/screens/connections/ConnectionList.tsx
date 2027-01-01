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
 * - **600 to 959 px:** name · state · action; the time leaves the row, as the mockup draws it.
 * - **Under 600 px:** each row stacks: the name and the action on the first line, the state under them,
 *   so nothing is cut at the right edge (the table this replaces cut "Last tested" at 390 px).
 *
 * **Text size (oaf-ui#452, WCAG 1.4.4 and 1.4.10).** The columns also need room measured in text, not only
 * in pixels: the three columns need the list to be 33rem wide and the four need 45rem (at the default size
 * that is 528 and 720 px, under the narrowest list the two widths above give, so nothing moves). At 200 % text the
 * list would be 1056 and 1440 px, so the row stacks instead of squeezing the name between columns that keep
 * their width; in the stack the action goes under the name as soon as the name would have less than 7rem.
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
    // The wrapper is what the columns measure: a grid cannot ask about its own width.
    <div className="@container/list">
      <ul
        aria-label={label}
        className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-lg border border-border bg-surface tablet:@min-[33rem]/list:grid-cols-[minmax(0,1fr)_auto_auto] desktop:@min-[45rem]/list:grid-cols-[minmax(0,1fr)_auto_auto_auto]"
      >
        {children}
      </ul>
    </div>
  );
}

export function ConnectionRow({
  title,
  meta,
  state,
  when,
  side,
  below,
}: {
  title: ReactNode;
  meta?: ReactNode;
  state: ReactNode;
  when?: ReactNode;
  side?: ReactNode;
  /** A line across the whole row under it: what the thing holds (an MCP server's tools), folded. */
  below?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-1.5 border-border px-4 py-3 not-first:border-t focus-within:bg-surface-hover hover:bg-surface-hover tablet:col-span-full tablet:@min-[33rem]/list:grid tablet:@min-[33rem]/list:grid-cols-subgrid">
      <div className="order-1 col-start-1 row-start-1 grid min-w-0 flex-[1_1_7rem] gap-stack-xs">
        <div className="min-w-0 font-medium wrap-anywhere text-fg">{title}</div>
        {meta && <p className="text-sm wrap-anywhere text-fg-muted">{meta}</p>}
      </div>
      <div className="order-3 col-span-2 row-start-2 flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1 tablet:col-span-1 tablet:col-start-2 tablet:row-start-1">{state}</div>
      {when && <p className="hidden text-sm whitespace-nowrap text-fg-muted desktop:@min-[45rem]/list:col-start-3 desktop:@min-[45rem]/list:row-start-1 desktop:@min-[45rem]/list:block">{when}</p>}
      <div className="order-2 col-start-2 row-start-1 ml-auto flex max-w-full flex-wrap items-center justify-end gap-2 tablet:@min-[33rem]/list:col-start-3 tablet:@min-[33rem]/list:ml-0 desktop:@min-[45rem]/list:col-start-4">{side}</div>
      {below && <div className="order-4 col-span-full row-start-3 min-w-0 basis-full tablet:row-start-2">{below}</div>}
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
          <Button variant="danger" busy={busy} busyLabel={t("ds.busy.deleting")} onClick={() => void confirm()}>
            {submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
