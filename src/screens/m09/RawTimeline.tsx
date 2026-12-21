// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The full timeline** (oaf-ui#116): every event of the run in stream order, folded in the run page's
 * Details (open by default only for a technical reader). The Steps list tells the same story in a
 * person's words; this is the record behind it.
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
import { isRunOver, type Run, type RunEvent } from "../../api/runs";
import { cn } from "../../ds/cn";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { closedToolStarts, detailText, eventDetail, eventKey, quotableCode, toolRowOf } from "./events";
import { useFreshIds } from "./trace";
import { StepRow } from "./StepRow";
import { revealRowOf, type StepReveal } from "./stepReveal";

export function RawTimeline({ run, events, error, reveal }: { run: Run | undefined; events: readonly RunEvent[]; error: boolean; /** A step to show: its rows are marked and the page scrolls to its failure. */ reveal?: StepReveal | null }) {
  const t = useT();
  const { i18n } = useTranslation();
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "medium" });
  const closed = closedToolStarts(events);
  const target = reveal ? revealRowOf(events, reveal.step) : null;
  const fresh = useFreshIds(events.map((e) => e.id));
  if (events.length === 0)
    // Nothing to say about events when the read itself was refused: the alert above says why, and
    // "waiting for the first events" would be a claim that something is still coming.
    return <p className="text-sm text-fg-muted empty:hidden">{error ? "" : t("runs.run.waiting_for_events")}</p>;
  return (
    <ol aria-label={t("run_page.details.timeline")} className="grid gap-stack-sm">
      {events.map((event) => {
        const key = eventKey(event.type);
        const detail = eventDetail(event);
        const tool = toolRowOf(event);
        return (
          <StepRow key={event.id} event={event} reveal={reveal} target={event.id === target}>
            <span data-fresh={fresh.has(event.id) || undefined} className={cn("flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-stack-xs", fresh.has(event.id) && "fb-enter")}>
              <time dateTime={event.time} className="font-mono text-xs text-fg-muted">
                {time.format(new Date(event.time))}
              </time>
              <span className="text-sm text-fg">{i18n.exists(key) ? t(key) : event.type}</span>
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
