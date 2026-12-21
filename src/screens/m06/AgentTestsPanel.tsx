// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Tests** on the agent profile (oaf-ui#18; design 6.8): the agent's saved tests, their latest
 * outcomes, **Run tests**, and **Test**.
 *
 * - **Testing happens in the panel's Chat, never in a modal** (slice C3c; proposal v1 decision 20).
 *   **Test** moves the panel to Chat on Draft with the composer focused; a saved test's **Run in Chat**
 *   puts its message there and sends it (the person chose to run that test). The run streams in the chat
 *   turn, and the diagram shows where it is. Without a Chat to go to (`testInChat` absent: the builder's
 *   split view), neither is offered.
 * - **New test and Edit are a form in place**, in this section (not a dialog): the list gives way to the
 *   form, and Cancel or Save bring it back with focus on the button that opened it.
 *
 * - Reads: `listAgentTests` and `listAgentTestResults` (oaf-api#491), the latter read again while any
 *   outcome is pending. A test's outcome is its newest result; a failed one says which assertion
 *   failed and why, by the service's `reason_key`.
 * - **Running is `agent.test`** (`runAgentTests`, `startAgentTestRun`), from the same `listRoles` set
 *   the rest of the profile reads. **Writing a test is a draft write** (`agent.edit` and the edit
 *   lock): new, edit and delete are offered only while this person holds the lock, and each write
 *   moves the draft revision, so the profile reads the agent again (`useTestsChanged`).
 * - A reviewer agent's assertion is shown as unavailable for now (`AssertionEditor`).
 * - Publish's check of these tests is the profile's Publish button with `PublishDialog`.
 *
 * Loaded behind `lazy()` by `TESTS_TAB` (`./TestsPanel`), so it stays out of the first load
 * (`check:bundle-size`).
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FlaskConical, ListChecks, Pencil, Play, Plus, Trash2, XCircle } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";

import {
  messageOf,
  RESULTS_POLL_MS,
  resultsKey,
  useAgentTests,
  useLatestResults,
  useTestsChanged,
  type AgentTest,
  type AgentTestResult,
} from "./agentTests";
import { AssertionEditor, assertionProblems, assertionsOf, blankDraft, draftOf, type AssertionDraft } from "./AssertionEditor";
import { type ProfileTabProps } from "./profile";
import { agentAllowed } from "./allowedActions";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";

addCatalogue(agentTestsWords);
addCatalogue(feedbackWords);

