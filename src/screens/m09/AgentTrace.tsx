// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent run's steps** (phase 3 Task 5f; design 6.6 and 6.8): each model call with the model
 * asked for and the one that answered, each tool call with its input and output, the points where
 * outside content was read, child runs inline and openable, and approvals still waiting.
 *
 * - **What the engine cannot show is said plainly** (M07: an engine sends an optional event only when
 *   its descriptor declares it). `optionalEvents` is the descriptor's list; oaf-api does not serve
 *   descriptors yet, so the run page passes `null` and no note is shown until it does.
 * - **The limit that ended the run is named** (`limit_hit`, or the last `run.limit.reached`).
 * - A waiting approval links to its page, where it is answered (who may answer is that page's and
 *   the service's decision); its subject is built from the tool it is about (`useActionSubject`).
 */
import { useQuery } from "@tanstack/react-query";
import { Hand, Info, ShieldAlert, TimerOff } from "lucide-react";
import { useId } from "react";
import { useApi } from "../../api/react";
import type { Run, RunEvent } from "../../api/runs";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { useTools } from "../m06/catalogue";
import { useActionSubject, type PendingActionWithTool } from "./approvalSubject";
import { ChildRunRow } from "./ChildRunRow";
import { LlmCallRow } from "./LlmCallRow";
import { ToolCallRow } from "./ToolCallRow";
import { limitOf, missingTrace, traceOf, type Approval } from "./trace";

/** The limits M06 and M09 name (`max_steps`, `max_run_time`, `max_spend`, `parent_limit`). */
const LIMITS = new Set(["max_steps", "max_run_time", "max_spend", "parent_limit"]);
/** `run.input.marked_untrusted`'s sources (M09 section 4). */
const SOURCES = new Set(["tool_result", "knowledge_file", "knowledge_url", "run_input"]);

export function AgentTrace({ run, events, pollMs, optionalEvents = null }: { run: Run; events: readonly RunEvent[]; pollMs: number; optionalEvents?: readonly string[] | null }) {
  const t = useT();
  const id = useId();
  const tools = useTools();
  const steps = traceOf(events);
  const missing = missingTrace(optionalEvents);
  const limit = limitOf(run, events);
  const toolName = (toolId: string) => tools.data?.find((tool) => tool.tool_id === toolId)?.name;

  return (
    <section aria-labelledby={`${id}-steps`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 id={`${id}-steps`} className="text-base font-semibold text-fg">
        {t("runs.trace.title")}
      </h2>
      {limit !== null && (
        <p role="status" className="flex items-center gap-2 text-sm" data-testid="trace-limit">
          <TimerOff aria-hidden className="size-4" />
          {t("runs.trace.limit_ended", { limit: LIMITS.has(limit) ? t(`runs.trace.limit.${limit}`) : limit })}
        </p>
      )}
      {missing && (missing.toolCalls || missing.modelCalls) && (
        <p className="flex items-center gap-2 text-sm text-fg-muted" data-testid="trace-engine-note">
          <Info aria-hidden className="size-4" />
          {missing.toolCalls && missing.modelCalls
            ? t("runs.trace.engine_no_steps")
            : missing.toolCalls
              ? t("runs.trace.engine_no_tool_events")
              : t("runs.trace.engine_no_model_events")}
        </p>
      )}
      {steps.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("runs.trace.no_steps")}</p>
      ) : (
        <ol aria-label={t("runs.trace.title")} className="grid gap-2">
          {steps.map((step) => (
            <li key={step.id} className="rounded-md border border-border p-3">
              {step.kind === "llm" && <LlmCallRow call={step} />}
              {step.kind === "tool" && <ToolCallRow call={step} toolName={toolName(step.toolId)} />}
              {step.kind === "child" && <ChildRunRow child={step} pollMs={pollMs} />}
              {step.kind === "approval" && <ApprovalRow approval={step} />}
              {step.kind === "untrusted" && (
                <p className="flex items-center gap-2 text-sm" data-testid="trace-untrusted">
                  <ShieldAlert aria-hidden className="size-4" />
                  {step.source !== null && SOURCES.has(step.source) ? t(`runs.trace.untrusted_from.${step.source}`) : t("runs.trace.untrusted_read")}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function ApprovalRow({ approval }: { approval: Approval }) {
  const t = useT();
  const client = useApi();
  const subjectOf = useActionSubject();
  const action = useQuery({
    queryKey: ["pending-actions", "one", approval.pendingActionId],
    retry: false,
    queryFn: async (): Promise<PendingActionWithTool> => {
      const { data, error } = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: approval.pendingActionId } } });
      if (!data) throw error;
      return data;
    },
  });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="trace-approval">
      <Hand aria-hidden className="size-4" />
      <span className="font-medium">{approval.status === "open" ? t("runs.trace.approval_waiting") : t(`runs.trace.approval_${approval.status}`)}</span>
      {action.data && <span>{subjectOf(action.data)}</span>}
      <Link href={`/runs/pending/${encodeURIComponent(approval.pendingActionId)}`} className="text-accent underline-offset-4 hover:underline">
        {approval.status === "open" ? t("runs.trace.approval_open") : t("runs.trace.approval_view")}
      </Link>
    </div>
  );
}
