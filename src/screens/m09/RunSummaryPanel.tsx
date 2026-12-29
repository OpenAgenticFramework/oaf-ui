// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The right panel's Summary tab while no step is chosen** (runs step 2, ph3; wave 2 `run.html`): the run summary,
 * holding only what no other place of the page shows (each component lives in one place). The header already says
 * what ran, who started it, when and how long it took; the Timeline tab says each step's time; so the summary keeps
 * the totals, the files, and the run's own reference. Its hint reads as the panel's instruction, in the interface's
 * text size (run-6: not a caption).
 */
import type { ReactNode } from "react";

export function RunSummaryPanel({ hint, children }: { hint: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-stack-lg p-inset-md" data-testid="run-summary">
      <p className="text-ui text-fg-muted">{hint}</p>
      {children}
    </div>
  );
}
