// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The builder's live log** (design 7.3 step 4, the second quarter): the one place the assistant's
 * steps are shown (OpenAgenticFramework#600; the chat only counts them). Every
 * `run.tool_call.completed` in its event stream is accounted for, nothing dropped: consecutive calls
 * of the same tool are one line ("Looked up the tools it can use ×4") whose detail lists each call,
 * so the pane stays readable when a turn reads the same thing over and over. Each line is in plain
 * words, for a technical reader too, and never the tool's id (`toolLabel`); the calls themselves are
 * one click away (`DetailOnDemand`).
 *
 * **A call is two events, and a line reads both** (`LogLine`, `logLinesOf`): the request is on the
 * start and the answer is on the completion.
 *
 * **A test nobody was asked about** (OpenAgenticFramework#643): a test run whose request a rule
 * approved (a first build's test of a never-published draft, OpenAgenticFramework#597; the run's
 * `run.pending_action.approved` names the rule) involved no card, so its request and status checks
 * are not lines of their own and the run reads "Ran a test", not "Asked you to approve…".
 *
 * Under it, **the changes the assistant made** (`ChangeList`), each with **Undo** while the service
 * says it can be undone, and "Changed since — can't undo" with an offer to ask the assistant once the
 * target moved on after it (M15 rule 7, `UndoButton`).
 */
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { RunEvent } from "../../api/runs";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { StickyScroll } from "../../ds/patterns/StickyScroll";
import { showPane } from "../../ds/patterns/SplitPanes";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { toolLabel } from "./assistantTools";
import { ChangeList } from "./ChangeList";

addCatalogue(assistantScreenWords);

export type Change = components["schemas"]["Change"];

const payloadOf = (event: RunEvent) => (event.payload ?? {}) as Record<string, unknown>;
const toolOf = (event: RunEvent) => {
  const tool = payloadOf(event).tool_id;
  return typeof tool === "string" ? tool : "";
};
const recordOf = (value: unknown) => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});

/**
 * One API call as the log shows it: the `run.tool_call.completed` event, and the request its
 * `run.tool_call.started` carried.
 *
 * The box reports every call as a **pair** (`assistant_tools/executor.py`, `_line`): the start
 * carries the request (`path`, and `query` or `body` when it had one) and nothing else, and the
 * completion carries the API's answer as `output`, or `error` with the catalogued code when the
 * call was refused. So neither event alone is a readable line, and the UI reads both
 * (OpenAgenticFramework/oaf-ui#57 — it read `payload.output.operation` and `payload.output.result`,
 * which the box has never written, so every detail opened empty).
 */
export interface LogLine {
  /** The call's completed event: its identity, its tool and its answer. */
  event: RunEvent;
  /** The request `run.tool_call.started` carried, or null when that event is not in the stream. */
  request: Record<string, unknown> | null;
}

/**
 * The log's lines: one per `run.tool_call.completed`, each paired with its own start.
 *
 * A completed event closes the **oldest open start of the same tool**, in event order, as the run
 * page's `closedToolStarts` pairs them: the box makes one call at a time and names both events for
 * the step that made it, so that is exact. A start with no completion is a call still running and
 * is not a line yet; a completion whose start is missing (an older run, or a stream read from the
 * middle) is still a line, with no request to show.
 */
export function logLinesOf(events: readonly RunEvent[]): LogLine[] {
  const open: { tool: string; request: Record<string, unknown> | null }[] = [];
  const lines: LogLine[] = [];
  for (const event of events) {
    if (event.type === "run.tool_call.started") {
      const input = payloadOf(event).input;
      open.push({ tool: toolOf(event), request: input === null || input === undefined ? null : recordOf(input) });
      continue;
    }
    if (event.type !== "run.tool_call.completed") continue;
    const at = open.findIndex((s) => s.tool === toolOf(event));
    lines.push({ event, request: at >= 0 ? open[at].request : null });
    if (at >= 0) open.splice(at, 1);
  }
  return lines;
}

/**
 * The public path a call was made to (`OPERATIONS` in the box's `_api`), or "".
 *
 * Empty is not only "no start event": the box replaces a request over `MAX_EVENT_PAYLOAD_BYTES`
 * with `{ omitted: "too_large" }`, which takes the path with it. So a reader of an empty path gets
 * the plain line and its answer, never a wrong path.
 */
function pathOf(line: LogLine): string {
  const path = line.request?.path;
  return typeof path === "string" ? path : "";
}

