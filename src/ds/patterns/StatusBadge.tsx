// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { CheckCircle2, Circle, Hand, LoaderCircle, MinusCircle, XCircle, type LucideIcon } from "lucide-react";
import { useT } from "../../i18n";
import { cn } from "../cn";

/** M16: the six run and node states (6.8). */
export type RunNodeState = "waiting" | "running" | "done" | "failed" | "skipped" | "waiting_for_person";

const ICONS: Record<RunNodeState, LucideIcon> = {
  waiting: Circle,
  running: LoaderCircle,
  done: CheckCircle2,
  failed: XCircle,
  skipped: MinusCircle,
  waiting_for_person: Hand,
};

// Full class names, so Tailwind sees each one.
const STYLES: Record<RunNodeState, string> = {
  waiting: "border-status-waiting bg-status-waiting-bg text-status-waiting-fg",
  running: "border-status-running bg-status-running-bg text-status-running-fg",
  done: "border-status-done bg-status-done-bg text-status-done-fg",
  failed: "border-status-failed bg-status-failed-bg text-status-failed-fg",
  // Skipped is dimmed in its fill; its border keeps the full state colour.
  skipped: "border-status-skipped bg-status-skipped-bg text-status-skipped-fg",
  waiting_for_person: "border-status-waiting_for_person bg-status-waiting_for_person-bg text-status-waiting_for_person-fg",
};

/**
 * M16: colour + icon + text label, never colour alone.
 *
 * `label` and `icon` say something more exact than the state's own word while keeping its colours
 * (an idle assistant conversation is *waiting*, but not on a person: oaf-ui's runs say so in words).
 */
export function StatusBadge({ state, className, label, icon }: { state: RunNodeState; className?: string; label?: string; icon?: LucideIcon }) {
  const t = useT();
  const Icon = icon ?? ICONS[state];
  return (
    <span
      data-state={state}
      className={cn("inline-flex w-fit items-center justify-self-start gap-inline-xs rounded-full border px-2 py-0.5 text-xs font-medium", STYLES[state], className)}
    >
      <Icon aria-hidden data-icon className={cn("size-3.5", state === "running" && "motion-safe:animate-spin")} />
      {label ?? t(`status.${state}`)}
    </span>
  );
}
