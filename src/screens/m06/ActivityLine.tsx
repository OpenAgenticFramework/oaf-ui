// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A line saying something is under way** (feedback states, working A): the activity tone (never the
 * accent), a turning spinner and the words; a gerund ("Saving", "The assistant is working") is followed
 * by moving dots (`ThinkingDots`), a sentence ("Reading the published version") is not. Under reduced
 * motion the spinner and the dots stand still and the words say it.
 *
 * A polite `role="status"` unless `role={null}` (a line inside a region that already speaks).
 */
import { CircleDashed, LoaderCircle } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../ds/cn";
import { ThinkingDots } from "../../ds/patterns/ThinkingDots";

export type ActivityLineProps = Omit<ComponentProps<"p">, "children" | "role"> & {
  children: ReactNode;
  /** The words are a gerund that goes on (the dots follow them). False for a full sentence. Default true. */
  gerund?: boolean;
  /** `null` when an enclosing region already announces it. Default `status`. */
  role?: "status" | null;
};

export function ActivityLine({ children, gerund = true, role = "status", className, ...rest }: ActivityLineProps) {
  return (
    <p {...rest} role={role ?? undefined} data-activity-line="" className={cn("m-0 inline-flex items-start gap-inline-sm text-ui font-medium text-activity", className)}>
      <ActivitySpinner className="mt-0.5 size-icon-sm shrink-0" />
      <span>
        {children}
        {gerund && <ThinkingDots />}
      </span>
    </p>
  );
}

/**
 * The activity spinner and its static twin: a turning loader, and under reduced motion a still dashed
 * circle in its place (a different shape, as the Badge's activity chip does). Decoration.
 */
export function ActivitySpinner({ className }: { className?: string }) {
  return (
    <>
      <LoaderCircle aria-hidden data-spinner="" className={cn(className, "fb-spin motion-reduce:hidden")} />
      <CircleDashed aria-hidden data-static-twin="" className={cn(className, "hidden motion-reduce:inline")} />
    </>
  );
}
