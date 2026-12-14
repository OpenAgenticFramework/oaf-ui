// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow's tests** (Phase 4 Task 6b; M08 *Pinned samples, tests and test runs*): the saved tests,
 * each with its newest result, **Run tests**, **Add a test**, and **Publish** with the override reason
 * publish asks for when tests fail.
 *
 * - Reads `listWorkflowTests` and `listWorkflowTestResults` (newest first; a test's result is the
 *   first one seen for it). After **Run tests** (`runWorkflowTests`: one snapshot, one run per test)
 *   the results are read again every `pollMs` until every started run has its result; the service
 *   writes them when each run ends.
 * - A test asserts on the workflow's output, or on one step's output items (`node_id`). Its
 *   assertions are the kernel's shared test format, edited with the agents' `AssertionEditor`.
 * - **Writing a test is a draft write** (`workflow.edit` and the edit lock), so add and delete are
 *   offered only while this person holds the lock. Running needs `workflow.edit` only.
 * - **Publish** (`publishWorkflow`) is offered while this person holds the lock. It first saves any
 *   pending draft change (`sync.flush`) and names the revision that save returned in `If-Match`, so
 *   what is published is what is on screen. It stays off until the tests and their results have
 *   loaded; a read that failed is shown with **Try again**. Refused with `workflow.tests_failed`, it
 *   asks for a reason and offers **Publish anyway**, which sends `override_failing_tests.reason`
 *   (audited by the service, and the version records `tests_overridden`).
 * - **The latest test of what is on screen** (`last_test`, OpenAgenticFramework#628) is shown beside
 *   Publish: "Last test failed" (its run linked) or "No passing test". Publish refuses that draft
 *   (`workflow.test_not_passed`) unless a reason is given, so the same reason form opens; the reason is
 *   at most 500 characters, the service's bound.
 * - Every test write goes through `sync` too: the pending save first, the workflow read again after
 *   (each write moves the draft revision). A refusal or a request with no answer is shown here.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ListChecks, LoaderCircle, Plus, Rocket, Trash2, XCircle } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import type { Assertion } from "../m06/agentTests";
import { AssertionEditor, assertionProblems, assertionsOf, blankDraft, type AssertionDraft } from "../m06/AssertionEditor";
import { Link } from "../../shell/router";
import { SELECT_CLASS } from "./selectClass";
import { WorkflowRefusal } from "./WorkflowRefusal";
import { workflowResultsKey, workflowTestsKey, type DraftSync, type WorkflowTest, type WorkflowTestResult } from "./samples";
import { revisionTag, testGateOf, workflowKey, type Workflow } from "./workflows";
import { workflowTriggersKey } from "./WorkflowWebhook";
import { WorkflowTestRun } from "./WorkflowTestRun";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";

addCatalogue(agentTestsWords);

const PAGE = 200;
/** How often results are read again while started test runs have not reported. */
export const TEST_RESULTS_POLL_MS = 2_000;
/** A run of tests is waited on for at most this long; a run still going after it shows as running. */
const RESULTS_WAIT_MS = 10 * 60_000;

