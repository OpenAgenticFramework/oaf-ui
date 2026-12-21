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
import { useEffect, useId, useRef, useState } from "react";
import type { Run, RunEvent } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { cn } from "../../ds/cn";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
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

/**
 * The steps listed when the list was first drawn, kept for its life: a step not among them arrived while
 * the person watched, so it enters (`fb-enter`) and is announced; the first ones are simply there.
 */
function useFirstSteps(ids: readonly string[]): ReadonlySet<string> {
  const [first] = useState<ReadonlySet<string>>(() => new Set(ids));
  return first;
}

/**
 * One polite line, mounted empty, filled when steps arrive after the first draw: "3 steps". A count, not
 * each step's words, so a fast run does not talk over itself.
 */
function useStepsSaid(count: number): string {
  const t = useT();
  const [said, setSaid] = useState("");
  const firstCount = useRef(count);
  useEffect(() => {
    if (count <= firstCount.current) return;
    const timer = setTimeout(() => setSaid(t("agent_page.chat.steps", { count })), 0);
    return () => clearTimeout(timer);
  }, [count, t]);
  return said;
}

export function DraftRunSteps({ run, events, pollMs }: { run: Run; events: readonly RunEvent[]; pollMs: number }) {
  const t = useT();
  const id = useId();
  const tools = useTools();
  const [all, setAll] = useState(false);
  const steps = traceOf(events);
  const first = useFirstSteps(steps.map((step) => step.id));
  const said = useStepsSaid(steps.length);
  if (steps.length === 0)
    return (
      <p role="status" className="sr-only">
        {said}
      </p>
    );
  const hidden = all ? 0 : Math.max(0, steps.length - SHOWN);
  const toolName = (toolId: string) => tools.data?.find((tool) => tool.tool_id === toolId)?.name;
  return (
    <section aria-labelledby={`${id}-steps`} className="grid gap-stack-sm" data-testid="draft-steps" data-run-status={run.status}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={`${id}-steps`} className="text-xs font-medium text-fg-muted">
          {t("agent_page.chat.steps", { count: steps.length })}
        </h3>
        {/* New steps are said politely (feedback states: a step that arrives is announced). */}
        <p role="status" className="sr-only" data-testid="draft-steps-said">
          {said}
        </p>
        {hidden > 0 && (
          <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setAll(true)}>
            {t("agent_page.chat.steps_all", { count: steps.length })}
          </Button>
        )}
      </div>
      <ol className="grid divide-y divide-border rounded-md border border-border text-sm" aria-labelledby={`${id}-steps`}>
        {steps.slice(hidden).map((step) => (
          <li
            key={step.id}
            data-testid="draft-step"
            data-kind={step.kind}
            data-new={first.has(step.id) ? undefined : ""}
            className={cn(
              "px-inline-md py-stack-sm",
              // A step that arrived while the person watched enters (fade, 4 px rise; nothing under reduced motion).
              !first.has(step.id) && "fb-enter",
              // A tool still running is marked in the activity tone at its start edge, beside its turning badge.
              step.kind === "tool" && step.state === "running" && "border-s-2 border-s-activity",
            )}
          >
            {step.kind === "llm" && <LlmCallRow call={step} />}
            {step.kind === "tool" && <ToolCallRow call={step} toolName={toolName(step.toolId)} />}
            {step.kind === "child" && <ChildRunRow child={step} pollMs={pollMs} />}
            {step.kind === "approval" && (
              <p className="flex flex-wrap items-center gap-2">
                {/* Waiting for an answer: the solid Needs you badge, its ring stopped once seen. Answered: the hand and the words. */}
                {step.status === "open" ? (
                  <StatusBadge state="waiting_for_person" label={t("runs.trace.approval_waiting")} />
                ) : (
                  <>
                    <Hand aria-hidden className="size-4 text-fg-muted" />
                    <span className="font-medium">{t(`runs.trace.approval_${step.status}`)}</span>
                  </>
                )}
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
