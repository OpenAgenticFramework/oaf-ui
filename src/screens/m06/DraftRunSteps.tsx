// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A run's steps in its Chat turn** (slice C3c; decision 20): a draft run's, or a run of the input
 * form's; what the test-run modal showed, now inline under the run's status, compact. Each step is one
 * line, drawn by the run page's own rows (`LlmCallRow`, `ToolCallRow`, `ChildRunRow`), so a tool call's
 * input and output stay one click away ("Show details"). Only the latest `SHOWN` steps are listed until
 * the person asks for all of them; the whole trace is the run's page ("Open the run").
 */
import { Hand, ShieldAlert } from "lucide-react";
import { useId, useState } from "react";
import type { Run, RunEvent } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { ChildRunRow } from "../m09/ChildRunRow";
import { LlmCallRow } from "../m09/LlmCallRow";
import { ToolCallRow } from "../m09/ToolCallRow";
import { traceOf } from "../m09/trace";
import { useTools } from "./catalogue";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/agentPage.json";

addCatalogue(words);

/** How many of the latest steps a turn lists before "Show all steps". */
export const SHOWN = 5;

export function DraftRunSteps({ run, events, pollMs }: { run: Run; events: readonly RunEvent[]; pollMs: number }) {
  const t = useT();
  const id = useId();
  const tools = useTools();
  const [all, setAll] = useState(false);
  const steps = traceOf(events);
  if (steps.length === 0) return null;
  const hidden = all ? 0 : Math.max(0, steps.length - SHOWN);
  const toolName = (toolId: string) => tools.data?.find((tool) => tool.tool_id === toolId)?.name;
  return (
    <section aria-labelledby={`${id}-steps`} className="grid gap-stack-sm" data-testid="draft-steps" data-run-status={run.status}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={`${id}-steps`} className="text-xs font-medium text-fg-muted">
          {t("agent_page.chat.steps", { count: steps.length })}
        </h3>
        {hidden > 0 && (
          <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setAll(true)}>
            {t("agent_page.chat.steps_all", { count: steps.length })}
          </Button>
        )}
      </div>
      <ol className="grid divide-y divide-border rounded-md border border-border text-sm" aria-labelledby={`${id}-steps`}>
        {steps.slice(hidden).map((step) => (
          <li key={step.id} className="px-inline-md py-stack-sm" data-testid="draft-step" data-kind={step.kind}>
            {step.kind === "llm" && <LlmCallRow call={step} />}
            {step.kind === "tool" && <ToolCallRow call={step} toolName={toolName(step.toolId)} />}
            {step.kind === "child" && <ChildRunRow child={step} pollMs={pollMs} />}
            {step.kind === "approval" && (
              <p className="flex flex-wrap items-center gap-2">
                <Hand aria-hidden className="size-4" />
                <span className="font-medium">{step.status === "open" ? t("runs.trace.approval_waiting") : t(`runs.trace.approval_${step.status}`)}</span>
                <Link href={`/runs/pending/${encodeURIComponent(step.pendingActionId)}`} className="text-accent underline-offset-4 hover:underline">
                  {step.status === "open" ? t("runs.trace.approval_open") : t("runs.trace.approval_view")}
                </Link>
              </p>
            )}
            {step.kind === "untrusted" && (
              <p className="flex items-center gap-2">
                <ShieldAlert aria-hidden className="size-4" />
                {t("runs.trace.untrusted_read")}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
