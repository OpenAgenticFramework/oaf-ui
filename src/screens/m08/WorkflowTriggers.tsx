// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow's triggers, in one place: Edit › Triggers** (oaf-ui#125; proposal v1 section 4.8 "Edit",
 * audit W7). One row per trigger node: its name (which opens the step), its kind, and on a published workflow
 * whether it is running or stopped, with **Start** / **Stop** for a person with `trigger.edit` (M11's
 * `enableTrigger` / `disableTrigger`; the service decides either way). Switching applies at once to the live
 * version; a new or changed trigger turns on when the workflow is published, which a draft's rows say.
 *
 * **Every trigger at once is not here**: it is **Pause triggers** in the ⋯ menu (`WorkflowMenu`), said once
 * with how it differs from Unpublish, and this view points to it in one line. A webhook row links to the
 * webhook step's "how to call it" (address, secret, `curl`, `WorkflowWebhook`) instead of repeating it.
 *
 * Only the live version's rows are listed: publishing re-points a workflow's triggers at the new version, and
 * a row left on an older one would run an old graph. A trigger node with no row yet says so, rather than
 * looking stopped. Stopping a trigger stops its own firings only; Run still runs the published version once.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Square, Webhook } from "lucide-react";
import { useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";
import { kindOf, type NodeKindIndex } from "../../ds/canvas";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { LoadingLabel, Skeleton } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowSettings.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { workflowTriggersKey, workflowTriggersQuery } from "./WorkflowWebhook";
import type { Workflow } from "./workflows";

// The view's words load with the editor, not with the first page.
addCatalogue(words);
addCatalogue(workflowsScreenWords);

type Trigger = components["schemas"]["Trigger"];

/** Trigger nodes a published workflow keeps an M11 trigger for (manual, api and workflow starts have none). */
export const ROW_KINDS: ReadonlySet<string> = new Set(["trigger.webhook", "trigger.schedule", "trigger.watcher", "trigger.email"]);

/** The step a trigger row belongs to (`spec_view.source_node_id`, else the row's own id). */
export function triggerNodeId(tr: Trigger): string {
  return typeof tr.spec_view.source_node_id === "string" ? tr.spec_view.source_node_id : tr.id;
}

/** The live version's trigger rows of a workflow, or none while it is not published. */
export function liveTriggerRows(triggers: readonly Trigger[] | undefined, workflow: Pick<Workflow, "state" | "published_version"> | undefined): Trigger[] {
  if (!workflow || workflow.state !== "published" || workflow.published_version == null) return [];
  return (triggers ?? []).filter((tr) => tr.target.version === workflow.published_version);
}

/** Whether each trigger step of the live version is running, by step (what the node's flag reads). */
export function triggerStatesByNode(rows: readonly Trigger[]): ReadonlyMap<string, boolean> {
  return new Map(rows.map((tr) => [triggerNodeId(tr), tr.enabled]));
}

export function WorkflowTriggers({
  workflow,
  graph,
  kinds,
  onOpenStep,
}: {
  workflow: Workflow;
  /** The trigger steps to list: the live graph, or a draft's (with unpublished changes, none: only the rows). */
  graph: WorkflowGraph | null;
  /** The installed kinds, for each row's kind name. */
  kinds?: NodeKindIndex;
  /** Opens a step in Edit; `webhook` asks for its "how to call it" part. */
  onOpenStep?(nodeId: string, part?: "webhook"): void;
}) {
  const t = useT();
  const titleId = useId();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const live = workflow.state === "published" && workflow.published_version != null;
  const canRead = actions.has("trigger.read");
  const canEdit = actions.has("trigger.edit");
  const nodes = (graph?.nodes ?? []).filter((n) => ROW_KINDS.has(n.kind.slug)).map((n) => ({ id: n.id, slug: n.kind.slug, node: n }));
  const triggers = useQuery({ ...workflowTriggersQuery(client, workflow.id), enabled: live && canRead });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const rows = liveTriggerRows(triggers.data, workflow);
  const listed: { id: string; slug: string; node?: (typeof nodes)[number]["node"] }[] = [...nodes];
  for (const tr of rows) {
    const node = triggerNodeId(tr);
    if (!listed.some((n) => n.id === node)) listed.push({ id: node, slug: `trigger.${tr.kind}` });
  }
  if (live && !canRead) return null;
  const switchTo = async (triggerId: string, on: boolean) => {
    setBusy(triggerId);
    setError(null);
    const path = on ? "/v1/triggers/{trigger_id}/enable" : "/v1/triggers/{trigger_id}/disable";
    try {
      const { data, error: refused } = await client.POST(path, { params: { path: { trigger_id: triggerId } } });
      if (!data) throw refused;
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(null);
    }
    await queryClient.invalidateQueries({ queryKey: workflowTriggersKey(workflow.id) });
  };
  const kindName = (row: (typeof listed)[number]) => {
    const kind = row.node && kinds ? kindOf(kinds, row.node) : undefined;
    return kind ? t(kind.label_key) : row.slug.replace(/^trigger\./, "");
  };

  return (
    <section className="grid gap-3" data-testid="workflow-triggers" aria-labelledby={titleId}>
      <h2 id={titleId} className="text-sm font-medium text-fg">
        {t("workflows.triggers.title")}
      </h2>
      <p className="text-sm text-fg-muted" data-testid="triggers-intro">
        {live ? t("workflows.triggers.intro", { version: workflow.published_version ?? "" }) : t("workflows.triggers.intro_draft")}
      </p>
      {triggers.isError && <ApiErrorMessage error={asErrorBody(triggers.error)} />}
      {error && <ApiErrorMessage error={error} />}
      {live && triggers.isPending && <LoadingLabel thing={t("workflows.triggers.loading_thing")} />}
      {listed.length === 0 && !triggers.isPending && <p className="text-sm text-fg-muted">{t("workflows.triggers.none")}</p>}
      {listed.length > 0 && (
        <ul className="grid divide-y divide-border border-y border-border" aria-label={t("workflows.triggers.title")}>
          {listed.map((item) => {
            const row = rows.find((tr) => triggerNodeId(tr) === item.id);
            const inGraph = graph?.nodes.some((n) => n.id === item.id) ?? false;
            const webhook = live && item.slug === "trigger.webhook" && inGraph;
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm" data-testid={`workflow-trigger-${item.id}`}>
                <span className="grid min-w-0 flex-1 gap-stack-xs">
                  {onOpenStep && inGraph ? (
                    <button
                      type="button"
                      className="w-fit truncate text-start font-mono font-medium text-fg underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      onClick={() => onOpenStep(item.id)}
                      aria-label={t("workflows.triggers.open_step", { node: item.id })}
                    >
                      {item.id}
                    </button>
                  ) : (
                    <span className="truncate font-mono font-medium text-fg">{item.id}</span>
                  )}
                  <span className="text-fg-muted">{kindName(item)}</span>
                  {webhook && onOpenStep && (
                    <button
                      type="button"
                      className="inline-flex w-fit items-center gap-1 text-accent underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      onClick={() => onOpenStep(item.id, "webhook")}
                      data-testid="trigger-how-to-call"
                    >
                      <Webhook aria-hidden className="size-3.5" />
                      {/* The visible words start the name (axe label-content-name-mismatch); the step ends it. */}
                      {t("workflows.triggers.how_to_call")}
                      <span className="sr-only">{t("workflows.triggers.how_to_call_step", { node: item.id })}</span>
                    </button>
                  )}
                </span>
                {!live ? (
                  <Badge>{t("workflows.triggers.turns_on")}</Badge>
                ) : triggers.isPending ? (
                  <Skeleton className="h-5 w-20" />
                ) : !triggers.isSuccess ? null : row === undefined ? (
                  <Badge>{t("workflows.triggers.missing")}</Badge>
                ) : (
                  <>
                    <Badge tone={row.enabled ? "ok" : "neutral"}>{t(row.enabled ? "workflows.triggers.running" : "workflows.triggers.stopped")}</Badge>
                    {canEdit && (
                      <Button
                        size="sm"
                        variant="secondary"
                        busy={busy === row.id}
                        busyLabel={t(row.enabled ? "workflows.triggers.stopping" : "workflows.triggers.starting")}
                        disabledReason={busy !== null && busy !== row.id ? t("ds.disabled.busy") : undefined}
                        onClick={() => void switchTo(row.id, !row.enabled)}
                        // While busy its gerund is its name; otherwise the step it starts or stops.
                        aria-label={busy === row.id ? undefined : t(row.enabled ? "workflows.triggers.stop" : "workflows.triggers.start", { node: item.id })}
                      >
                        {row.enabled ? <Square aria-hidden /> : <Play aria-hidden />}
                        {t(row.enabled ? "workflows.triggers.stop_short" : "workflows.triggers.start_short")}
                      </Button>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {live && rows.length > 0 && (
        <p className="text-sm text-fg-muted" data-testid="triggers-pause-hint">
          {t("workflows.triggers.all_at_once")}
        </p>
      )}
    </section>
  );
}
