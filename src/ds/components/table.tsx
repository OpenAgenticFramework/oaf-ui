// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ChevronRight } from "lucide-react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import { Link } from "../../shell/router";
import { cn } from "../cn";
import "./table.css";

/**
 * Whether the table stacks its rows when its box is narrow (`Table stack`). The parts read it to give
 * themselves explicit table roles: a row drawn as a card is `display: flex`, and some browsers drop a
 * table's semantics once its parts stop being drawn as a table.
 */
const StackContext = createContext(false);

/** The caption's id and whether one is drawn: an unnamed scrolling box takes the caption as its name. */
const CaptionContext = createContext<{ id: string; present(on: boolean): void } | null>(null);

/**
 * A wide table scrolls inside its own box. `relative` makes that box the containing block of the
 * table's `sr-only` cells (they are absolutely positioned), so they are clipped with the rest
 * instead of widening the page on a phone.
 *
 * **`stack`: rows become cards when the table's box is under 600 px** (a phone, or a narrow panel;
 * a container query, so it follows the table's own width, not the screen's). Each row is a card:
 * its `title` cell first with the `status` cell beside it, then one line per `meta` cell (with its
 * `label`), then the `actions`. The header row is kept for assistive tech and hidden from sight.
 * Without `stack` the table scrolls sideways, which is right for dense grids nobody reads on a phone.
 * See `src/ds/LAYOUT.md` ("Tables on phones").
 */
export function Table({ className, stack = false, ...props }: ComponentProps<"table"> & { stack?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const scrolls = useScrollsSideways(box);
  const captionId = useId();
  const [hasCaption, setHasCaption] = useState(false);
  const caption = useMemo(() => ({ id: captionId, present: setHasCaption }), [captionId]);
  // The table's name, for the scrolling box too: the view's aria-label, else what it points at with
  // aria-labelledby (the section's heading), else the table's caption.
  const label = props["aria-label"];
  const labelledBy = props["aria-labelledby"] ?? (label || !hasCaption ? undefined : captionId);
  const named = Boolean(label || labelledBy);
  useEffect(() => {
    if (import.meta.env.DEV && scrolls && !named)
      console.warn("Table: a scrolling table needs a name (aria-label, aria-labelledby or a TableCaption) so its keyboard stop is announced.");
  }, [scrolls, named]);
  return (
    <StackContext.Provider value={stack}>
      <CaptionContext.Provider value={caption}>
        <div
          ref={box}
          className="oaf-table-box relative w-full overflow-x-auto"
          data-stack={stack ? "" : undefined}
          // Only while it scrolls: a keyboard can reach it and move it with the arrow keys (WCAG 2.1.1), and a screen
          // reader hears what it holds. Larger text makes more tables scroll, so this follows the box, not a prop.
          tabIndex={scrolls ? 0 : undefined}
          role={scrolls && named ? "region" : undefined}
          aria-label={scrolls ? label : undefined}
          aria-labelledby={scrolls && !label ? labelledBy : undefined}
        >
          <table role={stack ? "table" : undefined} className={cn("oaf-table w-full caption-bottom text-sm", className)} {...props} />
        </div>
      </CaptionContext.Provider>
    </StackContext.Provider>
  );
}

/** Whether the box is narrower than what it holds, kept up to date as the box or its content resizes. */
function useScrollsSideways(box: RefObject<HTMLDivElement | null>): boolean {
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const check = () => setScrolls(el.scrollWidth > el.clientWidth + 1);
    const observer = new ResizeObserver(check);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    check();
    return () => observer.disconnect();
  }, [box]);
  return scrolls;
}

export function TableCaption({ className, ...props }: ComponentProps<"caption">) {
  const caption = useContext(CaptionContext);
  useLayoutEffect(() => {
    caption?.present(true);
    return () => caption?.present(false);
  }, [caption]);
  return <caption id={caption?.id} className={cn("mt-2 text-sm text-fg-muted", className)} {...props} />;
}