export function TestsPanel({ agent, editable, ensureLock, testInChat, pollMs = RESULTS_POLL_MS }: ProfileTabProps & { pollMs?: number }) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const queryClient = useQueryClient();
  // `getAgent`'s answer for this agent (oaf-api#160), the role's otherwise.
  const allowed = agentAllowed(agent, useMyActions());
  const canRun = allowed.test;
  const canWrite = editable && allowed.edit && agent.state === "draft";
  const tests = useAgentTests(agent.id);
  const { results, latest, stale } = useLatestResults(agent.id, agent.revision, pollMs);
  const [editing, setEditing] = useState<AgentTest | "new" | null>(null);
  // Where focus goes back when the form in place closes: the button that opened it.
  const opener = useRef<HTMLElement | null>(null);
  const startEditing = (next: AgentTest | "new") => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditing(next);
  };
  const stopEditing = () => setEditing(null);
  // Once the list is back (and its buttons enabled again), focus goes back to the one that opened the form.
  // A toolbar button held while the form was open is drawn afresh when it is free again (it said why it
  // was held), so it is found again by its mark when the one that was pressed is gone.
  useEffect(() => {
    if (editing !== null || !opener.current) return;
    const back = opener.current;
    opener.current = null;
    const mark = back.getAttribute("data-opener");
    const again = back.isConnected ? back : mark ? document.querySelector<HTMLElement>(`[data-opener="${mark}"]`) : null;
    again?.focus();
  }, [editing]);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const changed = useTestsChanged(agent.id);
  const list = tests.data ?? [];

  const runAll = useMutation({
    mutationFn: async () => {
      const { data, error: refused } = await client.POST("/v1/agents/{agent_id}/tests/run", { params: { path: { agent_id: agent.id } }, body: {} });
      if (!data) throw refused;
      return data;
    },
    onMutate: () => setError(null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: resultsKey(agent.id) }),
    onError: (thrown) => setError(asErrorBody(thrown)),
  });
  const remove = async (test: AgentTest) => {
    setError(null);
    // The agent page takes the edit lock with the first write (slice C3b).
    if (ensureLock && !(await ensureLock())) return;
    const { error: refused, response } = await client.DELETE("/v1/agents/{agent_id}/tests/{test_id}", { params: { path: { agent_id: agent.id, test_id: test.id } } });
    if (!response.ok) setError(asErrorBody(refused));
    else await changed();
  };

  return (
    <section aria-labelledby={`${id}-tests`} className="grid gap-4 rounded-lg border border-border bg-surface p-4">
      <div className="grid gap-1">
        <h2 id={`${id}-tests`} className="text-base font-semibold">
          {t("agents.tests.title")}
        </h2>
        <p className="text-sm text-fg-muted">{t("agents.tests.intro")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("agents.tests.actions")}>
        {canRun && testInChat && (
          <Button data-opener="test" onClick={() => testInChat("", false)} disabledReason={editing !== null ? t("agent_feedback.finish_editing") : undefined}>
            <FlaskConical aria-hidden />
            {t("agents.tests.test")}
          </Button>
        )}
        {canRun && list.length > 0 && (
          <Button
            variant="secondary"
            onClick={() => runAll.mutate()}
            busy={runAll.isPending}
            busyLabel={t("ds.busy.testing")}
            disabledReason={editing !== null ? t("agent_feedback.finish_editing") : undefined}
          >
            <ListChecks aria-hidden />
            {t("agents.tests.run_tests")}
          </Button>
        )}
        {canWrite && (
          <Button data-opener="new-test" variant="secondary" onClick={() => startEditing("new")} disabledReason={editing !== null ? t("agent_feedback.finish_editing") : undefined}>
            <Plus aria-hidden />
            {t("agents.tests.new_test")}
          </Button>
        )}
      </div>
      {tests.isError && <ApiErrorMessage error={asErrorBody(tests.error)} />}
      {results.isError && <ApiErrorMessage error={asErrorBody(results.error)} />}
      {error && <ApiErrorMessage error={error} />}
      {editing && <TestEditor agentId={agent.id} test={editing === "new" ? null : editing} onClose={stopEditing} onSaved={changed} ensureLock={ensureLock} />}
      {!editing && tests.isSuccess && list.length === 0 && <p className="text-sm text-fg-muted">{t("agents.tests.empty")}</p>}
      {!editing && list.length > 0 && (
        <ul className="grid gap-3" aria-label={t("agents.tests.saved")}>
          {list.map((test) => (
            <TestRow
              key={test.id}
              test={test}
              result={latest.get(test.id)}
              stale={stale.has(test.id)}
              canWrite={canWrite}
              onEdit={() => startEditing(test)}
              onDelete={() => void remove(test)}
              onRun={canRun && testInChat ? (message) => testInChat(message, true) : undefined}
            />
          ))}
        </ul>
      )}
      {!canWrite && agent.state === "draft" && <p className="text-sm text-fg-muted">{t("agents.tests.edit_to_change")}</p>}
    </section>
  );
}

function ResultBadge({ result, stale }: { result: AgentTestResult | undefined; stale: boolean }) {
  const t = useT();
  if (!result) return <Badge>{stale ? t("agents.tests.not_run_at_revision") : t("agents.tests.not_run")}</Badge>;
  if (result.status === "pending")
    return (
      // Under way: the activity chip (a turning loader; a dashed circle under reduced motion).
      <Badge tone="activity">{t("agents.tests.result_pending")}</Badge>
    );
  return result.status === "passed" ? (
    <Badge tone="ok" icon={CheckCircle2}>
      {t("agents.tests.result_passed")}
    </Badge>
  ) : (
    <Badge tone="danger" icon={XCircle}>
      {t("agents.tests.result_failed")}
    </Badge>
  );
}

