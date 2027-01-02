// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A test run of the draft** (M08 `startWorkflowTestRun`, OpenAgenticFramework#612): one run of the
 * draft as it is saved now, outside the saved tests.
 *
 * - **Test run** first saves any pending change (`sync.flush`), then asks with **no input**: the
 *   service takes a real sample from the entry trigger (a feed's newest item, the schedule's current
 *   slot, `{}` for a start that asks for no field). The answer's `sample` is shown as the line "Tested
 *   with …", so the person sees what the run was given.
 * - Refused with `workflow.test_input_required` (a webhook, an email, a connector watcher, or a start
 *   with required fields), it asks for an input (JSON) and sends it as `{input, input_source: "given"}`.
 * - Refused with `workflow.trigger_sample_failed`, it says the sample could not be fetched and why
 *   (`details.reason`): the run never starts on an empty item.
 * - Once started, it opens the run page, where the run's diagram is live (OpenAgenticFramework#652).
 *   The run page is not embedded here: the builder's chunk is shared with the first load, and a lazy
 *   canvas inside it costs the first load more than its budget allows.
 */
import { CircleAlert, FlaskConical, Play } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { components } from "../../api/schema";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { Link, navigate } from "../../shell/router";
import { parseObject } from "./runNowModel";
import type { DraftSync } from "./samples";
import type { Workflow } from "./workflows";
import { WorkflowRefusal } from "./WorkflowRefusal";

addCatalogue(workflowsScreenWords);

type Sample = components["schemas"]["WorkflowTestRunSample"];

export function WorkflowTestRun({ workflow, sync }: { workflow: Workflow; sync: DraftSync }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [input, setInput] = useState("{\n  \n}");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [started, setStarted] = useState<{ runId: string; sample: Sample | null } | null>(null);
  const parsed = parseObject(input);

  const run = async (given: Record<string, unknown> | null) => {
    setBusy(true);
    setError(null);
    setStarted(null);
    try {
      if ((await sync.flush()) === null) return;
      const { data, error: refused } = await client.POST("/v1/workflows/{workflow_id}/test-runs", {
        params: { path: { workflow_id: workflow.id } },
        body: given === null ? {} : { input: given, input_source: "given" },
      });
      if (!data) throw refused;
      setStarted({ runId: data.run_id, sample: data.sample ?? null });
      setAsking(false);
      // Straight to the run, as Run now does: its diagram lights up step by step as the run moves,
      // drawn from the snapshot this test froze (OpenAgenticFramework#652).
      navigate(`/runs/${encodeURIComponent(data.run_id)}`);
    } catch (thrown) {
      const body = asErrorBody(thrown);
      if (body.error.code === "workflow.test_input_required") setAsking(true);
      else setError(body);
    } finally {
      setBusy(false);
    }
  };

  const failedReason = error?.error.code === "workflow.trigger_sample_failed" ? error.error.details?.reason : undefined;

  return (
    <div className="grid gap-3" data-testid="workflow-test-run">
      <Button variant="secondary" className="w-fit" onClick={() => void run(null)} busy={busy && !asking} busyLabel={t("ds.busy.starting")} disabledReason={busy && asking ? t("ds.disabled.busy") : undefined}>
        <FlaskConical aria-hidden />
        {t("workflows.test_run.button")}
      </Button>
      {asking && (
        <Form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (parsed !== null) void run(parsed);
          }}
        >
          <Field label={t("workflows.test_run.input")} description={t("workflows.test_run.input_hint")} error={tried && parsed === null ? t("workflows.test_run.input_invalid") : undefined} announceError>
            {(p) => <Textarea {...p} rows={4} className="font-mono" value={input} onChange={(e) => setInput(e.target.value)} />}
          </Field>
          <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.starting")}>
            <Play aria-hidden />
            {t("workflows.test_run.start")}
          </Button>
        </Form>
      )}
      {failedReason !== undefined ? (
        <p role="alert" className="flex items-start gap-inline-xs rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg" data-testid="test-run-sample-failed">
          <CircleAlert aria-hidden className="fb-pop mt-0.5 size-4 shrink-0 text-danger" />
          {t("workflows.test_run.sample_failed", { reason: i18n.exists(`errors.${String(failedReason)}`) ? t(`errors.${String(failedReason)}`) : String(failedReason) })}
        </p>
      ) : (
        error && <WorkflowRefusal error={error} />
      )}
      {started && (
        <div role="status" className="grid gap-1 text-sm text-fg">
          <p data-testid="test-run-sample">{sampleLine(t, started.sample)}</p>
          <Link href={`/runs/${encodeURIComponent(started.runId)}`} className="w-fit font-medium text-accent underline underline-offset-4">
            {t("workflows.test_run.open")}
          </Link>
        </div>
      )}
    </div>
  );
}

/** The line that says which sample a test run was given. */
export function sampleLine(t: ReturnType<typeof useT>, sample: Sample | null): string {
  if (!sample || sample.source === "given") return t("workflows.test_run.sample_given");
  if (sample.title) return t("workflows.test_run.sample_item", { title: sample.title });
  if (sample.item_key) return t("workflows.test_run.sample_item", { title: sample.item_key });
  if (sample.kind === "trigger.schedule") return t("workflows.test_run.sample_slot");
  return t("workflows.test_run.sample_empty_start");
}
