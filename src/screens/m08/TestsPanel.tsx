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
 *   loaded; a read that failed is shown with **Try again**. It asks first, in the publish step
 *   (`WorkflowPublishDialog`, oaf-ui#155). Refused with `workflow.tests_failed`, the step
 *   asks for a reason and offers **Publish anyway**, which sends `override_failing_tests.reason`
 *   (audited by the service, and the version records `tests_overridden`).
 * - **The latest test of what is on screen** (`last_test`, OpenAgenticFramework#628) is shown beside
 *   Publish: "Last test failed" (its run linked) or "No passing test". Publish refuses that draft
 *   (`workflow.test_not_passed`) unless a reason is given, so the step opens on that reason; the reason is
 *   at most 500 characters, the service's bound.
 * - Every test write goes through `sync` too: the pending save first, the workflow read again after
 *   (each write moves the draft revision). A refusal or a request with no answer is shown here.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, CircleX, ListChecks, LoaderCircle, Plus, Rocket, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { readPage, walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form, useFormErrors } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import type { GraphProblem, WorkflowGraph } from "../../ds/canvas/graph";
import { problemText } from "../../ds/canvas/problems";
import { cn } from "../../ds/cn";
import { ActionLink } from "../../ds/patterns/ActionLink";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { LoadingLabel } from "../../ds/patterns/Loading";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import type { Assertion } from "../m06/agentTests";
import { AssertionEditor, assertionProblems, assertionsOf, blankDraft, type AssertionDraft } from "../m06/AssertionEditor";
import { SELECT_CLASS } from "./selectClass";
import { holderOf, LOCK_CODES } from "./editLock";
import { WorkflowRefusal } from "./WorkflowRefusal";
import { workflowResultsKey, workflowTestsKey, type DraftSync, type WorkflowTest, type WorkflowTestResult } from "./samples";
import { revisionTag, TEST_REREAD_MS, testGateOf, workflowKey, type Workflow } from "./workflows";
import { workflowTriggersKey } from "./WorkflowWebhook";
import { WorkflowTestRun } from "./WorkflowTestRun";
import { checkMarks, isRunFailure, KIND_OF_REASON } from "./testFailures";
import { returnFocus, returnFocusIfLost, useFocusKeeper } from "../../ds/returnFocus";
import WorkflowPublishDialog from "./WorkflowPublishDialog";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";
import workflowPageWords from "../../i18n/lazy/workflowPage.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";

addCatalogue(agentTestsWords);
addCatalogue(workflowPageWords);
addCatalogue(workflowsScreenWords);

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
  problems,
  pollMs = TEST_RESULTS_POLL_MS,
  addFrom,
}: {
  workflow: Workflow;
  graph: WorkflowGraph;
  /** The graph problems of the draft on screen, which keep Publish off; the workflow's own if not given. */
  problems?: readonly GraphProblem[];
  /** The editor's draft flush and refresh; without it, the revision on screen and a re-read. */
  sync?: DraftSync;
  canRun: boolean;
  /** This person holds the edit lock of a draft and may edit it. */
  canWrite: boolean;
  canPublish: boolean;
  /** The test run and Publish are elsewhere: the page's action row (OpenAgenticFramework#643), Run and the head (oaf-ui#114). */
  actionsAbove?: boolean;
  pollMs?: number;
  /** "Save as test" on a run card in Run (oaf-ui#114): open Add a test started from that run's input. */
  addFrom?: { runId: string; at: number };
}) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const queryClient = useQueryClient();
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [adding, setAdding] = useState(addFrom !== undefined && canWrite);
  const [seenAddFrom, setSeenAddFrom] = useState(addFrom?.at);
  if (addFrom && addFrom.at !== seenAddFrom) {
    setSeenAddFrom(addFrom.at);
    if (canWrite) setAdding(true);
  }
  // Closing the form gives the focus back to "Add a test", which is drawn again once the form is gone.
  const addButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (adding || !refocus.current) return;
    refocus.current = false;
    addButton.current?.focus();
  }, [adding]);
  const closeAdd = () => {
    refocus.current = true;
    setAdding(false);
  };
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
  // The tests having reported, the workflow's `last_test` (the publish gate) changed too: read it again, as
  // the service records it a moment after the runs end (test pass, WF-1). `settled` is set in the render
  // that clears `waiting`, which an effect on `waiting` itself would never see.
  const [settled, setSettled] = useState<string[] | null>(null);
  if (waiting && stillRunning.length === 0) {
    setSettled(waiting.runIds);
    setWaiting(null);
  }
  useEffect(() => {
    if (settled === null) return;
    const reread = () => void queryClient.invalidateQueries({ queryKey: workflowKey(workflow.id) });
    reread();
    // Not cleared on unmount: leaving the panel must not leave the head's gate on the old test.
    TEST_REREAD_MS.forEach((ms) => window.setTimeout(reread, ms));
  }, [settled, queryClient, workflow.id]);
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
          <Button variant="secondary" onClick={() => runAll.mutate()} busy={runAll.isPending || stillRunning.length > 0} busyLabel={t("ds.busy.testing")}>
            <ListChecks aria-hidden />
            {t("workflows.tests.run")}
          </Button>
        )}
        {canWrite && !adding && (
          <Button ref={addButton} variant="secondary" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            {t("workflows.tests.add")}
          </Button>
        )}
      </div>
      {/* A draft, or the next version's draft of a published workflow being edited (#597). */}
      {canRun && !actionsAbove && (workflow.state === "draft" || canWrite) && <WorkflowTestRun workflow={workflow} sync={sync} />}
      {/* Inline, beside the canvas, never a dialog (decision 20): "What it checks" picks a step on it. */}
      {adding && canWrite && <AddTest key={addFrom?.at} id={`${id}-add`} workflowId={workflow.id} graph={graph} guarded={guarded} onClose={closeAdd} startFrom={addFrom?.runId} />}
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
      {tests.isPending && <LoadingLabel thing={t("workflowPage.tests.loading_thing")} />}
      {tests.isSuccess && list.length === 0 && <p className="text-sm text-fg-muted">{t("workflows.tests.empty")}</p>}
      {list.length > 0 && (
        <ul className="grid gap-3" aria-label={t("workflows.tests.saved")}>
          {list.map((test) => (
            <TestRow key={test.id} test={test} result={latest.get(test.id)} running={runningTests.has(test.id)} canWrite={canWrite} onDelete={() => void remove(test)} />
          ))}
        </ul>
      )}
      {canPublish && !actionsAbove && <PublishWithTests workflow={workflow} sync={sync} ready={tests.isSuccess && results.isSuccess} problems={problems} graph={graph} />}
    </section>
  );
}