/** A call that starts a test run: `startAgentTestRun` and `startWorkflowTestRun` share this path. */
const TEST_RUN_PATH = /\/test-runs$/;
/** `getPendingAction`'s path, which is where the action's id is on the checking call. */
const PENDING_ACTION_PATH = /^\/v1\/pending-actions\/([^/?#]+)$/;

/**
 * The pending action a test-run request call names: asked, checked or confirmed.
 *
 * Three places, because the three calls carry it in three ways: the confirming call sends it as
 * `approved_action_id` in its body, the asking and checking calls are answered with the pending
 * action itself (so `output.id`), and a checking call that was refused has no answer at all — its
 * path still names the action.
 */
function testActionOf(line: LogLine): string | null {
  if (!toolOf(line.event).includes("request_test_run")) return null;
  const body = recordOf(line.request?.body);
  const answer = recordOf(payloadOf(line.event).output);
  const inPath = PENDING_ACTION_PATH.exec(pathOf(line))?.[1];
  for (const id of [body.approved_action_id, answer.id, inPath]) if (typeof id === "string" && id !== "") return id;
  return null;
}

/**
 * `lines` with the test runs no card was involved in (`byRule`: the actions a rule approved) as one
 * "Ran a test" line each: the call that started the run, its asking and checking calls left out.
 */
export function withoutCardlessAsks(lines: readonly LogLine[], byRule: ReadonlyMap<string, string>): LogLine[] {
  if (byRule.size === 0) return [...lines];
  const out: LogLine[] = [];
  for (const line of lines) {
    const action = testActionOf(line);
    if (action === null || !byRule.has(action)) out.push(line);
    else if (TEST_RUN_PATH.test(pathOf(line))) out.push({ ...line, event: { ...line.event, payload: { ...payloadOf(line.event), tool_id: "ran_test" } } });
  }
  return out;
}

/** The words of a line's tool: the log's own for a test no card was involved in. */
export const lineLabel = (tool: string, t: ReturnType<typeof useT>) => (tool === "ran_test" ? t("builder_words.ran_test") : toolLabel(tool, t));

/**
 * **A refused call says so** (oaf-ui#145, N1): the catalogued code a call's completion carried when it
 * was refused (`error.code`), or `null` when it worked. A refused read ("Read what happened in a run",
 * `auth.forbidden`) read as done, because the line showed its label alone and the refusal only in the
 * technical detail.
 */
export function refusalOf(line: LogLine): string | null {
  const code = recordOf(payloadOf(line.event).error).code;
  return typeof code === "string" && code !== "" ? code : null;
}

/** A refusal in the person's words: the error catalogue's text for its code, else the code itself. */
export function refusalText(code: string, t: ReturnType<typeof useT>, i18n: { exists(key: string): boolean }): string {
  return i18n.exists(`errors.${code}`) ? t(`errors.${code}`) : code;
}

/**
 * The approvals whose last confirmed call the platform refused (oaf-ui#170, review of #399). A refused publish rolls
 * its version back and leaves the approval approved and unused, so a retry after a fix can use it (oaf-api m06):
 * the log is what says that call is over. A later call naming the same approval takes it out again.
 */
export function refusedApprovals(lines: readonly LogLine[]): ReadonlySet<string> {
  const refused = new Set<string>();
  for (const line of lines) {
    const id = recordOf(line.request?.body).approved_action_id;
    if (typeof id !== "string" || id === "") continue;
    if (refusalOf(line)) refused.add(id);
    else refused.delete(id);
  }
  return refused;
}

/** `lines` with each run of consecutive calls to the same tool as one group, in order. */
export function groupLines(lines: readonly LogLine[]): { tool: string; lines: LogLine[] }[] {
  const groups: { tool: string; lines: LogLine[] }[] = [];
  for (const line of lines) {
    const tool = toolOf(line.event);
    const last = groups.at(-1);
    if (last && last.tool === tool) last.lines.push(line);
    else groups.push({ tool, lines: [line] });
  }
  return groups;
}

/**
 * One call as its detail shows it: the request that was made, and what came back — the API's answer,
 * or the catalogued error code when the call was refused (a refused call's `output` is always null,
 * so showing it beside the error would only be noise).
 *
 * The tool's id is left out on purpose: it is the assistant's internal name, and no reader of the
 * builder should meet one (OpenAgenticFramework#600). The request names the public operation well
 * enough for a technical reader, because it holds the path.
 */
function callOf(line: LogLine): Record<string, unknown> {
  const error = payloadOf(line.event).error;
  const request = { request: line.request };
  return error === null || error === undefined ? { ...request, output: payloadOf(line.event).output ?? null } : { ...request, error };
}

export const BUILDER_LOG_TITLE_ID = "builder-log-title";

/** Brings the log into view and moves focus to it: the chat's "Show" on a turn's steps. */
export function showBuilderLog(): void {
  // Below 1280px the log is a tab of its own (OpenAgenticFramework#654): show it first.
  showPane("log");
  const title = document.getElementById(BUILDER_LOG_TITLE_ID);
  title?.scrollIntoView({ block: "start" });
  title?.focus();
}

export function BuilderLog({
  lines: all,
  changes,
  onUndone,
  onAsk,
  approvalRules,
  description,
  showOnCanvas,
}: {
  lines: readonly LogLine[];
  changes: readonly Change[];
  onUndone(): void;
  onAsk?(message: string): void;
  /** Which rule approved each action nobody was asked about (`approvalRulesOf`). */
  approvalRules?: ReadonlyMap<string, string>;
  /** A line under the heading saying what the log holds (the agent builder's Steps tab). */
  description?: string;
  /**
   * The workflow builder's "Show on canvas" (oaf-ui#120): the step a line changed, when one is still on the
   * canvas (`nodeOf`), and what showing it does. Left out, the lines offer nothing beside their detail.
   */
  showOnCanvas?: { nodeOf(line: LogLine): string | null; onShow(nodeId: string): void };
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const lines = approvalRules ? withoutCardlessAsks(all, approvalRules) : all;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <h2 id={BUILDER_LOG_TITLE_ID} tabIndex={-1} className="text-base font-semibold text-fg">
        {t("assistant.workflow_builder.log_title")}
      </h2>
      {description && <p className="text-sm text-fg-muted">{description}</p>}
      {/* The steps and the changes scroll inside the panel, newest at the bottom, and stick there (#600). */}
      <StickyScroll count={lines.length + changes.length} label={t("assistant.workflow_builder.steps_scroll")} newLabel={t("assistant.workflow_builder.new_steps")}>
      <div className="grid gap-4 pr-1">
        <div className="grid gap-2">
        {lines.length === 0 ? (
          <p className="text-sm text-fg-muted">{t("assistant.workflow_builder.log_empty")}</p>
        ) : (
          <ol className="grid gap-stack-sm" aria-label={t("assistant.workflow_builder.log_title")}>
            {groupLines(lines).map((group) => {
              const label = lineLabel(group.tool, t);
              const calls = group.lines.map(callOf);
              // The group's latest call decides: a refused one is said beside the label, in words.
              const refused = refusalOf(group.lines[group.lines.length - 1]);
              const node = showOnCanvas ? group.lines.map(showOnCanvas.nodeOf).filter((id) => id !== null).at(-1) : undefined;
              return (
                <li
                  key={group.lines[0].event.id}
                  data-testid="builder-log-line"
                  data-tool={group.tool}
                  data-count={group.lines.length}
                  // The public path of each call behind this line, so a test can hold the log to the
                  // calls the run made, one to one (`every_log_line_maps_to_one_api_call`).
                  data-paths={group.lines.map(pathOf).join(" ")}
                  data-refused={refused ?? undefined}
                  className="text-sm text-fg"
                >
                  <DetailOnDemand
                    summary={
                      <span>
                        {group.lines.length > 1 ? t("assistant.workflow_builder.log_repeated", { label, count: group.lines.length }) : label}
                        {refused && (
                          <span className="ms-2 inline-flex items-center gap-1 text-danger" data-testid="builder-log-refused">
                            <TriangleAlert aria-hidden className="size-3.5 shrink-0" />
                            {t("builder_words.refused", { reason: refusalText(refused, t, i18n) })}
                          </span>
                        )}
                      </span>
                    }
                    raw={calls.length > 1 ? calls : calls[0]}
                  />
                  {node && showOnCanvas && (
                    <div className="mt-1">
                      <Button variant="ghost" size="sm" data-testid="builder-show-on-canvas" className="min-h-target" onClick={() => showOnCanvas.onShow(node)}>
                        {t("builder_words.show_on_canvas")}
                        <span className="sr-only">: {node}</span>
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        </div>
        <ChangeList changes={changes} onUndone={onUndone} onAsk={onAsk} />
      </div>
      </StickyScroll>
    </div>
  );
}
