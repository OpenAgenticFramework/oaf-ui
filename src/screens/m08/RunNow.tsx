// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Run now** on a published workflow's page (OpenAgenticFramework#614): a normal (not test) run of
 * the live version, chosen by the entry node (`startMode`):
 *
 * - **form** (manual, api): a form from the node's `input_schema` (none asked: one click), then
 *   `startRun` of `{kind: "workflow", id, version: published_version}` with `test: false`. Offered
 *   with `workflow.edit`, the action M9 checks for a person's start of a workflow.
 * - **fire** (schedule, RSS or HTTP-polling watcher): `testTrigger` on the node's trigger with no
 *   body, so the trigger fires once with its own sample (a feed's newest item, the current slot).
 * - **payload** (webhook): a JSON payload the person writes, sent as `testTrigger`'s `{input}`.
 *   Both offered with `trigger.test`, on the trigger whose `spec_view.source_node_id` is the node.
 * - **unavailable** (email, connector watcher): the button is off, with the reason beside it.
 *
 * The entry node is read from the live version (`getWorkflowVersion`) while the workflow has
 * unpublished changes, since its `graph` is then the next version's draft. Never on a draft. A trigger a person stopped
 * still runs once by hand (OpenAgenticFramework#656); only a live version with no trigger row turns the button off. Each attempt carries one `Idempotency-Key` per distinct input, so a
 * double click starts one run. The run it started opens at once.
 */
import { useQuery } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { newId } from "../../api/ids";
import { useApi, useMyActions } from "../../api/react";
import { topLevelRun } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { SchemaForm } from "../../ds/patterns/SchemaForm";
import { fieldsOf, initialValues, readValues, type FieldProblem, type FieldValues, type JsonSchema } from "../../ds/patterns/schemaFormModel";
import { useT } from "../../i18n";
import { navigate } from "../../shell/router";
import { entryTrigger, parseObject, startMode } from "./runNowModel";
import { workflowTriggersQuery } from "./WorkflowWebhook";
import { WORKFLOW_EDIT, type Workflow } from "./workflows";

export function RunNow({ workflow }: { workflow: Workflow }) {
  const t = useT();
  const client = useApi();
  const actions = useMyActions();
  // The live version's graph decides: with unpublished changes, `graph` is the next version's draft.
  const pending = workflow.state === "published" && workflow.unpublished_changes === true && workflow.published_version != null;
  const liveVersion = useQuery({
    queryKey: ["workflow-version", workflow.id, workflow.published_version ?? null],
    enabled: pending,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const { data, error: refused } = await client.GET("/v1/workflows/{workflow_id}/versions/{version}", { params: { path: { workflow_id: workflow.id, version: workflow.published_version! } } });
      if (!data) throw refused;
      return data;
    },
  });
  const graph = pending ? (liveVersion.data ? ({ nodes: liveVersion.data.frozen.nodes, edges: [] } as unknown as WorkflowGraph) : null) : (workflow.graph as unknown as WorkflowGraph);
  const node = graph ? entryTrigger(graph) : undefined;
  const mode = node ? startMode(node) : null;
  const viaTrigger = mode === "fire" || mode === "payload";
  const allowed = mode === "form" ? actions.has(WORKFLOW_EDIT) : viaTrigger ? actions.has("trigger.test") && actions.has("trigger.read") : mode === "unavailable";
  const live = workflow.state === "published" && workflow.published_version != null;
  const triggers = useQuery({ ...workflowTriggersQuery(client, workflow.id), enabled: live && allowed && viaTrigger });
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<FieldValues>({});
  const [problems, setProblems] = useState<Record<string, FieldProblem>>({});
  const [payload, setPayload] = useState("{\n  \n}");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const attempt = useRef<{ body: string; key: string } | null>(null);

  if (!live || !node || !mode || !allowed) return null;

  if (mode === "unavailable")
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Button disabled aria-describedby="run-now-reason">
          <Play aria-hidden />
          {t("workflows.run_now.button")}
        </Button>
        <span id="run-now-reason" className="text-sm text-fg-muted">
          {t("workflows.run_now.unavailable")}
        </span>
      </span>
    );

  const settings = (node.settings ?? {}) as Record<string, unknown>;
  const schema = (settings.input_schema ?? null) as JsonSchema | null;
  const fields = mode === "form" ? fieldsOf(schema) : [];
  const rows = triggers.data ?? [];
  // Only the live version's trigger: an older version's row left behind would run an old graph.
  const trigger = rows.find((tr) => tr.spec_view.source_node_id === node.id && tr.target.version === workflow.published_version);
  // No row for the live version: Run now has nothing to fire. A row a person stopped still runs
  // once by hand (OpenAgenticFramework#656): stopping a trigger stops its own firings only.
  const missing = viaTrigger && triggers.isSuccess && !trigger;
  const stopped = viaTrigger && triggers.isSuccess && trigger !== undefined && !trigger.enabled;

  const keyFor = (body: unknown) => {
    const text = JSON.stringify(body ?? null);
    if (attempt.current?.body !== text) attempt.current = { body: text, key: newId() };
    return attempt.current.key;
  };

  const start = async (input: Record<string, unknown> | undefined): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      let runId: string;
      if (mode === "form") {
        const { data, error: refused } = await client.POST("/v1/runs", {
          headers: { "Idempotency-Key": keyFor(input) },
          body: topLevelRun({ definition: { kind: "workflow", id: workflow.id, version: workflow.published_version! }, ...(input === undefined ? {} : { input }), test: false }),
        });
        if (!data) throw refused;
        runId = data.id;
      } else {
        const { data, error: refused } = await client.POST("/v1/triggers/{trigger_id}/test", {
          params: { path: { trigger_id: trigger!.id } },
          headers: { "Idempotency-Key": keyFor(input) },
          body: input === undefined ? {} : { input },
        });
        if (!data) throw refused;
        runId = data.run_id;
      }
      attempt.current = null;
      navigate(`/runs/${encodeURIComponent(runId)}`);
      return true;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const onClick = () => {
    setError(null);
    if (mode === "fire" || (mode === "form" && fields.length === 0)) {
      void start(undefined);
      return;
    }
    setValues(initialValues(fields, schema));
    setProblems({});
    setTried(false);
    setOpen(true);
  };

  const parsed = parseObject(payload);
  const submit = async () => {
    if (mode === "payload") {
      setTried(true);
      if (parsed === null) return;
      if (await start(parsed)) setOpen(false);
      return;
    }
    const read = readValues(fields, values);
    setProblems(read.problems);
    if (Object.keys(read.problems).length > 0) return;
    if (await start(read.value)) setOpen(false);
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button onClick={onClick} disabled={busy || (viaTrigger && (!triggers.isSuccess || missing))} aria-describedby={missing || stopped ? "run-now-reason" : undefined}>
        <Play aria-hidden />
        {t("workflows.run_now.button")}
      </Button>
      {(missing || stopped) && (
        <span id="run-now-reason" className="text-sm text-fg-muted">
          {t(missing ? "workflows.run_now.missing" : "workflows.run_now.stopped")}
        </span>
      )}
      {triggers.isError && <ApiErrorMessage error={asErrorBody(triggers.error)} />}
      {!open && error && <ApiErrorMessage error={error} />}
      {open && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && setOpen(false)}>
          <DialogContent>
            <DialogTitle>{t("workflows.run_now.title", { name: workflow.name })}</DialogTitle>
            <DialogDescription>{mode === "payload" ? t("workflows.run_now.payload_body") : t("workflows.run_now.form_body")}</DialogDescription>
            <Form
              id="run-now-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {mode === "payload" ? (
                <Field label={t("workflows.run_now.payload")} error={tried && parsed === null ? t("workflows.run_now.payload_invalid") : undefined}>
                  {(p) => <Textarea {...p} rows={6} className="font-mono" value={payload} onChange={(e) => setPayload(e.target.value)} />}
                </Field>
              ) : (
                <SchemaForm fields={fields} values={values} problems={problems} onChange={setValues} disabled={busy} />
              )}
            </Form>
            {error && <ApiErrorMessage error={error} />}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                {t("ds.cancel")}
              </Button>
              <Button type="submit" form="run-now-form" disabled={busy}>
                <Play aria-hidden />
                {t("workflows.run_now.start")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </span>
  );
}