function ResultBadge({ result, running }: { result: WorkflowTestResult | undefined; running: boolean }) {
  const t = useT();
  // The run states' badge (feedback states): working in the activity tone with a turning spinner, and a
  // result that lands while the panel is open draws its check or X in with one ring.
  if (running) return <StatusBadge state="running" label={t("workflows.tests.result_running")} />;
  if (!result) return <Badge>{t("workflows.tests.not_run")}</Badge>;
  return result.passed ? <StatusBadge state="done" label={t("workflows.tests.result_passed")} /> : <StatusBadge state="failed" label={t("workflows.tests.result_failed")} />;
}

/**
 * One saved test. A failed result says which check failed (oaf-ui#174): the check is marked in the test's
 * row of checks (an X and bold words, a passed one its check; never a coloured border), each reason is led by
 * the check's kind, a run that failed before anything was checked says so in words, and the row links to the
 * test's run with the time it ran.
 */
function TestRow({ test, result, running, canWrite, onDelete }: { test: WorkflowTest; result: WorkflowTestResult | undefined; running: boolean; canWrite: boolean; onDelete(): void }) {
  const t = useT();
  const { i18n } = useTranslation();
  const kindOf = (type: string) => (i18n.exists(`agents.tests.kind_${type}`) ? t(`agents.tests.kind_${type}`) : type);
  const failed = result && !result.passed ? result : undefined;
  const marks = failed ? checkMarks(test.assertions, failed.failures) : test.assertions.map(() => null);
  const reason = (key: string) => {
    if (isRunFailure(key)) return t("workflows.tests.run_did_not_finish");
    const words = i18n.exists(key) ? t(key) : key;
    const kind = KIND_OF_REASON[key];
    return kind !== undefined && test.assertions.some((a) => a.type === kind) ? t("workflows.tests.failure_of", { kind: kindOf(kind), reason: words }) : words;
  };
  const when = failed ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(failed.created_at)) : "";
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
        {test.assertions.map((a, i) => {
          const mark = marks[i];
          return (
            <li
              key={i}
              data-mark={mark ?? undefined}
              className={cn("inline-flex items-center gap-inline-xs rounded-full border border-border px-2 py-0.5 text-xs", mark === "failed" && "font-semibold")}
            >
              {mark === "failed" && <CircleX aria-hidden className="size-3.5 shrink-0 text-danger" />}
              {mark === "passed" && <CircleCheck aria-hidden className="size-3.5 shrink-0 text-success" />}
              {mark === null ? kindOf(a.type) : (
                <>
                  <span aria-hidden>{kindOf(a.type)}</span>
                  <span className="sr-only">{t(mark === "failed" ? "workflows.tests.check_failed" : "workflows.tests.check_passed", { kind: kindOf(a.type) })}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {failed && failed.failures.length > 0 && (
        <ul className="grid gap-1 text-fg" aria-label={t("workflows.tests.why_failed", { name: test.name })}>
          {failed.failures.map((f, i) => (
            <li key={i} className="flex items-start gap-inline-xs">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
              <span>{reason(f)}</span>
            </li>
          ))}
        </ul>
      )}
      {failed && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <ActionLink href={`/runs/${encodeURIComponent(failed.run_id)}`} data-testid="workflow-test-run" className="w-fit font-medium underline">
            {t("workflows.tests.see_run")}
          </ActionLink>
          <span className="text-xs text-fg-muted">{t("workflows.tests.result_at", { when })}</span>
        </p>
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

/** How many recent runs "Start from a run" offers. */
export const FROM_RUN_PAGE = 10;

/**
 * A new test: its name, the run's input, the step it checks (or the output) and its assertions.
 * Inline in the Tests section (oaf-ui#107; decision 20): the canvas stays in view to pick the step.
 * Its heading takes the focus when it opens; Esc or Cancel closes it and the caller gives the focus
 * back to "Add a test". The input can start from a recent run of this workflow ("Start from a run":
 * that run's input, read with `getRun`), which is how a run becomes a test.
 */
function AddTest({
  id,
  workflowId,
  graph,
  guarded,
  onClose,
  startFrom,
}: {
  id: string;
  workflowId: string;
  graph: WorkflowGraph;
  guarded(write: () => Promise<void>): Promise<boolean>;
  onClose(): void;
  /** A run whose input the test starts from (a run card's "Save as test"). */
  startFrom?: string;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [input, setInput] = useState("{\n  \n}");
  const [nodeId, setNodeId] = useState("");
  const [drafts, setDrafts] = useState<AssertionDraft[]>([blankDraft("exact_fields")]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [fromRun, setFromRun] = useState("");
  const [fromRunNote, setFromRunNote] = useState<string | null>(null);
  const parsed = parseObject(input);
  const invalid = name.trim() === "" || parsed === null || drafts.length === 0 || assertionProblems(drafts).some((p) => p !== null);
  // Validation B: said on Save, then again on leaving a field already marked; a summary with 2 or more.
  const form = useFormErrors<"name" | "input">(() => ({
    name: name.trim() === "" ? t("workflows.tests.name_required") : undefined,
    input: parseObject(input) === null ? t("workflows.tests.input_invalid") : undefined,
  }));
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const recent = useQuery({
    queryKey: ["runs", { workflowId, recent: FROM_RUN_PAGE }],
    retry: false,
    // An empty page with more after it is read on from (`readPage`): not "no runs to start from".
    queryFn: async (query) => {
      const page = await readPage(
        async (cursor, signal) => {
          const { data, error: refused } = await client.GET("/v1/runs", { params: { query: { limit: FROM_RUN_PAGE, workflow_id: workflowId, cursor } }, signal });
          if (!data) throw refused;
          return data;
        },
        undefined,
        { query },
      );
      return page.items;
    },
  });
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const pickRun = async (runId: string) => {
    setFromRun(runId);
    setFromRunNote(null);
    if (runId === "") return;
    try {
      const { data, error: refused } = await client.GET("/v1/runs/{run_id}", { params: { path: { run_id: runId } } });
      if (!data) throw refused;
      if (data.input === null) setFromRunNote(t("workflowPage.tests.from_run_no_input"));
      else setInput(JSON.stringify(data.input, null, 2));
    } catch (thrown) {
      setError(asErrorBody(thrown));
    }
  };

  // Started from a run card: its input is copied in at once, as choosing it in "Start from a run" does.
  const started = useRef(false);
  useEffect(() => {
    if (!startFrom || started.current) return;
    started.current = true;
    void pickRun(startFrom);
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startFrom]);

  const save = async () => {
    setTried(true);
    const fieldsOk = form.submit();
    if (!fieldsOk || invalid) return;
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
        // Shown in the form, which stays open, rather than above it in the panel.
        refusal = asErrorBody(thrown);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: workflowTestsKey(workflowId) });
    });
    setBusy(false);
    if (refusal) setError(refusal);
    else if (done) onClose();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // Only a key pressed in the form itself: a menu it opened (drawn elsewhere) closes on its own.
    if (e.key !== "Escape" || busy || !section.current?.contains(e.target as Node)) return;
    e.preventDefault();
    onClose();
  };
  const runs = recent.data ?? [];

  return (
    <section
      ref={section}
      id={id}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      className="grid max-w-[40rem] gap-3 rounded-md border border-border-strong bg-surface p-4"
      data-testid="add-workflow-test"
      onKeyDown={onKeyDown}
    >
      <div className="grid gap-1">
        <h3 ref={heading} id={`${id}-title`} tabIndex={-1} className="text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t("workflows.tests.add_title")}
        </h3>
        <p id={`${id}-body`} className="text-sm text-fg-muted">
          {t("workflows.tests.add_body")} {t("workflowPage.tests.form_hint")}
        </p>
      </div>
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <ErrorSummary {...form.summary} />
        <Field label={t("workflows.tests.name")} id={form.fieldId("name")} error={form.errors.name} announceError={form.announceFields}>
          {(p) => <Input {...p} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} onBlur={() => form.blur("name")} />}
        </Field>
        {runs.length > 0 && (
          <Field label={t("workflowPage.tests.from_run")} description={fromRunNote ?? t("workflowPage.tests.from_run_hint")}>
            {(p) => (
              <select {...p} className={SELECT_CLASS} value={fromRun} onChange={(e) => void pickRun(e.target.value)}>
                <option value="">{t("workflowPage.tests.from_run_none")}</option>
                {runs.map((run) => {
                  const status = t(`runs.status.${run.status}`);
                  return (
                    <option key={run.id} value={run.id}>
                      {run.started_at
                        ? t("workflowPage.tests.from_run_option", { when: date.format(new Date(run.started_at)), status })
                        : t("workflowPage.tests.from_run_not_started", { status })}
                    </option>
                  );
                })}
              </select>
            )}
          </Field>
        )}
        <Field label={t("workflows.tests.input")} description={t("workflows.tests.input_hint")} id={form.fieldId("input")} error={form.errors.input} announceError={form.announceFields}>
          {(p) => <Textarea {...p} rows={4} className="font-mono" value={input} onChange={(e) => setInput(e.target.value)} onBlur={() => form.blur("input")} />}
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
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={busy} busyLabel={t("ds.busy.saving")}>
            {t("workflows.tests.save")}
          </Button>
          <Button variant="secondary" onClick={onClose} disabledReason={busy ? t("ds.disabled.busy") : undefined}>
            {t("ds.cancel")}
          </Button>
        </div>
      </Form>
    </section>
  );
}

/**
 * Publish the draft on screen, once confirmed in the publish step (`WorkflowPublishDialog`, oaf-ui#155); when
 * tests fail, publish anyway with a reason given there.
 */
export function PublishWithTests({
  workflow,
  sync,
  ready,
  problems = (workflow.problems ?? []) as GraphProblem[],
  testing = false,
  className = "border-t border-border pt-4",
  graph = workflow.graph as unknown as WorkflowGraph,
  beforeAsk,
  onDismiss,
  onLockLost,
  onAsk,
}: {
  workflow: Workflow;
  sync: DraftSync;
  ready: boolean;
  /**
   * The draft's graph problems (the draft on screen's, while editing). With any, Publish is off and
   * says why (oaf-ui#107): the service would refuse it (`workflow.graph_invalid`).
   */
  problems?: readonly GraphProblem[];
  /**
   * A test of the draft is running now (the Run tab's): the gate says so instead of the last test's
   * outcome, which the new one is about to replace (oaf-ui#142, A11).
   */
  testing?: boolean;
  className?: string;
  /** The draft on screen (the editor's), which the publish step reads; else the one last read. */
  graph?: WorkflowGraph;
  /**
   * Runs before the publish step opens (oaf-ui#173: outside Edit, the edit lock is taken first, which publishing
   * needs). Publish is busy meanwhile; `false` opens nothing (somebody else got the lock first, and the page says so).
   */
  beforeAsk?: () => Promise<boolean>;
  /** The publish step was closed without publishing (Cancel, Esc, close): the page gives back what `beforeAsk` took. */
  onDismiss?: () => void;
  /**
   * The service refused the publish because this person no longer holds the edit lock (it lapsed, or somebody else
   * took it; oaf-ui#55). The step closes and the page says what happened and what to do, in its lost-lock state:
   * `holder` is who holds it now (`null` when nobody does). Without it the refusal is shown like any other.
   */
  onLockLost?: (code: string, holder: string | null) => void;
  /** The publish step opens (after `beforeAsk`): the page drops what it said about an earlier refusal. */
  onAsk?: () => void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const reasonId = useId();
  const client = useApi();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [failing, setFailing] = useState(false);
  // The step is not a Radix trigger's: Cancel and Esc put focus back here, as on the agent page (AGT-3).
  const publishButton = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [published, setPublished] = useState<number | null>(null);
  const gate = testGateOf(workflow);
  const [gated, setGated] = useState(false);
  const blocked = problems.length > 0;
  const [preparing, setPreparing] = useState(false);
  // A gate the page already knows of asks for the reason up front, with no refused request first.
  const ask = async () => {
    if (preparing) return;
    if (beforeAsk) {
      setPreparing(true);
      const go = await beforeAsk().finally(() => setPreparing(false));
      if (!go) return;
    }
    askingNow.current = true;
    lockRefused.current = false;
    onAsk?.();
    setError(null);
    setFailing(gate !== null || gated);
    setAsking(true);
  };
  const close = () => {
    askingNow.current = false;
    setAsking(false);
    setFailing(false);
    setError(null);
    onDismiss?.();
  };
  // After a publish the page may take Publish away a moment later: the focus then goes to the page's heading.
  const keeper = useFocusKeeper(publishButton);
  // Radix reports the step's focus trap letting go on any unmount, also the one StrictMode plays while it is
  // open: the focus is only given back once the step was really closed (set where it opens and closes).
  const askingNow = useRef(false);
  // The step closed because the lock was refused: the page puts the focus on what it says, not back on Publish.
  const lockRefused = useRef(false);
  // Publishing leaves nothing to publish, so the page may take this away while its button has the focus:
  // the focus goes to the page's heading then, not to the body (review P2-1). A layout effect: its cleanup
  // runs while the button is still in the page, so whether it had the focus can be read.
  // The same when the page takes Publish away with its step open (the lock went to somebody else): the step goes
  // with it, and the focus inside it would fall to the body.
  const stepOpen = useRef(false);
  useLayoutEffect(() => {
    stepOpen.current = asking;
  }, [asking]);
  useLayoutEffect(() => {
    const button = publishButton.current;
    return () => {
      if ((button !== null && document.activeElement === button) || stepOpen.current) returnFocusIfLost(() => null);
    };
  }, []);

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
      askingNow.current = false;
      setAsking(false);
      keeper.keep();
      // Publishing re-points the workflow's triggers at the new version (OpenAgenticFramework#656):
      // rows read before it name the old one, and Run now would call the trigger stopped.
      return Promise.all([queryClient.invalidateQueries({ queryKey: workflowKey(workflow.id) }), queryClient.invalidateQueries({ queryKey: workflowTriggersKey(workflow.id) })]);
    },
    onError: (thrown) => {
      const body = asErrorBody(thrown);
      if (onLockLost && LOCK_CODES.has(body.error.code)) {
        // Not an error of this panel's: the step goes, and the page (which owns the lock) takes it from here.
        askingNow.current = false;
        lockRefused.current = true;
        setAsking(false);
        setFailing(false);
        setGated(false);
        onLockLost(body.error.code, holderOf(body));
        return;
      }
      if (body.error.code === "workflow.tests_failed") setFailing(true);
      if (body.error.code === "workflow.test_not_passed") {
        // The reason the step asks for says why; the refusal itself is not shown as an error too.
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
        <p role="status" className="inline-flex items-center gap-inline-sm text-sm text-fg" data-testid="published" data-tone="success">
          <DrawIcon icon={CircleCheck} className="size-4 shrink-0 text-success" />
          {t("workflows.tests.published", { version: published })}
        </p>
      )}
      {error && !asking && <WorkflowRefusal error={error} />}
      {gate && testing && (
        <p role="status" data-testid="publish-test-gate" data-testing="" className="inline-flex items-center gap-inline-sm text-sm font-medium text-fg">
          <LoaderCircle aria-hidden className="fb-spin size-4 text-activity" />
          {t("workflows.tests.gate_testing")}
        </p>
      )}
      {gate && !testing && (
        <div role="status" data-testid="publish-test-gate" data-tone="warning" className="grid gap-1 text-sm text-fg">
          <p className="inline-flex items-center gap-inline-sm font-medium">
            {/* A gate to pass, not a failure of the person's: the warning's triangle, tilted once. */}
            <TriangleAlert aria-hidden className="fb-tilt-once size-4 shrink-0 text-warning" />
            {gate.reason === "last_test_failed" ? t("workflows.tests.gate_failed") : t("workflows.tests.gate_none")}
          </p>
          <p className="text-fg-muted">{t("workflows.tests.gate_hint")}</p>
          {gate.runId && (
            <ActionLink href={`/runs/${encodeURIComponent(gate.runId)}`} className="w-fit font-medium underline">
              {t("workflows.tests.see_run")}
            </ActionLink>
          )}
        </div>
      )}
      <Button
        ref={publishButton}
        className="w-fit"
        onClick={() => void ask()}
        busy={publish.isPending || preparing}
        busyLabel={t("ds.busy.publishing")}
        disabled={blocked}
        disabledReason={!ready ? t("workflowPage.tests.publish_needs_results") : undefined}
        aria-describedby={blocked ? reasonId : undefined}
        aria-haspopup="dialog"
        // A held Enter that confirmed the step repeats on this Publish once the focus is back: it opens nothing.
        onKeyDown={(e) => e.repeat && e.preventDefault()}
      >
        <Rocket aria-hidden />
        {t("workflows.tests.publish")}
      </Button>
      {asking && (
        <WorkflowPublishDialog
          workflow={workflow}
          graph={graph}
          gate={gate}
          failing={failing}
          gated={gated}
          error={error}
          busy={publish.isPending}
          onConfirm={() => publish.mutate(null)}
          onOverride={(reason) => publish.mutate(reason)}
          onClose={close}
          onClosed={() => !askingNow.current && !lockRefused.current && returnFocus(publishButton.current)}
        />
      )}
      {blocked && (
        <p id={reasonId} className="inline-flex max-w-prose items-start gap-inline-sm text-sm text-fg-muted" data-testid="publish-blocked">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
          <span>{t("workflowPage.publish.blocked_count", { count: problems.length, first: problemText(t, (k) => i18n.exists(k), problems[0]) })}</span>
        </p>
      )}
    </div>
  );
}
