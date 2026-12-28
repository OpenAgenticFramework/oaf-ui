// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The head of the right panel while a step is chosen** (runs step 2, ph3; wave 2 mockup `run.html`), the same on a
 * workflow run and an agent run, above the panel's tabs: "Summary" to go back (Escape does the same), "Step N of M",
 * Previous and Next on one row; then the step's name (the panel's heading and F6 stop), its kind, and its state and
 * time as the diagram says them.
 */
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";

export function StepPanelHead({
  headingId,
  name,
  kind,
  leading,
  index,
  total,
  badge,
  onBack,
  onMove,
}: {
  headingId: string;
  name: ReactNode;
  kind: ReactNode;
  /** Before the name: an agent step's avatar (the agent's own, never a generic glyph). */
  leading?: ReactNode;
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
    <div className="grid flex-none grid-cols-[minmax(0,1fr)] gap-stack-xs border-b border-border px-inset-md pt-1 pb-inset-sm">
      {/* `gap-hit-sm`: the buttons' 44 px regions meet without overlapping (TOKENS.md "Sizes"). At large text the row
          wraps (Previous and Next under Back) rather than reach past the panel (accessibility.md › Vision). */}
      <div className="flex min-w-0 flex-wrap items-center gap-hit-sm">
        <Button
          variant="ghost"
          size="sm"
          className="-ms-2"
          onClick={onBack}
          aria-label={t("run_page.step.back_label")}
          aria-keyshortcuts="Escape"
          title={t("run_page.step.back_title")}
          data-testid="step-back"
        >
          <ChevronLeft aria-hidden />
          {t("run_page.panel.summary")}
        </Button>
        <span className="flex-1" />
        <Button variant="ghost" size="icon" aria-label={t("run_page.step.previous")} disabled={index <= 0} onClick={() => onMove(-1)} data-testid="step-previous">
          <ChevronLeft aria-hidden />
        </Button>
        <Button variant="ghost" size="icon" className="-me-2" aria-label={t("run_page.step.next")} disabled={index >= total - 1} onClick={() => onMove(1)} data-testid="step-next">
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        {leading && <span className="flex-none self-center">{leading}</span>}
        {/* The pane's stop for F6, and where focus goes when a step is chosen. */}
        <h2 id={headingId} tabIndex={-1} data-pane-stop="" className="min-w-0 text-lg font-semibold wrap-anywhere text-fg focus-visible:outline-2 focus-visible:outline-accent">
          {name}
        </h2>
        {kind && <p className="min-w-0 text-sm wrap-anywhere text-fg-muted">{kind}</p>}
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
