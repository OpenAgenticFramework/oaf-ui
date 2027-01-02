// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow run's log** (oaf-ui#26, oaf-ui#116; runs step 2, wave 2 C4b: the right panel's "Logs" tab): every
 * event in stream order, and for a step event the node it belongs to, as a button that chooses that step. It is the one place
 * the run's log lines are shown: the step's panel only counts them and turns on "Only the selected step".
 * Each row carries the same detail the plain timeline does (`eventDetail`): a log line's text, the
 * reason a run or a box stopped (OpenAgenticFramework#652). The chosen step's names are marked (`aria-current`).
 */
import { useTranslation } from "react-i18next";
import type { RunEvent } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { detailText, eventDetail, eventWords } from "./events";
import { StepRow } from "./StepRow";
import { revealRowOf, type StepReveal } from "./stepReveal";
import type { WorkflowRunModel } from "./workflowRun";

addCatalogue(runsScreenWords);

export function nodeOf(event: RunEvent, model: WorkflowRunModel): string | null {
  const p = (event.payload ?? {}) as Record<string, unknown>;
  if (typeof p.node_id === "string" && p.node_id !== "") return p.node_id;
  if (typeof p.step_id === "string") return model.nodeOfStep.get(p.step_id) ?? null;
  return null;
}

export function RunTimeline({
  events,
  model,
  onOpenNode,
  reveal,
  selected = null,
  only = false,
  wrap = true,
}: {
  events: readonly RunEvent[];
  model: WorkflowRunModel;
  onOpenNode(nodeId: string): void;
  /** A step to show: its rows are marked and the page scrolls to its failure. */
  reveal?: StepReveal | null;
  /** The chosen step: its names are marked. */
  selected?: string | null;
  /** Only the chosen step's rows. */
  only?: boolean;
  /** Long lines wrap; otherwise they scroll sideways. */
  wrap?: boolean;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "medium" });
  const target = reveal ? revealRowOf(events, reveal.step) : null;
  const shown = only && selected !== null ? events.filter((e) => nodeOf(e, model) === selected) : events;
  return (
    <div className={wrap ? "grid gap-2 px-inset-md py-2" : "grid gap-2 overflow-x-auto px-inset-md py-2 [&_li]:flex-nowrap [&_[data-testid=timeline-detail]]:whitespace-pre"}>
      {shown.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("runs.run.waiting_for_events")}</p>
      ) : (
        <ol aria-label={t("run_page.log.logs")} data-testid="workflow-timeline" className="grid gap-stack-sm">
          {shown.map((event) => {
            const node = nodeOf(event, model);
            const detail = eventDetail(event);
            return (
              <StepRow key={event.id} event={event} reveal={reveal} target={event.id === target}>
                <time dateTime={event.time} className="font-mono text-xs text-fg-muted">
                  {time.format(new Date(event.time))}
                </time>
                <span data-testid="event-words" className="text-sm text-fg">
                  {eventWords(event, t, (key) => i18n.exists(key), time)}
                </span>
                {node !== null && (
                  <Button
                    variant="link"
                    size="sm"
                    className="oaf-current h-auto px-0 font-mono aria-[current=true]:font-semibold aria-[current=true]:text-fg aria-[current=true]:underline"
                    aria-label={t("runs.workflow.open_step", { name: node })}
                    aria-current={node === selected ? "true" : undefined}
                    onClick={() => onOpenNode(node)}
                  >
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
