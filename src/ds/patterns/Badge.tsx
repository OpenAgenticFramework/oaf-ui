// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { CircleCheck, CircleDashed, CircleX, Hand, LoaderCircle, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../cn";

/**
 * M16: a small labelled chip for a state that is not a run or node state — a provider's key test, a
 * workspace's lifecycle. `StatusBadge` stays the one for the six run and node states (6.8).
 *
 * **Icon plus label, never colour alone**, and the tones reuse the run-state token triples that
 * `check:contrast` already measures in both themes, so a new tone cannot slip past that check. Every
 * coloured tone has an icon of its own when the caller gives none (feedback states): a check, a
 * warning triangle, a crossed circle, a turning loader (a dashed circle under reduced motion), a hand.
 * Neutral carries no meaning in its colour and takes the caller's icon only.
 *
 * `activity`: something under way for the person (the activity tint). `needs-you`: a person is waited
 * for; the one solid chip (Needs you's teal fill), so its shape tells it apart without colour.
 *
 * **As wide as its label, wherever it is put.** `w-fit` beats a grid or flex-column parent's
 * stretch, which otherwise drew a one-word state as a bar across the whole card.
 */
export type BadgeTone = "neutral" | "ok" | "warning" | "danger" | "activity" | "needs-you";

const STYLES: Record<BadgeTone, string> = {
  neutral: "border-status-waiting bg-status-waiting-bg text-status-waiting-fg",
  ok: "border-status-done bg-status-done-bg text-status-done-fg",
  // Timed out's triple: the one warning tone of the run states (paused, waits for something, unpublished).
  warning: "border-run-timed-out bg-run-timed-out-bg text-run-timed-out-fg",
  danger: "border-status-failed bg-status-failed-bg text-status-failed-fg",
  activity: "border-activity-border bg-activity-bg text-activity",
  "needs-you": "border-transparent bg-needs-you text-fg-on-needs-you",
};

const ICONS: Partial<Record<BadgeTone, LucideIcon>> = {
  ok: CircleCheck,
  warning: TriangleAlert,
  danger: CircleX,
  activity: LoaderCircle,
  "needs-you": Hand,
};

export type BadgeProps = Omit<ComponentProps<"span">, "children"> & { tone?: BadgeTone; icon?: LucideIcon; children: ReactNode };

/** Any other prop (`data-testid`, `title`, `aria-*`, `id`) goes to the chip itself; no wrapper needed. */
export function Badge({ tone = "neutral", icon, children, className, ...rest }: BadgeProps) {
  const Icon = icon ?? ICONS[tone];
  const turning = tone === "activity" && Icon === LoaderCircle;
  return (
    <span
      data-tone={tone}
      {...rest}
      className={cn("inline-flex w-fit items-center justify-self-start gap-inline-xs rounded-full border px-2 py-0.5 text-xs font-medium", STYLES[tone], className)}
    >
      {Icon && <Icon aria-hidden data-icon className={cn("size-3.5", turning && "fb-spin motion-reduce:hidden")} />}
      {turning && <CircleDashed aria-hidden data-static-twin className="hidden size-3.5 motion-reduce:inline" />}
      {children}
    </span>
  );
}
