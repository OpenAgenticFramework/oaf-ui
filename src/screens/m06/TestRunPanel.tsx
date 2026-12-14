// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Test** (oaf-ui#18; design 6.8): a panel over the profile where a person types an input or picks
 * an example, watches the run's steps live, and sees the output.
 *
 * - The run is `startAgentTestRun` (oaf-api#491): one test run on a snapshot of the draft frozen now,
 *   through M9 with `test: true`. Its steps are M9's run events, read as the run page reads them
 *   (`useLiveRun`: the event stream, the poll as the fallback) and drawn by the same trace
 *   (`AgentTrace`). While the start is out the button says "Starting…" and the starting card shows.
 * - **Examples** are the inputs the person can pick instead of typing: the published version's
 *   examples and the saved tests' inputs.
 * - **Save as test** (`createAgentTestFromRun`) keeps a finished run as a saved test in one click: its
 *   input, and its output's top-level fields as the expected values (oaf-api#491 ruling 5). It is a
 *   draft write, so it is offered only while this person holds the edit lock. "Save as example"
 *   (`addAgentExampleFromRun`) waits for the draft's examples field, which oaf-api does not serve
 *   yet; it is listed on the pull request, not imitated here.
 */
import { Play, Save } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { RUN_POLL_MS, useLiveRun } from "../../api/poll";
import { useApi } from "../../api/react";
import { isRunOver } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { AgentTrace } from "../m09/AgentTrace";
import { RunActivity, RunStarting } from "../m09/LiveRun";
import { failureOf, RunStatusBadge } from "../m09/runStatus";
import { messageOf, useTestsChanged, type AgentTest } from "./agentTests";
import type { Agent } from "./agents";
import type { AgentVersion } from "./profile";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";
import liveRunWords from "../../i18n/lazy/liveRun.json";

addCatalogue(agentTestsWords);
addCatalogue(liveRunWords);

interface Example {
  id: string;
  label: string;
  message: string;
}

/** What a person can pick instead of typing: the version's examples, then the saved tests' inputs. */
export function examplesOf(version: AgentVersion | undefined, tests: AgentTest[]): Example[] {
  const fromVersion = (version?.definition.examples ?? []).map((e, i) => ({ id: `example-${i}`, label: e.input, message: e.input }));
  const fromTests = tests.flatMap((test) => {
    const message = messageOf(test.input);
    return message === null ? [] : [{ id: `test-${test.id}`, label: test.name, message }];
  });
  return [...fromVersion, ...fromTests];
}

export function TestRunPanel({
  agent,
  version,
  tests,
  canSave,
  ensureLock,
  onClose,
  pollMs = RUN_POLL_MS,
}: {
  agent: Agent;
  version: AgentVersion | undefined;
  tests: AgentTest[];
  /** True while this person holds the draft's edit lock with `agent.edit`: saving a test writes it. */
  canSave: boolean;
  /** The agent page: takes the edit lock before the run is saved as a test (slice C3b). */
  ensureLock?: () => Promise<boolean>;
  onClose(): void;
  pollMs?: number;
}) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const [message, setMessage] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const examples = examplesOf(version, tests);

  const start = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (message.trim() === "") return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/agents/{agent_id}/test-runs", {
        params: { path: { agent_id: agent.id } },
        body: { input: { message } },
      });
      if (!data) throw refused;
      setRunId(data.run_id);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogTitle>{t("agents.tests.panel_title", { name: agent.name })}</DialogTitle>
        <DialogDescription>{t("agents.tests.panel_body")}</DialogDescription>
        <Form onSubmit={(e) => void start(e)} aria-labelledby={`${id}-input`}>
          <h3 id={`${id}-input`} className="sr-only">
            {t("agents.tests.input")}
          </h3>
          {examples.length > 0 && (
            <Field label={t("agents.tests.pick_example")}>
              {(p) => (
                <Select value="" onValueChange={(v) => setMessage(examples.find((x) => x.id === v)?.message ?? "")}>
                  <SelectTrigger id={p.id}>
                    <SelectValue placeholder={t("agents.tests.pick_example_placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {examples.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <Field label={t("agents.tests.message")} error={tried && message.trim() === "" ? t("agents.tests.message_required") : undefined}>
            {(p) => <Textarea {...p} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />}
          </Field>
          {error && <ApiErrorMessage error={error} />}
          <Button type="submit" className="w-fit" disabled={busy} aria-busy={busy}>
            <Play aria-hidden />
            {busy ? t("runs.live.starting") : runId ? t("agents.tests.run_again") : t("agents.tests.run")}
          </Button>
        </Form>
        {busy && <RunStarting />}
        {runId && <TestRunWatch key={runId} agentId={agent.id} runId={runId} canSave={canSave} ensureLock={ensureLock} pollMs={pollMs} />}
      </DialogContent>
    </Dialog>
  );
}

/** One test run as it happens: its status, its steps, its output, and "Save as test" once it ends. */
function TestRunWatch({
  agentId,
  runId,
  canSave,
  ensureLock,
  pollMs,
}: {
  agentId: string;
  runId: string;
  canSave: boolean;
  ensureLock?: () => Promise<boolean>;
  pollMs: number;
}) {
  const t = useT();
  const client = useApi();
  const changed = useTestsChanged(agentId);
  const { run, events, error } = useLiveRun(runId, { intervalMs: pollMs });
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<ApiErrorBody | null>(null);
  const over = run ? isRunOver(run) : false;
  const failure = run ? failureOf(run, events) : null;
  const output = run?.output ?? null;
  const answer = typeof output?.answer === "string" ? output.answer : null;

  const save = async () => {
    setBusy(true);
    setSaveError(null);
    try {
      if (ensureLock && !(await ensureLock())) return;
      const { data, error: refused } = await client.POST("/v1/agents/{agent_id}/tests/from-run", {
        params: { path: { agent_id: agentId } },
        body: { run_id: runId },
      });
      if (!data) throw refused;
      setSaved(data.name);
      await changed();
    } catch (thrown) {
      setSaveError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={t("agents.tests.this_run")} className="grid gap-3" data-testid="test-run">
      <div className="flex flex-wrap items-center gap-2 text-sm" role="status" aria-live="polite">
        <span className="text-fg-muted">{t("agents.tests.run_status")}</span>
        {run && <RunStatusBadge status={run.status} />}
        {run && <RunActivity run={run} events={events} />}
      </div>
      {error && <ApiErrorMessage error={error} />}
      {failure && <ApiErrorMessage error={failure} />}
      {run && <AgentTrace run={run} events={events} pollMs={pollMs} />}
      {over && (
        <div className="grid gap-2 rounded-md border border-border p-3">
          <h3 className="text-sm font-medium">{t("agents.tests.output")}</h3>
          {answer !== null ? (
            <p className="whitespace-pre-wrap text-sm" data-testid="test-output">
              {answer}
            </p>
          ) : output ? (
            <pre className="overflow-x-auto font-mono text-xs" data-testid="test-output">
              {JSON.stringify(output, null, 2)}
            </pre>
          ) : (
            <p className="text-sm text-fg-muted">{t("agents.tests.no_output")}</p>
          )}
        </div>
      )}
      {over && run?.status === "succeeded" && canSave && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => void save()} disabled={busy || saved !== null}>
            <Save aria-hidden />
            {t("agents.tests.save_as_test")}
          </Button>
          {saved && (
            <p role="status" className="text-sm text-fg-muted">
              {t("agents.tests.saved_as", { name: saved })}
            </p>
          )}
        </div>
      )}
      {saveError && <ApiErrorMessage error={saveError} />}
    </section>
  );
}
