// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What both builders' panels show the same way** (oaf-ui#101 for the agent, #120 for the workflow): the
 * last-step line at the top of Assistant, which opens Steps. The requests are docked above the box by each
 * builder (oaf-ui#134), with `WaitingForYou` in the conversation.
 */
import { CircleCheck, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useT } from "../../i18n";
import { groupLines, lineLabel, withoutCardlessAsks, type LogLine } from "./BuilderLog";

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

/**
 * The requests docked above the box (oaf-ui#134), capped at 45 % of the view and scrolling inside, each card's
 * Approve and Reject sticky at its foot. A new request starts at its top: the dock does not keep where the
 * previous card was scrolled, which left a summary of the new card half under the sticky actions (oaf-ui#141).
 * The scroll padding keeps what takes focus clear of those actions and of the dock's top edge.
 */
export function RequestsDock({ ids, children }: { ids: readonly string[]; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = ids.join(" ");
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [key]);
  return (
    <div ref={ref} data-testid="builder-requests" className="grid max-h-[45dvh] scroll-pt-2 scroll-pb-20 gap-3 overflow-y-auto">
      {children}
    </div>
  );
}
