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
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { isConversationRun } from "./conversationRun";
import { readableName, readablePicture, readableSeed, useReadable } from "./readable";
import { AgentRobotAvatar } from "../../ds/avatar";

addCatalogue(runsScreenWords);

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

/**
 * The name of what a run ran, or the neutral words for its kind; never its id. The words of the runs list's row, so
 * the run page's heading says the same (`RunName`, and the run page's h1).
 */
export function useRunName(definition: RunSummary["definition"] | undefined): string | undefined {
  const t = useT();
  const kind = definition?.kind;
  const listed = readableName(useReadable(), definition ?? { kind: "", id: "" });
  const workflow = useCachedWorkflowName(kind === "workflow" ? definition!.id : null);
  if (!kind) return undefined;
  if (kind === "agent") return listed ?? t("runs.list.untitled.agent");
  if (kind === "workflow") return listed ?? workflow ?? t("runs.list.untitled.workflow");
  return t(`runs.details.kind.${kind}`);
}

/**
 * The run page's heading (review of #264): `useRunName`, but undefined while the lists that name an agent or a
 * workflow are still being read, so the page keeps its heading placeholder instead of saying "Agent run" for a
 * moment and then the name. Once the lists are in (or refused), it is `useRunName`'s word.
 */
export function useRunHeading(definition: RunSummary["definition"] | undefined): string | undefined {
  const readable = useReadable();
  const kind = definition?.kind;
  const workflow = useCachedWorkflowName(kind === "workflow" ? definition!.id : null);
  const name = useRunName(definition);
  if (readable === undefined && (kind === "agent" || (kind === "workflow" && workflow === undefined))) return undefined;
  return name;
}

/** The name of what a run ran (`useRunName`), as a row shows it. */
export function RunName({ run }: { run: Pick<RunSummary, "definition"> }) {
  const name = useRunName(run.definition);
  const { kind } = run.definition;
  return <span data-testid={kind === "agent" ? "run-agent" : kind === "workflow" ? "run-workflow" : undefined}>{name}</span>;
}

/** "Triage bot · Chat · 5 min ago": the row's headline. */
export function RunTitle({ run }: { run: RunSummary }) {
  const t = useT();
  const { i18n } = useTranslation();
  // The agent's robot seed and uploaded picture come from the same readable list that names the row: no read of its own.
  const readable = useReadable();
  const seed = readableSeed(readable, run.definition.id);
  const picture = readablePicture(readable, run.definition.id);
  return (
    <span data-testid="run-title">
      {/* An agent's run starts with the agent's avatar (decorative), so runs of different agents part at a glance. */}
      {run.definition.kind === "agent" && <AgentRobotAvatar agentId={run.definition.id} robotSeed={seed} pictureFileId={picture} pending={readable === undefined} size={20} className="me-inline-sm align-bottom" />}
      <RunName run={run} />
      {" · "}
      <span data-testid="run-source">{t(`runs.list.source.${runSourceOf(run)}`)}</span>
      {" · "}
      {run.started_at ? <time dateTime={run.started_at}>{relativeTime(run.started_at, i18n.language)}</time> : t("runs.list.not_started")}
    </span>
  );
}
