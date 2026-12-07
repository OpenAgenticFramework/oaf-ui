// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { ComponentProps } from "react";
import { cn } from "../cn";

/**
 * A wide table scrolls inside its own box. `relative` makes that box the containing block of the
 * table's `sr-only` cells (they are absolutely positioned), so they are clipped with the rest
 * instead of widening the page on a phone.
 */
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="relative w-full overflow-x-auto">
      <table className={cn("w-full caption-bottom text-sm", className)} {...props} />
    </div>
  );
}

export function TableCaption({ className, ...props }: ComponentProps<"caption">) {
  return <caption className={cn("mt-2 text-sm text-fg-muted", className)} {...props} />;
}

export function TableHeader(props: ComponentProps<"thead">) {
  return <thead {...props} />;
}

export function TableBody(props: ComponentProps<"tbody">) {
  return <tbody {...props} />;
}

/** A totals row, set apart from the body by a heavier rule and weight rather than by colour. */
export function TableFooter({ className, ...props }: ComponentProps<"tfoot">) {
  return <tfoot className={cn("border-t-2 border-border-strong font-medium text-fg", className)} {...props} />;
}

export function TableRow({ className, ...props }: ComponentProps<"tr">) {
  return <tr className={cn("border-b border-border hover:bg-surface-muted", className)} {...props} />;
}

export function TableHead({ className, ...props }: ComponentProps<"th">) {
  return <th scope="col" className={cn("h-10 px-3 text-left align-middle font-medium text-fg-muted", className)} {...props} />;
}

export function TableCell({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("px-3 py-2 align-middle", className)} {...props} />;
}