export function TableHeader(props: ComponentProps<"thead">) {
  const stack = useContext(StackContext);
  return <thead role={stack ? "rowgroup" : undefined} {...props} />;
}

export function TableBody(props: ComponentProps<"tbody">) {
  const stack = useContext(StackContext);
  return <tbody role={stack ? "rowgroup" : undefined} {...props} />;
}

/** A totals row, set apart from the body by a heavier rule and weight rather than by colour. */
export function TableFooter({ className, ...props }: ComponentProps<"tfoot">) {
  const stack = useContext(StackContext);
  return <tfoot role={stack ? "rowgroup" : undefined} className={cn("border-t-2 border-border-strong font-medium text-fg", className)} {...props} />;
}

/**
 * A table row. **`rowLink`: a row that opens something is one target** (LAYOUT.md "Tables on phones"). Put one
 * `TableRowLink` in its title cell: that link's box is stretched over the whole row (or card), so a click or tap
 * anywhere on the row follows it, while it stays one real link (Tab stops once per row, it opens in a new tab, a
 * screen reader reads it by the row's title). The row takes `bg-hover` and the title underlines under the pointer;
 * keyboard focus draws the ring around the whole row. Every other link, button or field in the row, and anything
 * marked `data-row-raised` (text to select, such as an id), sits above the stretched link and keeps its own target
 * (give it `hit-target`). Opt-in: a row without it is drawn as before.
 */
export function TableRow({ className, rowLink = false, ...props }: ComponentProps<"tr"> & { rowLink?: boolean }) {
  const stack = useContext(StackContext);
  return (
    <tr
      role={stack ? "row" : undefined}
      data-row-link={rowLink ? "" : undefined}
      className={cn("border-b border-border", rowLink ? "transition-colors duration-fast" : "hover:bg-surface-muted", className)}
      {...props}
    />
  );
}

/**
 * The link of a `TableRow rowLink`, in its title cell: its words are the row's name. In a stacked card a chevron at
 * the card's trailing edge says the card opens (decorative: the link already says where it goes).
 */
export function TableRowLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <>
      {/* The whole row is this link's target (its `::after` covers the row, table.css). */}
      {/* eslint-disable-next-line oaf/control-target */}
      <Link href={href} className={cn("oaf-row-link w-fit font-medium text-fg underline-offset-4", className)}>
        {children}
      </Link>
      <ChevronRight aria-hidden className="oaf-row-chevron size-icon-md text-fg-subtle" />
    </>
  );
}

export function TableHead({ className, ...props }: ComponentProps<"th">) {
  const stack = useContext(StackContext);
  return (
    <th role={stack ? "columnheader" : undefined} scope="col" className={cn("h-10 px-3 text-left align-middle font-medium text-fg-muted", className)} {...props} />
  );
}

/**
 * Where a cell goes when its row is a card (`Table stack`): `title` (the row's name or link, first,
 * once per row), `status` (beside the title, or after a `when` cell), `meta` (the default: a line of its own, after its
 * `label`), `when` (a time with no label: it shares a line with the `status` cell that follows it, after the `meta`
 * lines; the status drops to a line of its own when both do not fit), `actions` (the row's buttons, last).
 */
export type TableCellSlot = "title" | "status" | "meta" | "when" | "actions";

/**
 * `label` is the cell's column name, shown before it only when its row is a card (the column
 * header is out of sight then). It is drawn by CSS (`data-label`) with empty alternative text, so
 * assistive tech, which already hears the header, does not hear it twice, and the cell's text stays
 * its value.
 */
export function TableCell({ className, slot = "meta", label, ...props }: Omit<ComponentProps<"td">, "slot"> & { slot?: TableCellSlot; label?: string }) {
  const stack = useContext(StackContext);
  return (
    <td
      role={stack ? "cell" : undefined}
      data-slot={stack ? slot : undefined}
      data-label={stack ? label : undefined}
      className={cn("px-3 py-2 align-middle", className)}
      {...props}
    />
  );
}
