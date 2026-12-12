// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A published workflow's triggers, one row per trigger node** (OpenAgenticFramework#656): which
 * node it is, its kind, whether it is running or stopped, and **Start** / **Stop** for a person with
 * `trigger.edit` (M11's `enableTrigger` / `disableTrigger`; the service decides either way).
 *
 * **Stop all** and **Start all** pause the whole workflow and start it again (`stopWorkflowTriggers`
 * / `startWorkflowTriggers`, oaf-ui#59): one call naming the live version, rather than a row at a
 * time, so a workflow with five triggers is paused without leaving some of them running in between.
 * The workflow **stays published** either way — that is what makes this different from Unpublish.
 *
 * Only the live version's rows are listed: publishing re-points a workflow's triggers at the new
 * version, and a row left on an older one would run an old graph. A trigger node with no row yet
 * says so, rather than looking stopped. Stopping a trigger stops its own firings only; **Run now**
 * still runs the published version once.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Square } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowSettings.json";
import { workflowTriggersKey, workflowTriggersQuery } from "./WorkflowWebhook";
import type { Workflow } from "./workflows";

// Start all / Stop all load with the editor, not with the first page.
addCatalogue(words);

/** Trigger nodes a published workflow keeps an M11 trigger for (manual, api and workflow starts have none). */
const ROW_KINDS = new Set(["trigger.webhook", "trigger.schedule", "trigger.watcher", "trigger.email"]);

/** What `busy` holds while every trigger is being switched at once, which no trigger id can be. */
const ALL = "*";

export function WorkflowTriggers({ workflow, graph }: { workflow: Workflow; graph: WorkflowGraph | null }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const live = workflow.state === "published" && workflow.published_version != null;
  const canRead = actions.has("trigger.read");
  const canEdit = actions.has("trigger.edit");
  // The live graph's trigger nodes, when the caller has it (with unpublished changes `graph` is the
  // next version's draft, so it passes none and only the rows are listed).
  const nodes = (graph?.nodes ?? []).filter((n) => ROW_KINDS.has(n.kind.slug)).map((n) => ({ id: n.id, kind: n.kind.slug.replace(/^trigger\./, "") }));
  const triggers = useQuery({ ...workflowTriggersQuery(client, workflow.id), enabled: live && canRead });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const rows = (triggers.data ?? []).filter((tr) => tr.target.version === workflow.published_version);
  const listed = [...nodes];
  for (const tr of rows) {
    const node = typeof tr.spec_view.source_node_id === "string" ? tr.spec_view.source_node_id : tr.id;
    if (!listed.some((n) => n.id === node)) listed.push({ id: node, kind: tr.kind });
  }
  if (!live || !canRead || (listed.length === 0 && !triggers.isError)) return null;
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
  /** Every trigger of the live version at once. The workflow stays published either way. */
  const switchAll = async (on: boolean) => {
    setBusy(ALL);
    setError(null);
    const path = on ? "/v1/workflows/{workflow_id}/triggers/start" : "/v1/workflows/{workflow_id}/triggers/stop";
    try {
      const { data, error: refused } = await client.POST(path, {
        params: { path: { workflow_id: workflow.id } },
        // The contract asks for the live version, so a publish between the read and the click is
        // refused rather than silently switching whatever is live by then.
        body: { version: workflow.published_version! },
      });
      if (!data) throw refused;
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(null);
    }
    await queryClient.invalidateQueries({ queryKey: workflowTriggersKey(workflow.id) });
  };
  const anyRunning = rows.some((tr) => tr.enabled);

  return (
    <section className="grid gap-2" data-testid="workflow-triggers" aria-label={t("workflows.triggers.title")}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-sm font-medium text-fg">{t("workflows.triggers.title")}</h2>
        {canEdit && rows.length > 0 && (
          <>
            <Button size="sm" variant="secondary" disabled={busy !== null || !anyRunning} onClick={() => void switchAll(false)} aria-label={t("workflows.triggers.stop_all_label")}>
              <Square aria-hidden />
              {t("workflows.triggers.stop_all")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy !== null || rows.every((tr) => tr.enabled)}
              onClick={() => void switchAll(true)}
              aria-label={t("workflows.triggers.start_all_label")}
            >
              <Play aria-hidden />
              {t("workflows.triggers.start_all")}
            </Button>
          </>
        )}
      </div>
      {triggers.isError && <ApiErrorMessage error={asErrorBody(triggers.error)} />}
      {error && <ApiErrorMessage error={error} />}
      <ul className="grid gap-1">
        {listed.map((node) => {
          const row = rows.find((tr) => (tr.spec_view.source_node_id ?? tr.id) === node.id);
          const label = t("workflows.triggers.row", { node: node.id, kind: node.kind });
          return (
            <li key={node.id} className="flex flex-wrap items-center gap-2 text-sm" data-testid={`workflow-trigger-${node.id}`}>
              <span className="font-mono text-fg">{label}</span>
              {!triggers.isSuccess ? null : row === undefined ? (
                <Badge>{t("workflows.triggers.missing")}</Badge>
              ) : (
                <>
                  <Badge tone={row.enabled ? "ok" : "neutral"}>{t(row.enabled ? "workflows.triggers.running" : "workflows.triggers.stopped")}</Badge>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy !== null}
                      onClick={() => void switchTo(row.id, !row.enabled)}
                      aria-label={t(row.enabled ? "workflows.triggers.stop" : "workflows.triggers.start", { node: node.id })}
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
    </section>
  );
}
