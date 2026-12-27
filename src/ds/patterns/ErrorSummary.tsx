// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { CircleAlert } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";

export interface ErrorSummaryItem {
  /** The id of the field's control: the link goes there and focuses it. */
  id: string;
  message: ReactNode;
}

/**
 * The problems of a form at the top of it, when it was sent with **2 or more** (validation B, approved
 * decision 8): "2 fields need a fix" and a link to each field. With one problem there is no summary:
 * focus goes to the field (`useFormErrors` does both). It is `role="alert"` and focusable
 * (`tabIndex=-1`), so it is said once when it appears and focus can be moved to it; each link focuses its
 * field. It arrives once (`fb-enter`, its icon pops); under reduced motion it is simply there.
 *
 * Pass `useFormErrors().summary` as is: `{ id, open, errors }`.
 */
export function ErrorSummary({ id, open = true, errors, className }: { id?: string; open?: boolean; errors: readonly ErrorSummaryItem[]; className?: string }) {
  const t = useT();
  if (!open || errors.length === 0) return null;
  const go = (event: MouseEvent<HTMLAnchorElement>, target: string) => {
    const field = document.getElementById(target);
    if (!field) return;
    event.preventDefault();
    field.focus();
  };
  return (
    <div
      id={id}
      role="alert"
      tabIndex={-1}
      data-testid="error-summary"
      className={cn("fb-enter flex items-start gap-inline-sm rounded-lg border border-danger-border bg-danger-bg p-inset-md text-ui text-fg", className)}
    >
      <CircleAlert aria-hidden className="fb-pop mt-0.5 size-icon-sm shrink-0 text-danger" />
      <div className="grid min-w-0 gap-stack-xs">
        <p className="font-semibold">{t("ds.error_summary.title", { count: errors.length })}</p>
        <ul className="m-0 grid list-disc gap-stack-xs ps-inline-lg">
          {errors.map((error) => (
            <li key={error.id}>
              <a href={`#${error.id}`} className="inline-flex min-h-target items-center text-fg underline underline-offset-4" onClick={(event) => go(event, error.id)}>
                {error.message}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
