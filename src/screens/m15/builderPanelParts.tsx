// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What both builders' panels show the same way** (oaf-ui#101 for the agent, #120 for the workflow): the
 * last-step line at the top of Assistant, which opens Steps, and the requests in the conversation with the
 * way out the held box needs said beside them.
 */
import { CircleCheck, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { groupLines, lineLabel, withoutCardlessAsks, type LogLine } from "./BuilderLog";

/** The cards in the conversation, with the way out the held box needs said beside them (#779). */
export function WaitingInline({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <div className="grid gap-2">
      {children}
      <p className="text-sm text-fg-muted">{t("waiting_for_you.hint")}</p>
    </div>
  );
}

/**
 * The last step the assistant did, in one line (proposal §3.5): it opens the Steps tab, the one place every
 * step and every change is listed.
 */
export function LastStep({ lines, approvalRules, onShow }: { lines: readonly LogLine[]; approvalRules: ReadonlyMap<string, string>; onShow(): void }) {
  const t = useT();
  const groups = groupLines(withoutCardlessAsks(lines, approvalRules));
  const last = groups.at(-1);
  if (!last) return <p className="text-xs text-fg-muted">{t("builder_canvas.no_steps")}</p>;
  const count = lines.length;
  return (
    <button
      type="button"
      data-testid="builder-last-step"
      onClick={onShow}
      className="flex min-h-target w-full items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-start text-sm text-fg hover:bg-surface-muted"
    >
      <CircleCheck aria-hidden className="size-4 shrink-0 text-fg-muted" />
      <span className="min-w-0 flex-1 truncate">{t("builder_canvas.last_step", { label: lineLabel(last.tool, t) })}</span>
      <span className="shrink-0 text-xs text-fg-muted">{t("builder_canvas.steps", { count })}</span>
      <span className="sr-only">{t("builder_canvas.steps_show")}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
    </button>
  );
}
