// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow run's timeline, in the run page's Details (oaf-ui#26, oaf-ui#116): every event in stream order, and
 * for a step event the node it belongs to, as a button that opens that node's panel. It is the second
 * way to follow a run — in time rather than in space — and a keyboard path to every node that ran.
 * Each row carries the same detail the plain timeline does (`eventDetail`): a log line's text, the
 * reason a run or a box stopped (OpenAgenticFramework#652).
 */
import { useTranslation } from "react-i18next";
import type { RunEvent } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import { detailText, eventDetail, eventKey } from "./events";
import { StepRow } from "./StepRow";
import { revealRowOf, type StepReveal } from "./stepReveal";
import type { WorkflowRunModel } from "./workflowRun";

function nodeOf(event: RunEvent, model: WorkflowRunModel): string | null {
  const p = (event.payload ?? {}) as Record<string, unknown>;
  if (typeof p.node_id === "string" && p.node_id !== "") return p.node_id;
  if (typeof p.step_id === "string") return model.nodeOfStep.get(p.step_id) ?? null;
  return null;
}

export function RunTimeline({ events, model, onOpenNode, reveal }: { events: readonly RunEvent[]; model: WorkflowRunModel; onOpenNode(nodeId: string): void; /** A step to show: its rows are marked and the page scrolls to its failure. */ reveal?: StepReveal | null }) {
  const t = useT();
  const { i18n } = useTranslation();
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "medium" });
  const target = reveal ? revealRowOf(events, reveal.step) : null;
  return (
    <div className="grid gap-2">
      {events.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("runs.run.waiting_for_events")}</p>
      ) : (
        <ol aria-label={t("run_page.details.timeline")} data-testid="workflow-timeline" className="grid gap-stack-sm">
          {events.map((event) => {
            const key = eventKey(event.type);
            const node = nodeOf(event, model);
            const detail = eventDetail(event);
            return (
              <StepRow key={event.id} event={event} reveal={reveal} target={event.id === target}>
                <time dateTime={event.time} className="font-mono text-xs text-fg-muted">
                  {time.format(new Date(event.time))}
                </time>
                <span className="text-sm text-fg">{i18n.exists(key) ? t(key) : event.type}</span>
                {node !== null && (
                  <Button variant="link" size="sm" className="h-auto px-0 font-mono" aria-label={t("runs.workflow.open_step", { name: node })} onClick={() => onOpenNode(node)}>
                    {node}
                  </Button>
                )}
                {/* A log line, or the reason a box stopped, as it came; a code through the catalogue. */}
                {detail && (
                  // A log line breaks anywhere (a path, a hash); a code in words breaks between words only
                  // (oaf-ui#144: "run agai|n" at 390).
                  <span data-testid="timeline-detail" className={`text-sm whitespace-pre-wrap text-fg-muted ${detail.kind === "text" ? "break-all" : "wrap-break-word"}`}>
                    {detailText(detail, t, (key) => i18n.exists(key))}
                  </span>
                )}
              </StepRow>
            );
          })}
        </ol>
      )}
    </div>
  );
}
