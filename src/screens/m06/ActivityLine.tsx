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
import { CircleDashed, LoaderCircle, RefreshCw, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useT } from "../../i18n";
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

/**
 * The state at the head of a run card in Chat (d-activity in-context agent chat): the 20 px activity
 * spinner, or for Queued its hourglass (`queued`, the run status's own icon, `ICON_OF.queued`) turning over
 * slowly, and the words in the activity tone, a gerund followed by moving dots. Under reduced motion the
 * spinner is a still dashed circle, the hourglass and the dots stand still. Decoration and words only:
 * the caller's live region says it.
 *
 * The hourglass is passed in rather than imported here: the icon already ships with the run badges, and a
 * second importer in a lazy chunk splits it into a chunk of its own on the first load.
 */
export function RunCardState({ children, queued, gerund = true }: { children: ReactNode; queued?: LucideIcon; gerund?: boolean }) {
  const size = "size-(--oaf-activity-spinner-size) shrink-0";
  const Queued = queued;
  return (
    <span data-run-card-state="" data-queued={Queued ? "" : undefined} className="inline-flex items-center gap-inline-sm text-ui font-medium text-activity">
      {Queued ? <Queued aria-hidden data-hourglass="" className={cn(size, "fb-spin-slow")} /> : <ActivitySpinner className={size} />}
      <span>
        {children}
        {gerund && <ThinkingDots />}
      </span>
    </span>
  );
}

/**
 * The live updates of a run dropped (feedback states, offline A): "Reconnecting" in the offline look,
 * its arrows turning slowly (still under reduced motion), as a polite status. `paused`: the stream fell
 * back to the poll, so the line says live updates are paused and how often news is checked instead (every
 * `pollMs`, the poll the view fell back to, said in whole seconds).
 */
export function ReconnectingLine({ paused = false, pollMs, className }: { paused?: boolean; pollMs: number; className?: string }) {
  const t = useT();
  return (
    <p role="status" data-reconnecting="" data-paused={paused || undefined} className={cn("m-0 inline-flex items-center gap-inline-xs text-ui text-fg-muted", className)}>
      <RefreshCw aria-hidden className={cn("size-icon-sm shrink-0 text-offline", !paused && "fb-spin-slow")} />
      <span>{paused ? t("ds.offline.live_paused", { seconds: pollSeconds(pollMs) }) : t("ds.offline.reconnecting")}</span>
    </p>
  );
}

/** A poll's interval as the whole seconds "Live updates paused" says: never less than 1. */
export function pollSeconds(pollMs: number): number {
  return Math.max(1, Math.round(pollMs / 1000));
}
