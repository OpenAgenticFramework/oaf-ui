// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent run's events** (oaf-ui#116; runs step 2: the run page's right panel, its "Events" tab): every event of the
 * run in stream order. The trace tells the same story in a person's words; this is the record behind it. The first
 * event of each trace step names it, as a button that chooses that step (run-9: only where the step changes, not on
 * every row); the chosen step's names are marked (`aria-current`) and "Only the selected step" keeps its events alone.
 *
 * **Everything the person reads comes from a key**: each event through `runs.event.*`, a failure through
 * its code in the catalogue. A tool call is a row with the tool's name, its state and, for `files.*`, the
 * path. What a repository supplied — a path, a code — is rendered as text and never as markup. A type
 * this build has no words for is shown as the service named it rather than dropped.
 *
 * A row that arrives while the page is open enters once (`fb-enter`, feedback states); the Steps list
 * above is what says it aloud, so the record stays quiet.
 */
import { useTranslation } from "react-i18next";
import { Button } from "../../ds/components/button";
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { cn } from "../../ds/cn";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { closedToolStarts, detailText, eventDetail, eventWords, quotableCode, toolRowOf } from "./events";
import { useFreshIds } from "./trace";
import { StepRow } from "./StepRow";
import { revealRowOf, type StepReveal } from "./stepReveal";

addCatalogue(runsScreenWords);

export function RawTimeline({
  run,
  events,
  error,
  reveal,
  stepOf,
  selected = null,
  only = false,
  wrap = true,
  onSelect,
}: {
  run: Run | undefined;
  events: readonly RunEvent[];
  error: boolean;
  /** A step to show: its rows are marked and the page scrolls to its failure. */
  reveal?: StepReveal | null;
  /** The trace step an event belongs to (its id and name), if any. */
  stepOf?: (event: RunEvent) => { id: string; label: string } | null;
  selected?: string | null;
  only?: boolean;
  wrap?: boolean;
  onSelect?(id: string): void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "medium" });
  const closed = closedToolStarts(events);
  const target = reveal ? revealRowOf(events, reveal.step) : null;
  const fresh = useFreshIds(events.map((e) => e.id));
  const shown = only && selected !== null && stepOf ? events.filter((e) => stepOf(e)?.id === selected) : events;
  if (shown.length === 0)
    // Nothing to say about events when the read itself was refused: the alert above says why, and
    // "waiting for the first events" would be a claim that something is still coming.
    return <p className="text-sm text-fg-muted empty:hidden">{error ? "" : t("runs.run.waiting_for_events")}</p>;
  return (
    <ol aria-label={t("run_page.log.events")} data-testid="run-events" className={cn("grid gap-stack-sm px-inset-md py-2", !wrap && "overflow-x-auto [&_li]:flex-nowrap [&_li_span]:whitespace-nowrap")}>
      {shown.map((event, n) => {
        const step = stepOf?.(event) ?? null;
        // The step's name on its first row only: the rows under it are its own until the step changes (run-9).
        const stepChanged = step !== null && (n === 0 || stepOf?.(shown[n - 1])?.id !== step.id);
        const detail = eventDetail(event);
        const tool = toolRowOf(event);
        return (
          <StepRow key={event.id} event={event} reveal={reveal} target={event.id === target}>
            <span data-fresh={fresh.has(event.id) || undefined} className={cn("flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-stack-xs", fresh.has(event.id) && "fb-enter")}>
              <time dateTime={event.time} className="font-mono text-xs text-fg-muted">
                {time.format(new Date(event.time))}
              </time>
              <span data-testid="event-words" className="text-sm text-fg">
                {eventWords(event, t, (key) => i18n.exists(key), time)}
              </span>
              {step && stepChanged && onSelect && (
                <Button
                  variant="link"
                  size="link"
                  className="oaf-current aria-[current=true]:font-semibold aria-[current=true]:text-fg aria-[current=true]:underline"
                  aria-label={t("run_page.step.choose", { name: step.label })}
                  aria-current={step.id === selected ? "true" : undefined}
                  onClick={() => onSelect(step.id)}
                  data-testid="event-step"
                >
                  {step.label}
                </Button>
              )}
              {tool && (
                <>
                  <span data-testid="tool-name" className="font-mono text-xs text-fg">
                    {tool.toolId}
                  </span>
                  {tool.path !== null && (
                    <span data-testid="tool-path" className="font-mono text-xs break-all text-fg-muted">
                      {tool.path}
                    </span>
                  )}
                  {/* A start row is a moment: it says "Running" only while its call is open and the run
                    is still going. Once the call ends, its own row carries the result. */}
                {(tool.state !== "running" || (!closed.has(event.id) && run !== undefined && !isRunOver(run))) && <StatusBadge state={tool.state} />}
                {/* A code this build knows reads through the catalogue. Any other failure reads "The
                    tool failed", with the code (filtered and capped) as a reference. */}
                  {tool.state === "failed" &&
                    (tool.errorCode !== null && i18n.exists(`errors.${tool.errorCode}`) ? (
                      <span className="text-sm text-fg-muted">{t(`errors.${tool.errorCode}`)}</span>
                    ) : (
                      <span className="flex items-baseline gap-2 text-sm text-fg-muted">
                        {t("runs.run.tool_failed")}
                        {tool.errorCode !== null && quotableCode(tool.errorCode) !== null && (
                          <code data-testid="tool-error-code" className="font-mono text-xs">
                            {quotableCode(tool.errorCode)}
                          </code>
                        )}
                      </span>
                    ))}
                </>
              )}
              {detail && <span className={`text-sm text-fg-muted ${detail.kind === "text" ? "" : "wrap-break-word"}`}>{detailText(detail, t, (key) => i18n.exists(key))}</span>}
            </span>
          </StepRow>
        );
      })}
    </ol>
  );
}