export function TestsPanel({
  workflow,
  graph,
  sync: given,
  canRun,
  canWrite,
  canPublish,
  actionsAbove = false,
  pollMs = TEST_RESULTS_POLL_MS,
}: {
  workflow: Workflow;
  graph: WorkflowGraph;
  /** The editor's draft flush and refresh; without it, the revision on screen and a re-read. */
  sync?: DraftSync;
  canRun: boolean;
  /** This person holds the edit lock of a draft and may edit it. */
  canWrite: boolean;
  canPublish: boolean;
  /** The test run and Publish are in the page's action row instead (OpenAgenticFramework#643). */
  actionsAbove?: boolean;
  pollMs?: number;
}) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const queryClient = useQueryClient();
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [adding, setAdding] = useState(false);
  // Runs started from here that have not reported yet, and when they started.
  const [waiting, setWaiting] = useState<{ runIds: string[]; since: number } | null>(null);
  const sync: DraftSync = given ?? {
    flush: async () => workflow.revision,
    refresh: () => queryClient.invalidateQueries({ queryKey: workflowKey(workflow.id) }),
  };
  /** Runs `write` after the pending save, reads the workflow again after it, and shows what went wrong. */
  const guarded = async (write: () => Promise<void>): Promise<boolean> => {
    setError(null);
    try {
      if ((await sync.flush()) === null) return false;
      await write();
      return true;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return false;
    } finally {
      await sync.refresh().catch(() => undefined);
    }
  };

  const tests = useQuery({
    queryKey: workflowTestsKey(workflow.id),
    retry: false,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error: refused } = await client.GET("/v1/workflows/{workflow_id}/tests", { params: { path: { workflow_id: workflow.id }, query: { limit: PAGE, cursor } } });
        if (!data) throw refused;
        return data;
      }),
  });
  const results = useQuery({
    queryKey: workflowResultsKey(workflow.id),
    retry: false,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error: refused } = await client.GET("/v1/workflows/{workflow_id}/tests/results", { params: { path: { workflow_id: workflow.id }, query: { limit: PAGE, cursor } } });
        if (!data) throw refused;
        return data;
      }),
    refetchInterval: () => (waiting && Date.now() - waiting.since < RESULTS_WAIT_MS ? pollMs : false),
  });
  const reported = new Set((results.data ?? []).map((r) => r.run_id));
  const stillRunning = waiting ? waiting.runIds.filter((r) => !reported.has(r)) : [];
  if (waiting && stillRunning.length === 0) setWaiting(null);
  const latest = new Map<string, WorkflowTestResult>();
  for (const r of results.data ?? []) if (!latest.has(r.test_id)) latest.set(r.test_id, r);
  const runningTests = new Set(stillRunning.length > 0 ? (tests.data ?? []).map((x) => x.id) : []);

  const runAll = useMutation({
    mutationFn: async () => {
      const { data, error: refused } = await client.POST("/v1/workflows/{workflow_id}/tests/run", { params: { path: { workflow_id: workflow.id } } });
      if (!data) throw refused;
      return data;
    },
    onMutate: () => setError(null),
    onSuccess: (data) => {
      setWaiting({ runIds: data.run_ids, since: Date.now() });
      return queryClient.invalidateQueries({ queryKey: workflowResultsKey(workflow.id) });
    },
    onError: (thrown) => setError(asErrorBody(thrown)),
  });
  const remove = (test: WorkflowTest) =>
    guarded(async () => {
      const { error: refused, response } = await client.DELETE("/v1/workflows/{workflow_id}/tests/{test_id}", { params: { path: { workflow_id: workflow.id, test_id: test.id } } });
      if (!response.ok) throw refused;
      await queryClient.invalidateQueries({ queryKey: workflowTestsKey(workflow.id) });
    });
  const list = tests.data ?? [];

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-4 rounded-lg border border-border bg-surface p-4" data-testid="workflow-tests">
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="text-base font-semibold">
          {t("workflows.tests.title")}
        </h2>
        <p className="text-sm text-fg-muted">{t("workflows.tests.intro")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("workflows.tests.actions")}>
        {canRun && list.length > 0 && (
          <Button variant="secondary" onClick={() => runAll.mutate()} disabled={runAll.isPending || stillRunning.length > 0}>
            <ListChecks aria-hidden />
            {t("workflows.tests.run")}
          </Button>
        )}
        {canWrite && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            {t("workflows.tests.add")}
          </Button>
        )}
      </div>
      {/* A draft, or the next version's draft of a published workflow being edited (#597). */}
      {canRun && !actionsAbove && (workflow.state === "draft" || canWrite) && <WorkflowTestRun workflow={workflow} sync={sync} />}
      {tests.isError && <ApiErrorMessage error={asErrorBody(tests.error)} />}
      {(tests.isError || results.isError) && (
        <div className="grid gap-2">
          <Button variant="secondary" size="sm" className="w-fit" onClick={() => void Promise.all([tests.refetch(), results.refetch()])}>
            {t("workflows.tests.retry")}
          </Button>
        </div>
      )}
      {results.isError && <ApiErrorMessage error={asErrorBody(results.error)} />}
      {error && <WorkflowRefusal error={error} />}
      {tests.isSuccess && list.length === 0 && <p className="text-sm text-fg-muted">{t("workflows.tests.empty")}</p>}
      {list.length > 0 && (
        <ul className="grid gap-3" aria-label={t("workflows.tests.saved")}>
          {list.map((test) => (
            <TestRow key={test.id} test={test} result={latest.get(test.id)} running={runningTests.has(test.id)} canWrite={canWrite} onDelete={() => void remove(test)} />
          ))}
        </ul>
      )}
      {canPublish && !actionsAbove && <PublishWithTests workflow={workflow} sync={sync} ready={tests.isSuccess && results.isSuccess} />}
      {adding && <AddTest workflowId={workflow.id} graph={graph} guarded={guarded} onClose={() => setAdding(false)} />}
    </section>
  );
}

