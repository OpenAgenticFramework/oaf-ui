// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Circle, CircleCheck, CircleMinus, CircleX, Hand, LoaderCircle, TimerOff, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";
import { ActivitySpinner } from "./Loading";

/**
 * `needs_you`: the run waits for a person at this milestone (an approval, a form). `timed_out`: a limit
 * stopped the run at this milestone (approved 7c: a warning with its own state, not a failure). `stopped`: the
 * person cancelled the run here; neutral, since it is what they asked for (oaf-ui#168).
 */
export type ActivityState = "done" | "current" | "needs_you" | "pending" | "failed" | "timed_out" | "stopped";

export interface ActivityItem {
  id: string;
  state: ActivityState;
  /** The milestone, in the person's words: "Starting", "Thinking", "Used files.list", "Answered". */
  label: ReactNode;
  /** When, or how long: "10:32", "1.2 s". Optional. */
  time?: ReactNode;
  /** The machine-readable time for `<time dateTime>`, when `time` is one. */
  dateTime?: string;
}

const LOOK: Record<ActivityState, { Icon: LucideIcon; item: string; icon: string }> = {
  done: { Icon: CircleCheck, item: "text-fg-muted", icon: "text-success" },
  // Working is the activity tone, never the accent (feedback states); the spinner turns into a still
  // dashed circle under reduced motion (`ActivitySpinner`), and the word "Now" and `aria-current` say
  // which step it is.
  current: { Icon: LoaderCircle, item: "text-activity font-medium", icon: "text-activity" },
  // Needs you: the hand in the Needs you teal, the word "Needs you" for assistive technology; it is the
  // step the run stands at, so `aria-current` too.
  needs_you: { Icon: Hand, item: "text-needs-you font-medium", icon: "text-needs-you" },
  pending: { Icon: Circle, item: "text-fg-subtle", icon: "" },
  failed: { Icon: CircleX, item: "text-danger", icon: "text-danger" },
  // Timed out: the warning tone and a stopped timer, its own word ("Timed out"), never the failure's red X.
  timed_out: { Icon: TimerOff, item: "text-warning", icon: "text-warning" },
  // Stopped: a cancel the person asked for. A neutral tone and a minus in a circle, never the failure's red X;
  // the word "Stopped" says it to assistive technology.
  stopped: { Icon: CircleMinus, item: "text-fg-muted", icon: "text-fg-muted" },
};

export type ActivityListProps = Omit<ComponentProps<"ol">, "children"> & {
  items: readonly ActivityItem[];
  /** One wrapping row (inside a run card) instead of one line per milestone. */
  inline?: boolean;
};

/**
 * M16: **a run's human milestones as one list** (mockup `oaf-activity`, COMPONENTS.md "ActivityList"):
 * a state icon, the label, the time. Internal events ("sealed box", "engine") never appear: the caller
 * chooses the milestones. An `<ol>`; each item's state is said in words to assistive technology (the
 * icon is decoration, never colour alone) and the current one is `aria-current="step"`. It is not a live
 * region: the run card or page that holds it announces changes.
 *
 * `inline` is the compact wrapping row a run card uses.
 */
export function ActivityList({ items, inline, className, ...rest }: ActivityListProps) {
  const t = useT();
  return (
    <ol {...rest} className={cn("m-0 flex list-none p-0 text-ui", inline ? "flex-row flex-wrap gap-x-inline-md gap-y-inline-xs" : "flex-col gap-stack-xs", className)}>
      {items.map((item) => {
        const { Icon, item: itemClass, icon } = LOOK[item.state];
        return (
          <li
            key={item.id}
            data-state={item.state}
            aria-current={item.state === "current" || item.state === "needs_you" ? "step" : undefined}
            className={cn("flex items-start gap-inline-sm", itemClass)}
          >
            {item.state === "current" ? <ActivitySpinner className={cn("mt-0.5 size-icon-sm", icon)} /> : <Icon aria-hidden className={cn("mt-0.5 size-icon-sm shrink-0", icon)} />}
            <span className="sr-only">{t(`ds.activity.${item.state}`)}: </span>
            <span className="min-w-0 flex-1">{item.label}</span>
            {item.time !== undefined &&
              (item.dateTime ? (
                <time dateTime={item.dateTime} className="shrink-0 text-caption text-fg-subtle tabular-nums">
                  {item.time}
                </time>
              ) : (
                <span className="shrink-0 text-caption text-fg-subtle tabular-nums">{item.time}</span>
              ))}
          </li>
        );
      })}
    </ol>
  );
}
