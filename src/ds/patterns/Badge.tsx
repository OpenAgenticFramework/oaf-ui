// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../cn";

/**
 * M16: a small labelled chip for a state that is not a run or node state — a provider's key test, a
 * workspace's lifecycle. `StatusBadge` stays the one for the six run and node states (6.8).
 *
 * **Icon plus label, never colour alone**, and the tones reuse the run-state token triples that
 * `check:contrast` already measures in both themes, so a new tone cannot slip past that check.
 *
 * **As wide as its label, wherever it is put.** `w-fit` beats a grid or flex-column parent's
 * stretch, which otherwise drew a one-word state as a bar across the whole card.
 */
export type BadgeTone = "neutral" | "ok" | "danger";

const STYLES: Record<BadgeTone, string> = {
  neutral: "border-status-waiting bg-status-waiting-bg text-status-waiting-fg",
  ok: "border-status-done bg-status-done-bg text-status-done-fg",
  danger: "border-status-failed bg-status-failed-bg text-status-failed-fg",
};

export function Badge({ tone = "neutral", icon: Icon, children, className }: { tone?: BadgeTone; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span
      data-tone={tone}
      className={cn("inline-flex w-fit items-center justify-self-start gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium", STYLES[tone], className)}
    >
      {Icon && <Icon aria-hidden data-icon className="size-3.5" />}
      {children}
    </span>
  );
}
