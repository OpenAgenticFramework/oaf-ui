// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What both builders' panels show the same way** (oaf-ui#101 for the agent, #120 for the workflow): the
 * last-step line at the top of Assistant, which opens Steps. The requests are docked above the box by each
 * builder (oaf-ui#134), with `WaitingForYou` in the conversation.
 */
import { CircleCheck, ChevronRight, TriangleAlert } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useT } from "../../i18n";
import { groupLines, lineLabel, refusalOf, refusalText, withoutCardlessAsks, type LogLine } from "./BuilderLog";
import { addCatalogue } from "../../i18n/lazy";
import builderCanvasWords from "../../i18n/lazy/builderCanvas.json";

// The last-step line's words, with the line (both builders draw it).
addCatalogue(builderCanvasWords);

/**
 * The last step the assistant did, in one line (proposal §3.5): it opens the Steps tab, the one place every
 * step and every change is listed. A last step the platform refused says so, with a warning icon and its
 * reason, never a check (oaf-ui#145, N1: a refused run read showed as "Last step: Read what happened in a run").
 */
export function LastStep({ lines, approvalRules, working = false, onShow }: { lines: readonly LogLine[]; approvalRules: ReadonlyMap<string, string>; working?: boolean; onShow(): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  const groups = groupLines(withoutCardlessAsks(lines, approvalRules));
  const last = groups.at(-1);
  // While a turn is out the assistant is starting, never "no steps yet" (oaf-ui#170).
  if (!last)
    return (
      <p data-testid="builder-last-step-empty" className="text-xs text-fg-muted">
        {t(working ? "builder_canvas.steps_starting" : "builder_canvas.no_steps")}
      </p>
    );
  const count = lines.length;
  const refused = refusalOf(last.lines[last.lines.length - 1]);
  // A refusal the assistant is already working past is not an alarm: no warning tone, and it says it goes on.
  const goingOn = !!refused && working;
  const label = lineLabel(last.tool, t);
  return (
    <button
      type="button"
      data-testid="builder-last-step"
      onClick={onShow}
      className="flex min-h-target w-full items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-start text-sm text-fg hover:bg-surface-muted"
    >
      {refused ? (
        <TriangleAlert aria-hidden data-tone={goingOn ? "muted" : "warning"} className={goingOn ? "size-4 shrink-0 text-fg-muted" : "size-4 shrink-0 text-warning"} />
      ) : (
        <CircleCheck aria-hidden className="size-4 shrink-0 text-fg-muted" />
      )}
      <span className="grid min-w-0 flex-1">
        <span className="truncate">{t(goingOn ? "builder_canvas.last_step_going_on" : refused ? "builder_canvas.last_step_refused" : "builder_canvas.last_step", { label })}</span>
        {refused && (
          <span className="truncate text-xs text-fg-muted" data-testid="builder-last-step-reason">
            {refusalText(refused, t, i18n)}
          </span>
        )}
      </span>
      <span className="shrink-0 text-xs text-fg-muted">{t("builder_canvas.steps", { count })}</span>
      <span className="sr-only">{t("builder_canvas.steps_show")}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" />
    </button>
  );
}

/**
 * The requests docked above the box (oaf-ui#134), each card's Approve and Reject sticky at its foot. On a phone's
 * sheet the dock is capped at 45 % of the view and scrolls inside; in a wider panel it keeps its whole height and
 * the tab's view scrolls instead (oaf-ui#352, requestDock.css). A new request starts at its top: the dock does not keep where the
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