function ResultBadge({ result, running }: { result: WorkflowTestResult | undefined; running: boolean }) {
  const t = useT();
  if (running)
    return (
      <Badge icon={LoaderCircle} className="[&_[data-icon]]:motion-safe:animate-spin">
        {t("workflows.tests.result_running")}
      </Badge>
    );
  if (!result) return <Badge>{t("workflows.tests.not_run")}</Badge>;
  return result.passed ? (
    <Badge tone="ok" icon={CheckCircle2}>
      {t("workflows.tests.result_passed")}
    </Badge>
  ) : (
    <Badge tone="danger" icon={XCircle}>
      {t("workflows.tests.result_failed")}
    </Badge>
  );
}

function TestRow({ test, result, running, canWrite, onDelete }: { test: WorkflowTest; result: WorkflowTestResult | undefined; running: boolean; canWrite: boolean; onDelete(): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  return (
    <li className="grid gap-2 rounded-md border border-border p-3 text-sm" data-testid="workflow-test">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 break-words font-medium">{test.name}</span>
        <span data-testid="workflow-test-result">
          <ResultBadge result={result} running={running} />
        </span>
        {canWrite && (
          <Button variant="ghost" size="sm" aria-label={t("workflows.tests.delete_named", { name: test.name })} onClick={onDelete}>
            <Trash2 aria-hidden />
          </Button>
        )}
      </div>
      <p className="text-fg-muted">{test.node_id ? t("workflows.tests.checks_step", { step: test.node_id }) : t("workflows.tests.checks_output")}</p>
      <ul className="flex flex-wrap gap-2" aria-label={t("workflows.tests.assertions_of", { name: test.name })}>
        {test.assertions.map((a, i) => (
          <li key={i} className="rounded-full border border-border px-2 py-0.5 text-xs">
            {i18n.exists(`agents.tests.kind_${a.type}`) ? t(`agents.tests.kind_${a.type}`) : a.type}
          </li>
        ))}
      </ul>
      {result && !result.passed && result.failures.length > 0 && (
        <ul className="grid gap-1 text-danger" aria-label={t("workflows.tests.why_failed", { name: test.name })}>
          {result.failures.map((f, i) => (
            <li key={i}>{i18n.exists(f) ? t(f) : f}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A new test: its name, the run's input, the step it checks (or the output) and its assertions. */
function AddTest({
  workflowId,
  graph,
  guarded,
  onClose,
}: {
  workflowId: string;
  graph: WorkflowGraph;
  guarded(write: () => Promise<void>): Promise<boolean>;
  onClose(): void;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [input, setInput] = useState("{\n  \n}");
  const [nodeId, setNodeId] = useState("");
  const [drafts, setDrafts] = useState<AssertionDraft[]>([blankDraft("exact_fields")]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const parsed = parseObject(input);
  const invalid = name.trim() === "" || parsed === null || drafts.length === 0 || assertionProblems(drafts).some((p) => p !== null);

  const save = async () => {
    setTried(true);
    if (invalid) return;
    setBusy(true);
    setError(null);
    let refusal: ApiErrorBody | null = null;
    const done = await guarded(async () => {
      try {
        const { data, error: refused } = await client.POST("/v1/workflows/{workflow_id}/tests", {
          params: { path: { workflow_id: workflowId } },
          body: { name: name.trim(), input: parsed!, node_id: nodeId === "" ? null : nodeId, assertions: assertionsOf(drafts) as (Assertion & { type: string })[] },
        });
        if (!data) throw refused;
      } catch (thrown) {
        // Shown in the dialog, which stays open, rather than behind it in the panel.
        refusal = asErrorBody(thrown);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: workflowTestsKey(workflowId) });
    });
    setBusy(false);
    if (refusal) setError(refusal);
    else if (done) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>{t("workflows.tests.add_title")}</DialogTitle>
        <DialogDescription>{t("workflows.tests.add_body")}</DialogDescription>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label={t("workflows.tests.name")} error={tried && name.trim() === "" ? t("workflows.tests.name_required") : undefined}>
            {(p) => <Input {...p} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Field label={t("workflows.tests.input")} description={t("workflows.tests.input_hint")} error={tried && parsed === null ? t("workflows.tests.input_invalid") : undefined}>
            {(p) => <Textarea {...p} rows={4} className="font-mono" value={input} onChange={(e) => setInput(e.target.value)} />}
          </Field>
          <Field label={t("workflows.tests.checks")}>
            {(p) => (
              <select {...p} className={SELECT_CLASS} value={nodeId} onChange={(e) => setNodeId(e.target.value)}>
                <option value="">{t("workflows.tests.checks_output")}</option>
                {graph.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {t("workflows.tests.checks_step", { step: n.id })}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <AssertionEditor drafts={drafts} onChange={setDrafts} showProblems={tried} />
          {error && <ApiErrorMessage error={error} />}
          <DialogFooter>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              {t("ds.cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {t("workflows.tests.save")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/** Publish the draft on screen; when tests fail, publish anyway with a reason. */
export function PublishWithTests({ workflow, sync, ready, className = "border-t border-border pt-4" }: { workflow: Workflow; sync: DraftSync; ready: boolean; className?: string }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [failing, setFailing] = useState(false);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [published, setPublished] = useState<number | null>(null);
  const gate = testGateOf(workflow);
  const [gated, setGated] = useState(false);

  const publish = useMutation({
    mutationFn: async (override: string | null) => {
      // What is on screen is what is published: the pending save first, then its revision.
      const revision = await sync.flush();
      if (revision === null) return null;
      const { data, error: refused } = await client.POST("/v1/workflows/{workflow_id}/publish", {
        params: { path: { workflow_id: workflow.id }, header: { "if-match": revisionTag(revision) } },
        body: override === null ? {} : { override_failing_tests: { reason: override } },
      });
      if (!data) throw refused;
      return data;
    },
    onMutate: () => setError(null),
    onSuccess: (version) => {
      if (version === null) return;
      setPublished(version.version);
      setFailing(false);
      // Publishing re-points the workflow's triggers at the new version (OpenAgenticFramework#656):
      // rows read before it name the old one, and Run now would call the trigger stopped.
      return Promise.all([queryClient.invalidateQueries({ queryKey: workflowKey(workflow.id) }), queryClient.invalidateQueries({ queryKey: workflowTriggersKey(workflow.id) })]);
    },
    onError: (thrown) => {
      const body = asErrorBody(thrown);
      if (body.error.code === "workflow.tests_failed") setFailing(true);
      if (body.error.code === "workflow.test_not_passed") {
        // The reason form says why; the refusal itself is not shown as an error too.
        setGated(true);
        setFailing(true);
        return;
      }
      setError(body);
    },
  });

  return (
    <div className={`grid gap-3 ${className}`} data-testid="publish-with-tests">
      {published !== null && (
        <p role="status" className="text-sm text-fg">
          {t("workflows.tests.published", { version: published })}
        </p>
      )}
      {error && <WorkflowRefusal error={error} />}
      {gate && (
        <div role="status" data-testid="publish-test-gate" className="grid gap-1 text-sm text-fg">
          <p className="inline-flex items-center gap-1.5 font-medium">
            <XCircle aria-hidden className="size-4 text-danger" />
            {gate.reason === "last_test_failed" ? t("workflows.tests.gate_failed") : t("workflows.tests.gate_none")}
          </p>
          <p className="text-fg-muted">{t("workflows.tests.gate_hint")}</p>
          {gate.runId && (
            <Link href={`/runs/${encodeURIComponent(gate.runId)}`} className="w-fit font-medium text-accent underline underline-offset-4">
              {t("workflows.tests.see_run")}
            </Link>
          )}
        </div>
      )}
      {failing ? (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (reason.trim() !== "") publish.mutate(reason.trim());
          }}
        >
          <Field
            label={gated || gate ? t("workflows.tests.override_reason_gate") : t("workflows.tests.override_reason")}
            description={t("workflows.tests.override_hint")}
            error={tried && reason.trim() === "" ? t("workflows.tests.override_required") : undefined}
          >
            {(p) => <Textarea {...p} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" disabled={publish.isPending || !ready}>
              {t("workflows.tests.publish_anyway")}
            </Button>
            <Button variant="secondary" onClick={() => setFailing(false)} disabled={publish.isPending}>
              {t("ds.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button className="w-fit" onClick={() => publish.mutate(null)} disabled={publish.isPending || !ready}>
          <Rocket aria-hidden />
          {t("workflows.tests.publish")}
        </Button>
      )}
    </div>
  );
}
