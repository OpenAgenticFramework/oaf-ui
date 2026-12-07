// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Previous and next over a cursor-paged list (the kernel's `Page`: `items` and `next_cursor`).
 *
 * A cursor only goes forward, so going back is remembered rather than asked for: `usePager` keeps the
 * cursor of every page already passed, and "previous" pops one. Changing what the list is filtered
 * on starts again from the first page, because a cursor minted for one filter means nothing under
 * another.
 */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";

export interface Pager {
  /** The cursor of the page on screen; `undefined` is the first page. */
  cursor: string | undefined;
  hasPrevious: boolean;
  next(cursor: string): void;
  previous(): void;
}

/** `filterKey` is anything that identifies the filter: when it changes, the pager is back at page one. */
export function usePager(filterKey: string): Pager {
  const [state, setState] = useState<{ key: string; trail: (string | undefined)[] }>({ key: filterKey, trail: [undefined] });
  // Reset during render rather than in an effect, so no request is ever made with a cursor that
  // belongs to the previous filter.
  const trail = state.key === filterKey ? state.trail : [undefined];
  if (state.key !== filterKey) setState({ key: filterKey, trail });
  return {
    cursor: trail[trail.length - 1],
    hasPrevious: trail.length > 1,
    next: (cursor) => setState({ key: filterKey, trail: [...trail, cursor] }),
    previous: () => setState({ key: filterKey, trail: trail.length > 1 ? trail.slice(0, -1) : trail }),
  };
}

export function PagerControls({ pager, nextCursor, busy }: { pager: Pager; nextCursor: string | null | undefined; busy?: boolean }) {
  const t = useT();
  if (!pager.hasPrevious && !nextCursor) return null;
  return (
    <nav aria-label={t("ds.paging.label")} className="flex items-center justify-end gap-2">
      <Button variant="secondary" size="sm" disabled={!pager.hasPrevious || busy} onClick={pager.previous}>
        <ChevronLeft aria-hidden />
        {t("ds.paging.previous")}
      </Button>
      <Button variant="secondary" size="sm" disabled={!nextCursor || busy} onClick={() => nextCursor && pager.next(nextCursor)}>
        {t("ds.paging.next")}
        <ChevronRight aria-hidden />
      </Button>
    </nav>
  );
}
