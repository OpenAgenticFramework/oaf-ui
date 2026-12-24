// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The head of the right panel while a step is chosen** (runs step 2, ph3), the same on a workflow run and an agent
 * run: "Run summary" to go back (Escape does the same), the step's name and kind, Previous and Next, and
 * "Step N of M" with the step's state and time.
 */
import { ArrowLeft, ChevronDown, ChevronUp } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";

export function StepPanelHead({
  headingId,
  name,
  kind,
  index,
  total,
  badge,
  onBack,
  onMove,
}: {
  headingId: string;
  name: ReactNode;
  kind: ReactNode;
  /** The step's place, from 0. */
  index: number;
  total: number;
  /** The step's state and time, as the diagram says them. */
  badge: ReactNode;
  onBack(): void;
  onMove(by: -1 | 1): void;
}) {
  const t = useT();
  return (
    <div className="grid gap-stack-sm border-b border-border px-inset-md pt-inset-sm pb-inset-md">
      <Button
        variant="ghost"
        size="sm"
        className="-ms-2 w-fit"
        onClick={onBack}
        aria-label={t("run_page.step.back_label")}
        aria-keyshortcuts="Escape"
        title={t("run_page.step.back_title")}
        data-testid="step-back"
      >
        <ArrowLeft aria-hidden />
        {t("run_page.summary.title")}
      </Button>
      <div className="flex items-start gap-2">
        <div className="grid min-w-0 flex-1 gap-0.5">
          {/* The pane's stop for F6, and where focus goes when a step is chosen. */}
          <h2 id={headingId} tabIndex={-1} data-pane-stop="" className="text-lg font-semibold wrap-anywhere text-fg focus-visible:outline-2 focus-visible:outline-accent">
            {name}
          </h2>
          {kind && <p className="text-sm text-fg-muted">{kind}</p>}
        </div>
        <Button variant="ghost" size="icon" aria-label={t("run_page.step.previous")} disabled={index <= 0} onClick={() => onMove(-1)} data-testid="step-previous">
          <ChevronUp aria-hidden />
        </Button>
        <Button variant="ghost" size="icon" aria-label={t("run_page.step.next")} disabled={index >= total - 1} onClick={() => onMove(1)} data-testid="step-next">
          <ChevronDown aria-hidden />
        </Button>
      </div>
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm" data-testid="step-place">
        <span className="text-fg-muted tabular-nums">{t("run_page.step.of", { n: index + 1, total })}</span>
        {badge}
      </p>
    </div>
  );
}

/** One fact about the step ("Started 10:41:11"), in the compact grid under the head. */
export function Fact({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="grid min-w-0">
      <dt className="text-caption text-fg-muted">{label}</dt>
      <dd data-testid={testId} className="text-sm wrap-anywhere text-fg tabular-nums">
        {children}
      </dd>
    </div>
  );
}

export const FACTS_CLASS = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,7rem),1fr))] gap-x-4 gap-y-2";
