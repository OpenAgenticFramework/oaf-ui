// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What the run is** (oaf-ui#9, oaf-ui#116): what it ran, what started it, which attempt this is (from
 * the second on), and when it started and ended — plus, for a summary-only run, the note that its data
 * was not kept. It sits in the run page's folded Details.
 *
 * Every value is the service's: the definition and trigger references, the starting actor, and the
 * two timestamps come from `getRun`, and the attempt from the latest `run.run.starting` event
 * (M09 section 4: `{run_id, attempt, fencing}`), because `Run` does not carry it. An attempt this
 * screen has not seen yet is not shown rather than guessed as 1.
 *
 * A trigger's reference and a definition's id are rendered as text, never as markup.
 */
import { EyeOff } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Run, RunEvent } from "../../api/runs";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { readableName, useReadable } from "./readable";
import { useMemberNames } from "../m06/catalogue";

/** The attempt the latest `run.run.starting` names, or `null` before one has been seen. */
export function attemptOf(events: readonly RunEvent[]): number | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (event.type !== "run.run.starting") continue;
    const attempt = (event.payload as { attempt?: unknown }).attempt;
    if (typeof attempt === "number" && Number.isSafeInteger(attempt) && attempt > 0) return attempt;
  }
  return null;
}

/**
 * A duration in the unit a person would say it in, through `Intl` so the words are the locale's:
 * seconds under a minute, minutes under an hour, hours after that.
 */
export function formatDuration(ms: number, language: string): string {
  const seconds = Math.max(0, ms) / 1000;
  const unit = (value: number, name: "second" | "minute" | "hour") =>
    new Intl.NumberFormat(language, { style: "unit", unit: name, unitDisplay: "long", maximumFractionDigits: name === "second" ? 0 : 1 }).format(value);
  if (seconds < 60) return unit(Math.round(seconds), "second");
  if (seconds < 3600) return unit(seconds / 60, "minute");
  return unit(seconds / 3600, "hour");
}

/** How a run names its trigger by reference rather than by the trigger's own kind. */
const TRIGGER_REF = "trigger";

/** A trigger reference's kind and id, when it names both as strings. */
function triggerOf(run: Run): { kind: string; id: string } | null {
  const ref = run.trigger;
  if (!ref) return null;
  return typeof ref.kind === "string" && typeof ref.id === "string" ? { kind: ref.kind, id: ref.id } : null;
}

function Row({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className={DETAILS_ROW_CLASS}>
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd data-testid={testId} className="text-sm break-all text-fg">
        {children}
      </dd>
    </div>
  );
}

/** Definitions the platform ships rather than a person builds: their ids name nothing a reader needs. */
const BUILT_IN_KINDS: ReadonlySet<string> = new Set(["diagnostic"]);

/** A workflow's name, read once and cached (#646); `undefined` until read, or for no id. */
export function useWorkflowName(workflowId: string | null): string | undefined {
  const client = useApi();
  return useQuery({
    queryKey: ["workflow-name", workflowId ?? ""],
    enabled: workflowId !== null,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}", { params: { path: { workflow_id: workflowId! } } });
      if (!data) throw error;
      return data.name;
    },
  }).data;
}

/**
 * Who or what started the run, in words: its trigger ("Webhook trigger hook_1"), the person by name once
 * read, else the kind of actor ("An API key"); a kind this build does not know, as the service sent it.
 */
export function useStarterLabel(run: Run): string {
  const t = useT();
  const { i18n } = useTranslation();
  const ref = triggerOf(run);
  // A run can name its trigger by reference (`kind: "trigger"`, oaf-ui#225); the kind a person knows it by
  // (a schedule, a webhook) is the trigger's own, read once and cached. Its id names nothing to a reader.
  const byRef = ref?.kind === TRIGGER_REF ? ref.id : null;
  const client = useApi();
  const read = useQuery({
    queryKey: ["trigger-kind", byRef ?? ""],
    enabled: byRef !== null,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/triggers/{trigger_id}", { params: { path: { trigger_id: byRef! } } });
      if (!data) throw error;
      return data.kind;
    },
  });
  const starter = useMemberNames(run.started_by.kind === "user").data?.get(run.started_by.id);
  if (byRef !== null) {
    const kind = read.data;
    const kindKey = `runs.details.trigger_kind.${kind ?? ""}`;
    if (kind) return t("runs.details.trigger_named", { kind: i18n.exists(kindKey) ? t(kindKey) : kind });
    return t("runs.details.trigger_unknown");
  }
  const trigger = ref;
  // M11's trigger kinds (`webhook`, `schedule`, `watcher`, `email`) have a label each; a kind this
  // build does not know yet is shown as the service sent it, as text.
  const triggerKindKey = `runs.details.trigger_kind.${trigger?.kind ?? ""}`;
  const actorKey = `runs.details.started_by.${run.started_by.kind}`;
  if (trigger) return t("runs.details.trigger_value", { kind: i18n.exists(triggerKindKey) ? t(triggerKindKey) : trigger.kind, id: trigger.id });
  if (starter) return starter;
  return i18n.exists(actorKey) ? t(actorKey) : run.started_by.kind;
}

