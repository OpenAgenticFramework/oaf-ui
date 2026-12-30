// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ArrowDown } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../components/button";
import { cn } from "../cn";

/** How close to the end still counts as "at the newest", in pixels. */
const AT_END_PX = 24;

/**
 * M16: a list that scrolls inside its own panel and **sticks to the newest entry**
 * (OpenAgenticFramework#600: the builder's chat and log grew the page without end).
 *
 * - The panel keeps its height; what is in it scrolls, so the page does not grow with it.
 * - While the reader is at the end, a new entry scrolls into view. Once they have scrolled up, a new
 *   entry does **not** pull them back down: a pill ("New messages ↓") says something arrived, and
 *   takes them there when pressed.
 * - `count` is what "a new entry" means: whenever it grows, something was added at the end, and the
 *   pill is shown for it. The panel opens at the end too, and while the reader is there it stays
 *   there however the content grows.
 * - The scrolling area is a labelled, focusable region, so it can be scrolled from the keyboard.
 * - `hidden` hides the whole of it, the pill included; its root carries `data-sticky-scroll-root`, so a
 *   caller can tell whether the focus is anywhere inside before it hides it.
 */
export function StickyScroll({ id, hidden, count, label, newLabel, className, children }: { id?: string; hidden?: boolean; count: number; label: string; newLabel: string; className?: string; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  // -1, not `count`: a panel that opens on a history already longer than it starts at the newest.
  const seen = useRef(-1);
  const [unseen, setUnseen] = useState(false);

  const toEnd = useCallback(() => {
    const el = area.current;
    if (el) el.scrollTop = el.scrollHeight;
    atEnd.current = true;
    setUnseen(false);
  }, []);

  useLayoutEffect(() => {
    if (count === seen.current) return;
    const grew = count > seen.current;
    seen.current = count;
    if (atEnd.current) toEnd();
    else if (grew) setUnseen(true);
  }, [count, toEnd]);

  // What is already in the panel can grow too (a line that draws late, a card read after it): while
  // the reader is at the end, the end is followed whatever made it move.
  useEffect(() => {
    const el = content.current;
    if (!el || !area.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (atEnd.current && area.current) area.current.scrollTop = area.current.scrollHeight;
    });
    // The panel itself as well: one laid out after its content was would otherwise stay at the top.
    observer.observe(el);
    observer.observe(area.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div hidden={hidden} data-sticky-scroll-root="" className={cn("relative flex min-h-0 flex-1 flex-col", className)}>
      <div
        ref={area}
        id={id}
        role="region"
        aria-label={label}
        tabIndex={0}
        data-testid="sticky-scroll"
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto rounded-sm focus-visible:outline-2 focus-visible:outline-accent"
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight <= AT_END_PX;
          if (atEnd.current) setUnseen(false);
        }}
      >
        <div ref={content}>{children}</div>
      </div>
      {unseen && (
        <Button size="sm" className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full shadow-md" onClick={toEnd}>
          {newLabel}
          <ArrowDown aria-hidden />
        </Button>
      )}
    </div>
  );
}