function TestRow({
  test,
  result,
  stale,
  canWrite,
  onEdit,
  onDelete,
  onRun,
}: {
  test: AgentTest;
  result: AgentTestResult | undefined;
  stale: boolean;
  canWrite: boolean;
  onEdit(): void;
  onDelete(): void;
  /** Runs this test's message in Chat, on the draft. */
  onRun?: (message: string) => void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const message = messageOf(test.input);
  const failed = result?.status === "failed" ? result.details.filter((d) => !d.passed) : [];
  return (
    <li className="grid gap-2 rounded-md border border-border p-3 text-sm" data-testid="saved-test">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 break-words font-medium">{test.name}</span>
        <span data-testid="test-result">
          <ResultBadge result={result} stale={stale} />
        </span>
        {onRun && message !== null && (
          <Button variant="ghost" size="sm" aria-label={t("agents.tests.run_in_chat_named", { name: test.name })} onClick={() => onRun(message)}>
            <Play aria-hidden />
            {t("agents.tests.run_in_chat")}
          </Button>
        )}
        {canWrite && (
          <>
            <Button variant="ghost" size="sm" aria-label={t("agents.tests.edit_named", { name: test.name })} onClick={onEdit}>
              <Pencil aria-hidden />
            </Button>
            <Button variant="ghost" size="sm" aria-label={t("agents.tests.delete_named", { name: test.name })} onClick={onDelete}>
              <Trash2 aria-hidden />
            </Button>
          </>
        )}
      </div>
      <p className="whitespace-pre-wrap break-words text-fg-muted">{message ?? JSON.stringify(test.input)}</p>
      <ul className="flex flex-wrap gap-2" aria-label={t("agents.tests.assertions_of", { name: test.name })}>
        {test.assertions.map((a, i) => (
          <li key={i}>
            {a.type === "reviewer_judges" ? (
              <Badge>{t("agents.tests.kind_reviewer_judges_unavailable")}</Badge>
            ) : (
              <span className="rounded-full border border-border px-2 py-0.5 text-xs">{t(`agents.tests.kind_${a.type}`)}</span>
            )}
          </li>
        ))}
      </ul>
      {failed.length > 0 && (
        <ul className="grid gap-1 text-danger" aria-label={t("agents.tests.why_failed", { name: test.name })}>
          {failed.map((d) => (
            <li key={d.index}>
              {t("agents.tests.assertion_n", { n: d.index + 1 })}{" "}
              {d.reason_key && i18n.exists(d.reason_key) ? t(d.reason_key) : t("agents.tests.reason_unknown")}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * New test, or an existing one edited: its name, its message and its assertions. A form in place in the
 * Tests section, not a dialog (decision 20): what the agent does stays in view beside it. Its heading
 * takes focus when it opens.
 */
function TestEditor({
  agentId,
  test,
  onClose,
  onSaved,
  ensureLock,
}: {
  agentId: string;
  test: AgentTest | null;
  onClose(): void;
  onSaved(): Promise<void>;
  ensureLock?: () => Promise<boolean>;
}) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [name, setName] = useState(test?.name ?? "");
  const originalMessage = test ? messageOf(test.input) : "";
  const [message, setMessage] = useState(originalMessage ?? "");
  const [drafts, setDrafts] = useState<AssertionDraft[]>(test ? test.assertions.map(draftOf) : [blankDraft()]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  // Only `input.message` is edited here: every other key of the input is kept as it is, and an input
  // with no message at all is left untouched.
  const editsMessage = test === null || originalMessage !== null;
  const problems = assertionProblems(drafts);
  const invalid = (editsMessage && message.trim() === "") || drafts.length === 0 || problems.some((p) => p !== null);

  const save = async () => {
    setTried(true);
    if (invalid) return;
    setBusy(true);
    setError(null);
    try {
      if (ensureLock && !(await ensureLock())) return;
      const assertions = assertionsOf(drafts);
      const label = name.trim() === "" ? null : name.trim();
      const { data, error: refused } = test
        ? await client.PATCH("/v1/agents/{agent_id}/tests/{test_id}", {
            params: { path: { agent_id: agentId, test_id: test.id } },
            body: { name: label, assertions, ...(editsMessage && message !== originalMessage ? { input: { ...test.input, message } } : {}) },
          })
        : await client.POST("/v1/agents/{agent_id}/tests", { params: { path: { agent_id: agentId } }, body: { name: label, input: { message }, assertions } });
      if (!data) throw refused;
      await onSaved();
      onClose();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`} className="grid gap-3 rounded-md border border-border p-3" data-testid="test-editor">
      <div className="grid gap-1">
        <h3 id={`${id}-title`} ref={heading} tabIndex={-1} className="text-sm font-semibold outline-none">
          {test ? t("agents.tests.edit_title") : t("agents.tests.new_title")}
        </h3>
        <p id={`${id}-body`} className="text-sm text-fg-muted">
          {t("agents.tests.editor_body")}
        </p>
      </div>
      <Form
        aria-labelledby={`${id}-title`}
        onKeyDown={(e) => {
          // Esc leaves the form as Cancel does, unless a popover inside it (a select) takes it first.
          if (e.key === "Escape" && !e.defaultPrevented && !busy) {
            // Handled here, so the panel around it stays open (LAYOUT.md: an inner layer took Esc).
            e.preventDefault();
            onClose();
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
          <Field label={t("agents.tests.name")} description={t("agents.tests.name_hint")}>
            {(p) => <Input {...p} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />}
          </Field>
          {editsMessage ? (
            <Field label={t("agents.tests.message")} error={tried && message.trim() === "" ? t("agents.tests.message_required") : undefined}>
              {(p) => <Textarea {...p} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />}
            </Field>
          ) : (
            <p className="text-sm text-fg-muted">{t("agents.tests.input_kept")}</p>
          )}
          <AssertionEditor drafts={drafts} onChange={setDrafts} showProblems={tried} />
          {tried && drafts.length === 0 && <p className="text-sm text-danger">{t("agents.tests.problem_none")}</p>}
          {error && <ApiErrorMessage error={error} />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("ds.cancel")}
          </Button>
          <Button type="submit" busy={busy} busyLabel={t("ds.busy.saving")}>
            {t("agents.tests.save")}
          </Button>
        </div>
      </Form>
    </section>
  );
}
