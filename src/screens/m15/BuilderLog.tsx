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
 * **A test nobody was asked about** (OpenAgenticFramework#643): a test run whose request a rule
 * approved (a first build's test of a never-published draft, OpenAgenticFramework#597; the run's
 * `run.pending_action.approved` names the rule) involved no card, so its request and status checks
 * are not lines of their own and the run reads "Ran a test", not "Asked you to approve…".
 *
 * Under it, **the changes the assistant made** (`ChangeList`), each with **Undo** while the service
 * says it can be undone, and "Changed since — can't undo" with an offer to ask the assistant once the
 * target moved on after it (M15 rule 7, `UndoButton`).
 */
import type { RunEvent } from "../../api/runs";
import type { components } from "../../api/schema";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { StickyScroll } from "../../ds/patterns/StickyScroll";
import { showPane } from "../../ds/patterns/SplitPanes";
import { useT } from "../../i18n";
import { toolLabel } from "./assistantTools";
import { ChangeList } from "./ChangeList";

export type Change = components["schemas"]["Change"];

/** The events that are log lines: each is one API call the assistant made. */
export function logLinesOf(events: readonly RunEvent[]): RunEvent[] {
  return events.filter((e) => e.type === "run.tool_call.completed");
}

const payloadOf = (event: RunEvent) => (event.payload ?? {}) as Record<string, unknown>;
const toolOf = (event: RunEvent) => {
  const tool = payloadOf(event).tool_id;
  return typeof tool === "string" ? tool : "";
};

const TEST_RUN_OPERATIONS = new Set(["startAgentTestRun", "startWorkflowTestRun"]);

/** The pending action a test-run request call names: asked, checked or confirmed. */
function testActionOf(event: RunEvent): string | null {
  if (!toolOf(event).includes("request_test_run")) return null;
  const p = payloadOf(event);
  const input = (p.input ?? {}) as Record<string, unknown>;
  const result = (((p.output ?? {}) as Record<string, unknown>).result ?? {}) as Record<string, unknown>;
  for (const id of [input.action_id, input.approved_action_id, result.pending_action_id]) if (typeof id === "string") return id;
  return null;
}

/**
 * `lines` with the test runs no card was involved in (`byRule`: the actions a rule approved) as one
 * "Ran a test" line each: the call that started the run, its asking and checking calls left out.
 */
export function withoutCardlessAsks(lines: readonly RunEvent[], byRule: ReadonlyMap<string, string>): RunEvent[] {
  if (byRule.size === 0) return [...lines];
  const out: RunEvent[] = [];
  for (const event of lines) {
    const action = testActionOf(event);
    if (action === null || !byRule.has(action)) out.push(event);
    else if (TEST_RUN_OPERATIONS.has(callOf(event).operation)) out.push({ ...event, payload: { ...payloadOf(event), tool_id: "ran_test" } });
  }
  return out;
}

/** The words of a line's tool: the log's own for a test no card was involved in. */
const lineLabel = (tool: string, t: ReturnType<typeof useT>) => (tool === "ran_test" ? t("builder_words.ran_test") : toolLabel(tool, t));

/** `lines` with each run of consecutive calls to the same tool as one group, in order. */
export function groupLines(lines: readonly RunEvent[]): { tool: string; events: RunEvent[] }[] {
  const groups: { tool: string; events: RunEvent[] }[] = [];
  for (const event of lines) {
    const tool = toolOf(event);
    const last = groups.at(-1);
    if (last && last.tool === tool) last.events.push(event);
    else groups.push({ tool, events: [event] });
  }
  return groups;
}

/**
 * One call as its detail shows it: the public operation it made, what was asked and what came back.
 * The tool's id is left out on purpose: it is the assistant's internal name, and no reader of the
 * builder should meet one (OpenAgenticFramework#600); the operation is the API's own name for it.
 */
function callOf(event: RunEvent) {
  const p = payloadOf(event);
  const output = (p.output ?? {}) as Record<string, unknown>;
  return { operation: typeof output.operation === "string" ? output.operation : "", input: p.input ?? null, output: output.result ?? null };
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
}: {
  lines: readonly RunEvent[];
  changes: readonly Change[];
  onUndone(): void;
  onAsk?(message: string): void;
  /** Which rule approved each action nobody was asked about (`approvalRulesOf`). */
  approvalRules?: ReadonlyMap<string, string>;
}) {
  const t = useT();
  const lines = approvalRules ? withoutCardlessAsks(all, approvalRules) : all;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <h2 id={BUILDER_LOG_TITLE_ID} tabIndex={-1} className="text-base font-semibold text-fg">
        {t("assistant.workflow_builder.log_title")}
      </h2>
      {/* The steps and the changes scroll inside the panel, newest at the bottom, and stick there (#600). */}
      <StickyScroll count={lines.length + changes.length} label={t("assistant.workflow_builder.steps_scroll")} newLabel={t("assistant.workflow_builder.new_steps")}>
      <div className="grid gap-4 pr-1">
        <div className="grid gap-2">
        {lines.length === 0 ? (
          <p className="text-sm text-fg-muted">{t("assistant.workflow_builder.log_empty")}</p>
        ) : (
          <ol className="grid gap-1.5" aria-label={t("assistant.workflow_builder.log_title")}>
            {groupLines(lines).map(({ tool, events }) => {
              const label = lineLabel(tool, t);
              const calls = events.map(callOf);
              return (
                <li
                  key={events[0].id}
                  data-testid="builder-log-line"
                  data-tool={tool}
                  data-count={events.length}
                  data-operations={calls.map((c) => c.operation).join(" ")}
                  className="text-sm text-fg"
                >
                  <DetailOnDemand
                    summary={<span>{events.length > 1 ? t("assistant.workflow_builder.log_repeated", { label, count: events.length }) : label}</span>}
                    raw={calls.length > 1 ? calls : calls[0]}
                  />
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
