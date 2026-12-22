// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Loading** (d-activity loading A, approved 2026-12-20): what shows while a region waits for its data.
 *
 * - Nothing for the first `LOADING_DELAY_MS` (300 ms): a fast answer never flashes a loader.
 * - Then a 3 px activity bar on the region's top edge (`LoadingBar`), a label "Loading agents" with a
 *   spinner (`LoadingLabel`, the polite `role=status`) and, where the layout is known, neutral
 *   skeleton blocks (`Skeleton`, hidden from assistive technology).
 * - The bar and the skeleton sit in a part that says `aria-busy="true"` while it waits; the label is
 *   outside it, since some screen readers hold back what changes inside a busy part.
 * - Optional ten-second rule (PATTERNS.md): after `LOADING_SLOW_MS` an info Banner says it is taking
 *   longer than usual and offers Try again.
 *
 * Under reduced motion the bar is a still striped bar, the skeleton faintly striped and the spinner
 * a still dashed circle (`ActivitySpinner`): the label and the stripes say it is still loading.
 */
import { CircleDashed, LoaderCircle } from "lucide-react";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import { cn } from "../cn";
import { Banner } from "./Banner";

/** Nothing shows before this, in ms: most reads answer sooner. */
export const LOADING_DELAY_MS = 300;
/** After this, in ms, a slow read says so and offers Try again. */
export const LOADING_SLOW_MS = 10_000;

/** True once `ms` have passed since mount (at once when `ms` is 0). */
export function useElapsed(ms: number, enabled = true): boolean {
  const [done, setDone] = useState(ms <= 0);
  useEffect(() => {
    if (!enabled || ms <= 0) return;
    const timer = setTimeout(() => setDone(true), ms);
    return () => clearTimeout(timer);
  }, [ms, enabled]);
  return enabled && done;
}

/**
 * False on the first render and true just after: a live region mounted empty and filled a moment later
 * is announced, where one mounted with its words often is not.
 */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);
  return mounted;
}

/**
 * The 3 px indeterminate activity bar (`fb-bar-indeterminate`). `edge` lays it over the top edge of the
 * nearest positioned region; otherwise it is a block in the flow. Decoration: the label says the words.
 */
export function LoadingBar({ edge, className }: { edge?: boolean; className?: string }) {
  return <div aria-hidden data-loading-bar="" data-edge={edge || undefined} className={cn("fb-bar-indeterminate w-full", edge && "absolute inset-x-0 top-0 z-raised", className)} />;
}

/**
 * The activity spinner (d-activity working A): an open circle turning every 1.2 s, and under reduced motion
 * its still twin of another shape, a dashed circle (as `Badge` and the busy face do), so a still spinner
 * never reads as a finished or idle mark. Decorative: the words beside it say what is under way. Size and
 * colour come from `className` (on both icons); the colour is the caller's (`text-activity` as a rule).
 */
export function ActivitySpinner({ className }: { className?: string }) {
  return (
    <>
      <LoaderCircle aria-hidden data-spinner="" className={cn("size-3.5 shrink-0 fb-spin motion-reduce:hidden", className)} />
      <CircleDashed aria-hidden data-static-twin="" className={cn("hidden size-3.5 shrink-0 motion-reduce:inline", className)} />
    </>
  );
}

/**
 * The spinner and "Loading <thing>" (`thing` in the reader's words, lower case: "agents"), as a polite
 * `role=status`. The region is mounted empty and filled just after, so screen readers announce it.
 */
export function LoadingLabel({ thing, className }: { thing?: string; className?: string }) {
  const t = useT();
  const filled = useMounted();
  return (
    <p role="status" data-loading-label="" className={cn("m-0 inline-flex items-center gap-inline-xs text-caption font-medium text-activity", className)}>
      {filled && (
        <>
          <ActivitySpinner />
          {thing ? t("ds.loading.label", { thing }) : t("ds.loading.generic")}
        </>
      )}
    </p>
  );
}

/** A neutral placeholder block with a slow sheen (`fb-sheen`); size it with classes (`h-3 w-2/3`). */
export function Skeleton({ className, ...rest }: Omit<ComponentProps<"div">, "children">) {
  return <div aria-hidden data-skeleton="" {...rest} className={cn("fb-sheen rounded-sm bg-skeleton", className)} />;
}

export type LoadingProps = Omit<ComponentProps<"div">, "children"> & {
  /** What is loading, in the reader's words ("agents"). Without it the label says "Loading". */
  thing?: string;
  /** The skeleton to show under the label (the shape of what is coming), if the layout is known. */
  skeleton?: ReactNode;
  /** The ten-second rule: after `LOADING_SLOW_MS` show the slow notice with Try again, which calls this. */
  onRetry?: () => void;
  /** Hide the label visually (it stays the status for screen readers), as a route change does. */
  quiet?: boolean;
  /** Overrides `LOADING_DELAY_MS` (0 shows at once). */
  delayMs?: number;
};

/**
 * A region that is loading: nothing for 300 ms, then the bar on its top edge, the label and the skeleton,
 * the bar and the skeleton in an `aria-busy="true"` part and the label (a status) outside it, so it is
 * spoken; with `onRetry`, the slow notice after ten seconds.
 * Render it in place of the content while the read is pending.
 */
export function Loading({ thing, skeleton, onRetry, quiet, delayMs = LOADING_DELAY_MS, className, ...rest }: LoadingProps) {
  const t = useT();
  const shown = useElapsed(delayMs);
  const slow = useElapsed(LOADING_SLOW_MS, onRetry !== undefined);
  return (
    <div {...rest} data-loading="" data-shown={shown || undefined} className={cn("relative grid gap-stack-sm pt-stack-xs", className)}>
      {shown && (
        <>
          <LoadingLabel thing={thing} className={quiet ? "sr-only" : undefined} />
          {slow && onRetry && (
            <Banner
              tone="info"
              title={t("ds.loading.slow")}
              actions={
                <Button variant="secondary" size="sm" onClick={onRetry}>
                  {t("ds.retry")}
                </Button>
              }
            />
          )}
          {/* The bar lies on the top edge wherever it sits in the flow. */}
          <div aria-busy="true" data-loading-busy="" className="contents">
            <LoadingBar edge />
            {skeleton}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The `Suspense` fallback of a route or a lazy part: nothing for 300 ms, then only the bar on the top
 * edge (and "Loading" for screen readers). Its box takes no height, so the page does not jump.
 */
export function RouteFallback({ className }: { className?: string }) {
  return <Loading quiet className={cn("min-h-0 pt-0", className)} />;
}
