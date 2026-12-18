// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { createContext, useContext, type ComponentProps } from "react";
import { cn } from "../cn";
import "./table.css";

/**
 * Whether the table stacks its rows when its box is narrow (`Table stack`). The parts read it to give
 * themselves explicit table roles: a row drawn as a card is `display: flex`, and some browsers drop a
 * table's semantics once its parts stop being drawn as a table.
 */
const StackContext = createContext(false);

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
  return (
    <StackContext.Provider value={stack}>
      <div className="oaf-table-box relative w-full overflow-x-auto" data-stack={stack ? "" : undefined}>
        <table role={stack ? "table" : undefined} className={cn("oaf-table w-full caption-bottom text-sm", className)} {...props} />
      </div>
    </StackContext.Provider>
  );
}

export function TableCaption({ className, ...props }: ComponentProps<"caption">) {
  return <caption className={cn("mt-2 text-sm text-fg-muted", className)} {...props} />;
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

export function TableRow({ className, ...props }: ComponentProps<"tr">) {
  const stack = useContext(StackContext);
  return <tr role={stack ? "row" : undefined} className={cn("border-b border-border hover:bg-surface-muted", className)} {...props} />;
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
