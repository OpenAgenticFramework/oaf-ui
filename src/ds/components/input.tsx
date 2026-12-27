// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { ComponentProps } from "react";
import { cn } from "../cn";
import "../patterns/notices.css";

/**
 * A one-line field. Disabled wears the disabled fill and text, not a fade; invalid (`aria-invalid`, set by
 * `Field`) wears a 2 px edge in the field-error colour (notices.css), with the message and its icon under it.
 */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "oaf-field-control oaf-field-text h-control-md w-full rounded-md border border-border-strong bg-surface px-inline-md text-field text-fg placeholder:text-fg-subtle disabled:cursor-not-allowed disabled:border-border disabled:bg-disabled disabled:text-fg-disabled",
        className,
      )}
      {...props}
    />
  );
}

/**
 * A multi-line field. Grows no taller than the rows asked for; the browser's own resize handle stays,
 * because a box somebody can enlarge is the cheapest accommodation there is for a long answer.
 */
export function Textarea({ className, rows = 4, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={rows}
      className={cn(
        "oaf-field-control oaf-field-text w-full rounded-md border border-border-strong bg-surface px-inline-md py-2 text-field text-fg placeholder:text-fg-muted disabled:cursor-not-allowed disabled:border-border disabled:bg-disabled disabled:text-fg-disabled",
        className,
      )}
      {...props}
    />
  );
}
