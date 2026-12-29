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
import { cn } from "../../ds/cn";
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

/**
 * Previous and next. `busy`: the list is being read. Feedback states (F-024): the button the person
 * pressed shows that its page is on the way (busy: the activity tint, a spinner and "Loading", focus
 * kept), where before both buttons only dimmed, and dimmed on every background refresh too. A refresh
 * nobody asked for leaves them as they are. At either end of the list its button is simply disabled.
 */
export function PagerControls({ pager, nextCursor, busy = false }: { pager: Pager; nextCursor: string | null | undefined; busy?: boolean }) {
  const t = useT();
  const [press, setPress] = useState<{ to: "previous" | "next"; from: string | undefined } | null>(null);
  // The press is over once its page is on screen: the cursor moved and nothing is being read (a page
  // already in the cache needs no read at all).
  if (press && !busy && pager.cursor !== press.from) setPress(null);
  const pressed = press?.to ?? null;
  if (!pager.hasPrevious && !nextCursor && pressed === null) return null;
  const loading = t("ds.busy.loading");
  return (
    <nav aria-label={t("ds.paging.label")} className="flex items-center justify-end gap-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={!pager.hasPrevious && pressed !== "previous"}
        busy={pressed === "previous"}
        busyLabel={loading}
        onClick={() => {
          setPress({ to: "previous", from: pager.cursor });
          pager.previous();
        }}
      >
        <ChevronLeft aria-hidden />
        {t("ds.paging.previous")}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={!nextCursor && pressed !== "next"}
        busy={pressed === "next"}
        busyLabel={loading}
        onClick={() => {
          if (!nextCursor) return;
          setPress({ to: "next", from: pager.cursor });
          pager.next(nextCursor);
        }}
      >
        {t("ds.paging.next")}
        <ChevronRight aria-hidden />
      </Button>
    </nav>
  );
}

/**
 * Said where the rows would be when a page came back with none but more after it, once `readPage`
 * stopped following: the list is not empty, the rest is further on. Plain text, not a live region, so
 * nothing new is announced; the pager or "Load more" below it is the way on.
 */
export function NothingHereYet({ className }: { className?: string }) {
  const t = useT();
  return (
    <p className={cn("text-sm text-fg-muted", className)} data-testid="page-none-here">
      {t("ds.paging.none_here")}
    </p>
  );
}
