// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Lock } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "../components/button";
import { cn } from "../cn";

export type LockLineProps = Omit<ComponentProps<"p">, "children"> & {
  /** "Luis Romero is editing" (translated by the caller). */
  message: string;
  /**
   * Offered only to a person who may take the lock over: its word and what it does. `busy` while the take
   * over is on its way (the busy button: the activity tint, `busyLabel`, a gerund such as "Taking over",
   * and moving dots; a second press does nothing).
   */
  takeOver?: { label: string; onClick: () => void; disabled?: boolean; busy?: boolean; busyLabel?: string };
};

/**
 * Somebody else's edit lock, as one line for row 2 of a panel head (`PanelHeader below`; decision 23):
 * a lock icon and "Luis Romero is editing", then Take over at the end of the row. `EditLockBanner` is
 * the tall version for an ordinary page.
 *
 * It is a **fragment of two row items** (the line and the button), so it lays out with whatever else the
 * row holds; the button takes `ms-auto`, the place of the one primary in that row. The line is a
 * polite `status` (it appears when somebody takes the lock), and any other prop (`data-testid`) goes to
 * it, so the line's text is exactly the message. No words inside: both come from the caller.
 *
 * The lock is in the blocked tone (amber) and settles once as the line arrives (feedback states, blocked B).
 */
export function LockLine({ message, takeOver, className, ...rest }: LockLineProps) {
  return (
    <>
      <p role="status" {...rest} className={cn("inline-flex min-w-0 items-center gap-inline-xs text-ui text-fg-muted", className)}>
        <Lock aria-hidden data-lock className="fb-settle size-icon-sm shrink-0 text-blocked" />
        {message}
      </p>
      {takeOver && (
        <Button size="sm" variant="secondary" className="ms-auto" disabled={takeOver.disabled} busy={takeOver.busy} busyLabel={takeOver.busyLabel} onClick={takeOver.onClick}>
          {takeOver.label}
        </Button>
      )}
    </>
  );
}
