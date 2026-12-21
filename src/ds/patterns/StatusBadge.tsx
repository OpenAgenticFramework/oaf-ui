// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { CheckCircle2, Circle, Hand, Hourglass, LoaderCircle, MinusCircle, TimerOff, XCircle, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";
import { DrawIcon } from "./DrawIcon";
import { useSeen } from "./useSeen";

/** M16: the six run and node states (6.8). */
export type RunNodeState = "waiting" | "running" | "done" | "failed" | "skipped" | "waiting_for_person";

/**
 * A finer look inside a state, for the run statuses that M16's six do not tell apart (feedback states,
 * approved 2026-12-20): `starting` and `queued` are working-on-it in the activity tone, `timed_out` is a
 * warning of its own rather than a failure. Each brings its own icon and word.
 */
export type StatusLook = "starting" | "queued" | "timed_out";

const ICONS: Record<RunNodeState, LucideIcon> = {
  waiting: Circle,
  running: LoaderCircle,
  done: CheckCircle2,
  failed: XCircle,
  skipped: MinusCircle,
  waiting_for_person: Hand,
};

const LOOK_ICONS: Record<StatusLook, LucideIcon> = {
  starting: LoaderCircle,
  queued: Hourglass,
  timed_out: TimerOff,
};

// Full class names, so Tailwind sees each one.
const STYLES: Record<RunNodeState, string> = {
  waiting: "border-status-waiting bg-status-waiting-bg text-status-waiting-fg",
  running: "border-status-running bg-status-running-bg text-status-running-fg",
  done: "border-status-done bg-status-done-bg text-status-done-fg",
  failed: "border-status-failed bg-status-failed-bg text-status-failed-fg",
  // Skipped is dimmed in its fill; its border keeps the full state colour.
  skipped: "border-status-skipped bg-status-skipped-bg text-status-skipped-fg",
  // Needs you is the one solid status: the shape tells it apart where colour does not. The ring it sends
  // out is the tone, not the white text on it.
  waiting_for_person: "border-transparent bg-needs-you text-fg-on-needs-you [--fb-tone:var(--oaf-color-needs-you)]",
};

const LOOK_STYLES: Record<StatusLook, string> = {
  starting: "border-run-starting bg-run-starting-bg text-run-starting-fg",
  queued: "border-run-queued bg-run-queued-bg text-run-queued-fg",
  timed_out: "border-run-timed-out bg-run-timed-out-bg text-run-timed-out-fg",
};

/** How long what just arrived keeps its mark (the static ring under reduced motion), in ms. */
export const ARRIVAL_MS = 4000;

/** Marks the moment a badge's state changes while it is shown, for `ARRIVAL_MS`. */
function useArrival(key: string, initial: boolean): boolean {
  const [arrived, setArrived] = useState(initial);
  const last = useRef(key);
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    setArrived(true);
  }, [key]);
  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(() => setArrived(false), ARRIVAL_MS);
    return () => clearTimeout(timer);
  }, [arrived, key]);
  return arrived;
}

export interface StatusBadgeProps {
  state: RunNodeState;
  className?: string;
  label?: string;
  icon?: LucideIcon;
  /** The finer look: Starting, Queued, Timed out (`StatusLook`). */
  look?: StatusLook;
  /**
   * Play the arrival mark on the first render too (the check or X draws in, one ring), for a badge that
   * mounts at the moment its outcome arrives. Without it the mark plays only when the state changes
   * while the badge is shown, so a list of finished runs stays still.
   */
  arrived?: boolean;
  /** A sample of the look that never moves (a diagram's legend): no spin, no ring, no arrival mark. */
  still?: boolean;
  /**
   * Its host draws the ring instead (a diagram node rings its whole shape, `NodeShape`): no Needs you ring and
   * no arrival ring on the badge. The spinner, the drawn check or X and the tilt stay.
   */
  ringless?: boolean;
}

/**
 * M16: colour + icon + text label, never colour alone.
 *
 * `label` and `icon` say something more exact than the state's own word while keeping its colours
 * (an idle assistant conversation is *waiting*, but not on a person: oaf-ui's runs say so in words).
 *
 * Feedback states: working (running, and the `starting` look) turns its spinner in the activity tone,
 * `queued` turns its hourglass slowly; Needs you is a solid pill whose slow ring stops once it was seen
 * (`useSeen`); done and failed draw their check or X in with one ring when they arrive; `timed_out` is a
 * warning that tilts its icon once. Under reduced motion nothing moves: the icons are still, Needs you
 * keeps a 3 px static ring and an arrival a static ring for 4 s (feedback.css).
 */
export function StatusBadge({ state, className, label, icon, look, arrived: arrivedOnMount = false, still = false, ringless = false }: StatusBadgeProps) {
  const t = useT();
  const Icon = icon ?? (look ? LOOK_ICONS[look] : ICONS[state]);
  const needsYou = state === "waiting_for_person";
  const ringing = !still && !ringless;
  const { ref } = useSeen<HTMLSpanElement>({ enabled: needsYou && ringing });
  const arrived = useArrival(`${state}/${look ?? ""}`, arrivedOnMount) && !still;
  const outcome = state === "done" || state === "failed" || look === "timed_out";
  const working = !still && Icon === LoaderCircle && (state === "running" || look === "starting");
  const drawn = (state === "done" || state === "failed") && look === undefined && arrived;
  const iconClass = cn("size-3.5", working && "fb-spin", look === "queued" && !still && "fb-spin-slow", look === "timed_out" && arrived && "fb-tilt-once");
  return (
    <span
      ref={needsYou && ringing ? ref : undefined}
      data-state={state}
      data-look={look}
      data-arrived={(outcome && arrived) || undefined}
      className={cn(
        // One line, always: a pill that wraps in a narrow place (a diagram node) turns into a circle.
        "inline-flex w-fit items-center justify-self-start gap-inline-xs whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        look ? LOOK_STYLES[look] : STYLES[state],
        needsYou && ringing && "fb-ring-attention",
        outcome && arrived && ringing && "fb-ring-once",
        className,
      )}
    >
      {drawn ? <DrawIcon icon={Icon} data-icon className={iconClass} /> : <Icon aria-hidden data-icon className={iconClass} />}
      {label ?? t(look ? `status.${look}` : `status.${state}`)}
    </span>
  );
}
