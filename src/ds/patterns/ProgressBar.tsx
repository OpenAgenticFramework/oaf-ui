// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useT } from "../../i18n";
import { cn } from "../cn";
import { useMounted } from "./Loading";

export interface ProgressBarProps {
  /** How much is done, from 0 to 1. Only when the real fraction is known; otherwise show Working. */
  value: number;
  /** The current step and how many there are, for "Step 3 of 4". */
  step?: number;
  total?: number;
  /** The bar's accessible name ("Migrating the copy"). */
  label: string;
  /** What is said once at the end (default "Finished"). */
  doneLabel?: string;
  className?: string;
}

const clamp = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/**
 * **A determinate progress bar** (d-activity progress A, approved 2026-12-20): an activity fill that grows
 * with `transform: scaleX` in 200 ms per update, a light sheen over the fill (`fb-sheen`, still under
 * reduced motion), and "Step 3 of 4 · 62 %" under it.
 *
 * `role=progressbar` with `aria-valuenow` (percent) and `aria-valuetext` (the same words as the line).
 * A polite status beside it speaks only when the step changes and at the end, never each percent.
 */
export function ProgressBar({ value, step, total, label, doneLabel, className }: ProgressBarProps) {
  const t = useT();
  const fraction = clamp(value);
  const percent = Math.round(fraction * 100);
  const hasSteps = step !== undefined && total !== undefined;
  const text = hasSteps ? t("ds.progress.step_percent", { current: step, total, percent }) : t("ds.progress.percent", { percent });
  const finished = percent >= 100;

  // What the status says: the step, and the end once. It changes only when the step does, so the
  // percent moving never re-announces it; mounted empty so the first step is announced too.
  const mounted = useMounted();
  const said = !mounted ? "" : finished ? (doneLabel ?? t("ds.progress.done")) : hasSteps ? t("ds.progress.step", { current: step, total }) : "";

  return (
    <div data-progress="" className={cn("grid gap-stack-xs", className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={text}
        className="relative h-1.5 overflow-hidden rounded-full bg-activity-track"
      >
        <div
          data-progress-fill=""
          className={cn("absolute inset-0 origin-left rounded-full bg-activity transition-transform duration-draw ease-out", !finished && "fb-sheen")}
          style={{ transform: `scaleX(${fraction})` }}
        />
      </div>
      <p aria-hidden className="m-0 text-caption text-fg-muted tabular-nums">
        {text}
      </p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
