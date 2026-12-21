// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The runs list's pager** (mockup V1): which runs are on screen ("1–25, newest first") and Newer /
 * Older. The service pages with a cursor that only goes forward, so this is `usePager` (the shared
 * trail of cursors already passed) plus the number of the page on screen, which the range needs and
 * the shared pager does not keep. A filter change starts again from page one, as there.
 */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../../ds/components/button";
import { LOADING_DELAY_MS, LoadingLabel, useElapsed } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { usePager, type Pager } from "../shared/Pager";

export interface RunsPager extends Pager {
  /** 0 for the first page. */
  index: number;
}

export function useRunsPager(filterKey: string): RunsPager {
  const pager = usePager(filterKey);
  const [state, setState] = useState({ key: filterKey, index: 0 });
  const index = state.key === filterKey ? state.index : 0;
  if (state.key !== filterKey) setState({ key: filterKey, index: 0 });
  return {
    ...pager,
    index,
    next: (cursor) => {
      pager.next(cursor);
      setState({ key: filterKey, index: index + 1 });
    },
    previous: () => {
      pager.previous();
      setState({ key: filterKey, index: Math.max(0, index - 1) });
    },
  };
}

/**
 * The range on screen and the two buttons. Nothing when one page holds every run. A button that
 * cannot go anywhere stays in place, disabled, so the other does not jump.
 *
 * While a page is being read for longer than `LOADING_DELAY_MS` the range gives way to "Loading" with
 * the activity spinner (feedback states, loading A); the quick refresh every few seconds says nothing.
 */
export function RunsPagerControls({
  pager,
  pageSize,
  shown,
  nextCursor,
  busy,
  paging = busy,
}: {
  pager: RunsPager;
  pageSize: number;
  shown: number;
  nextCursor: string | null | undefined;
  busy?: boolean;
  /** A page the person asked for is being read (not the refresh of the page on screen): only then "Loading". */
  paging?: boolean;
}) {
  const t = useT();
  const id = useId();
  if (!pager.hasPrevious && !nextCursor) return null;
  const from = pager.index * pageSize + 1;
  return (
    <nav aria-label={t("runs.list_v1.pager")} className="flex flex-wrap items-center justify-between gap-inline-md" data-testid="runs-pager">
      <div className="flex flex-wrap items-center gap-inline-md">
        <p id={`${id}-range`} className="text-caption text-fg-muted">
          {t("runs.list_v1.range", { from, to: from + Math.max(shown, 1) - 1 })}
        </p>
        {paging && <SlowPage />}
      </div>
      <div className="flex items-center gap-inline-xs">
        <Button variant="ghost" size="sm" disabled={!pager.hasPrevious || busy} onClick={pager.previous} aria-describedby={`${id}-range`}>
          <ChevronLeft aria-hidden />
          {t("runs.list_v1.newer")}
        </Button>
        <Button variant="secondary" size="sm" disabled={!nextCursor || busy} onClick={() => nextCursor && pager.next(nextCursor)}>
          {t("runs.list_v1.older")}
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}

/** "Loading" once a page read has taken longer than a blink; mounted only while it is read. */
function SlowPage() {
  const slow = useElapsed(LOADING_DELAY_MS);
  return slow ? (
    <span data-testid="runs-pager-loading">
      <LoadingLabel />
    </span>
  ) : null;
}
