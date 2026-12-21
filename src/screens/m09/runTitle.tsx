// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A run's title** in a list (oaf-ui#108): what ran, how it started, and when, from what the row
 * already has, so a page of runs costs no extra request. "Triage bot · Chat · 5 min ago".
 *
 * - **What ran.** An agent or a workflow by its name from the lists of what the person may open
 *   (`readable.ts`, oaf-ui#142), else by a name some other read on the page has already cached; nothing
 *   is ever read by id, so a run of something the person may not read costs no refused request. A
 *   name that cannot be known says "Agent run" or "Workflow run": a raw id is never the headline.
 * - **How it started.** `RunSummary` says it: a test of a draft, a step of a workflow run
 *   (`parent_run_id`), a trigger (`trigger_id`), the assistant's Chat; anything else a person started.
 * - **When.** Relative to now ("5 min ago"), in the reader's language.
 */
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { RunSummary } from "../../api/runs";
import { useT } from "../../i18n";
import { isConversationRun } from "./conversationRun";
import { readableName, readablePicture, useReadable } from "./readable";
import { AgentRobotAvatar } from "../../ds/avatar";

export type RunSource = "test" | "workflow" | "trigger" | "chat" | "person";

/** How a run started, from its own fields. */
export function runSourceOf(run: Pick<RunSummary, "test" | "parent_run_id" | "trigger_id" | "definition">): RunSource {
  if (run.test) return "test";
  if (run.parent_run_id) return "workflow";
  if (run.trigger_id) return "trigger";
  if (isConversationRun(run)) return "chat";
  return "person";
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400],
  ["month", 30 * 86_400],
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
];

/** "5 min ago", "yesterday", "now": the largest whole unit since `at`, in `language`. */
export function relativeTime(at: string, language: string, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat(language, { numeric: "auto", style: "short" });
  const seconds = Math.round((Date.parse(at) - now) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.trunc(seconds / size), unit);
  }
  return rtf.format(0, "second");
}

type Named = { id: string; name: string };

/** A workflow's name if a read already on the page has it: a run page's, or a list of workflows. */
export function cachedWorkflowName(client: QueryClient, workflowId: string): string | undefined {
  const own = client.getQueryData<string>(["workflow-name", workflowId]);
  if (typeof own === "string") return own;
  for (const [, data] of client.getQueriesData<unknown>({ queryKey: ["workflows"] })) {
    const value = data as { pages?: { items?: Named[] }[]; items?: Named[] } | undefined;
    const items = value?.pages ? value.pages.flatMap((page) => page.items ?? []) : (value?.items ?? []);
    const found = items.find((item) => item?.id === workflowId);
    if (found && typeof found.name === "string") return found.name;
  }
  return undefined;
}

/** {@link cachedWorkflowName}, again whenever the cache changes, so a list read later names the row. */
function useCachedWorkflowName(workflowId: string | null): string | undefined {
  const client = useQueryClient();
  const read = () => (workflowId === null ? undefined : cachedWorkflowName(client, workflowId));
  return useSyncExternalStore((changed) => client.getQueryCache().subscribe(changed), read, read);
}

/** The name of what a run ran, or the neutral words for its kind; never its id. */
export function RunName({ run }: { run: Pick<RunSummary, "definition"> }) {
  const t = useT();
  const { kind, id } = run.definition;
  const listed = readableName(useReadable(), run.definition);
  const workflow = useCachedWorkflowName(kind === "workflow" ? id : null);
  if (kind === "agent") return <span data-testid="run-agent">{listed ?? t("runs.list.untitled.agent")}</span>;
  if (kind === "workflow") return <span data-testid="run-workflow">{listed ?? workflow ?? t("runs.list.untitled.workflow")}</span>;
  return <span>{t(`runs.details.kind.${kind}`)}</span>;
}

/** "Triage bot · Chat · 5 min ago": the row's headline. */
export function RunTitle({ run }: { run: RunSummary }) {
  const t = useT();
  const { i18n } = useTranslation();
  // The agent's uploaded picture comes from the same readable list that names the row: no read of its own.
  const picture = readablePicture(useReadable(), run.definition.id);
  return (
    <span data-testid="run-title">
      {/* An agent's run starts with the agent's avatar (decorative), so runs of different agents part at a glance. */}
      {run.definition.kind === "agent" && <AgentRobotAvatar agentId={run.definition.id} pictureFileId={picture} size={20} className="me-inline-sm align-bottom" />}
      <RunName run={run} />
      {" · "}
      <span data-testid="run-source">{t(`runs.list.source.${runSourceOf(run)}`)}</span>
      {" · "}
      {run.started_at ? <time dateTime={run.started_at}>{relativeTime(run.started_at, i18n.language)}</time> : t("runs.list.not_started")}
    </span>
  );
}