/**
 * M09: a summary-only run stores no input, output, item data or error data, and the page says so where
 * the answer would be (oaf-ui#116): an empty answer would otherwise read as a run that produced nothing.
 */
export function DataNotKept({ run }: { run: Run }) {
  const t = useT();
  if (!run.summary_only) return null;
  return (
    <p role="note" data-testid="run-data-not-kept" className="flex items-start gap-2 rounded-md border border-border bg-surface-muted p-3 text-sm text-fg">
      <EyeOff aria-hidden className="mt-0.5 size-4 shrink-0" />
      {t("runs.details.data_not_kept")}
    </p>
  );
}

/**
 * The run's own facts, in the run page's Details (oaf-ui#116): what it ran, who started it, the attempt
 * only when it is a second one or later (a first attempt is every run's), when it started and ended, how
 * long it took, whether it was a test, and its id, the reference to quote.
 */
export function RunDetails({ run, events }: { run: Run; events: readonly RunEvent[] }) {
  const t = useT();
  const { i18n } = useTranslation();
  const time = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "medium" });
  const attempt = attemptOf(events);
  const { definition } = run;
  const kindKey = `runs.details.kind.${definition.kind}`;
  // Names, not ids (#643): the agent it ran (linked) and the person who started it, when readable.
  // A workflow run names its workflow the same way (#646). Both from the lists of what the person may
  // read (`readable.ts`, oaf-ui#142), so nothing is read by id and refused.
  const named = readableName(useReadable(), definition);
  const agentName = definition.kind === "agent" ? named : undefined;
  const page = agentName ? "agents" : "workflows";
  const starter = useStarterLabel(run);
  const kindWord = i18n.exists(kindKey) ? t(kindKey) : definition.kind;
  const ran = { kind: kindWord, id: named ?? definition.id, version: definition.version };
  const ranText = definition.version !== null && definition.version !== undefined ? t("runs.details.definition_value", ran) : t("runs.details.definition_draft", ran);

  return (
    <section aria-label={t("runs.details.title")} className="grid gap-3">
      <h3 className="text-sm font-semibold text-fg">{t("runs.details.title")}</h3>

      <dl className={DETAILS_CLASS}>
        <Row label={t("runs.details.definition")} testId="run-definition">
          {/* `definition.version` is null for a test run of a draft (it names a snapshot instead). */}
          {/* A built-in definition is named by its kind alone: its id is the platform's own (the
              diagnostic's is `diagnostic`), so "Diagnóstico diagnostic, versión 1" repeated the
              kind in English (D3). */}
          {BUILT_IN_KINDS.has(definition.kind) && i18n.exists(kindKey)
            ? t(kindKey)
            : named
              ? <Link href={`/${page}/${encodeURIComponent(definition.id)}`} className="text-accent underline underline-offset-4">{ranText}</Link>
              : ranText}
        </Row>
        <Row label={t("runs.details.trigger")} testId="run-trigger">
          {starter}
        </Row>
        {attempt !== null && attempt > 1 && (
          <Row label={t("runs.details.attempt")} testId="run-attempt">
            {attempt}
          </Row>
        )}
        <Row label={t("runs.details.started")} testId="run-started">
          {run.started_at ? <time dateTime={run.started_at}>{time.format(new Date(run.started_at))}</time> : t("runs.list.not_started")}
        </Row>
        <Row label={t("runs.details.ended")} testId="run-ended">
          {run.ended_at ? <time dateTime={run.ended_at}>{time.format(new Date(run.ended_at))}</time> : t("runs.details.not_ended")}
        </Row>
        {run.started_at && run.ended_at && (
          <Row label={t("runs.details.duration")} testId="run-duration">
            {formatDuration(Date.parse(run.ended_at) - Date.parse(run.started_at), i18n.language)}
          </Row>
        )}
        {run.test && (
          <Row label={t("runs.details.test")} testId="run-test">
            {t("runs.details.test_value")}
          </Row>
        )}
        <Row label={t("run_page.details.id")} testId="run-id">
          <code className="font-mono text-xs">{run.id}</code>
        </Row>
      </dl>
    </section>
  );
}
