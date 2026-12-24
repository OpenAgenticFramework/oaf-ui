// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The right panel while no step is chosen** (runs step 2, ph3): the run summary, holding only what no other place
 * of the page shows (each component lives in one place). The header already says what ran, who started it, when
 * and how long it took; the timeline says each step's time; so the summary keeps the totals, the files, and the
 * run's own reference.
 */
import type { ReactNode } from "react";
import { useT } from "../../i18n";

export function RunSummaryPanel({ hint, name, children }: { hint: string; name: string | null; children: ReactNode }) {
  const t = useT();
  return (
    <section aria-labelledby="run-summary-title" className="flex min-h-0 flex-1 flex-col" data-testid="run-summary">
      <div className="grid flex-none gap-0.5 border-b border-border px-inset-md py-inset-sm">
        <h2 id="run-summary-title" tabIndex={-1} data-pane-stop="" className="text-lg font-semibold text-fg">
          {t("run_page.summary.title")}
        </h2>
        {name && <p className="text-sm wrap-anywhere text-fg-muted">{name}</p>}
      </div>
      <div className="oaf-bench-scroll grid content-start gap-stack-lg p-inset-md">
        <p className="text-caption text-fg-muted">{hint}</p>
        {children}
      </div>
    </section>
  );
}
