// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow's own settings** (oaf-ui#59): the hosts its steps may fetch from, the workflow to run
 * when a run fails, a time limit for one run, whether a run keeps only its summary, and the variables
 * every step can read — `WorkflowSettings`, which `updateWorkflowDraft` takes whole under `settings`.
 *
 * - **Saved field by field on the workflow page** (`autosave`, oaf-ui#114 decision 23): a text field when it
 *   loses the focus, a choice when it changes; a field with a problem is not sent (the others still are)
 *   and says why under it. There is no Save button then.
 * - **Elsewhere, saved on Save, not as you type.** A settings field is not a drag on the canvas: a half-typed
 *   host list or a half-typed JSON object is not something to send. What cannot be saved yet is said
 *   under the field it is about (`workflowSettings.ts`) and Save stays off.
 * - **The save is the draft's save.** It goes through the editor's `sync`: the pending graph save
 *   first (so the revision named in `If-Match` is the one on screen), then `PATCH {settings}`, then
 *   the workflow is read again so the next graph save and the viewers' poll name the new revision.
 *   `settings` replaces the field whole, so `runner_labels` (oaf-ui#25) is carried through untouched.
 * - **Read-only shows the same values**, unchanged, with no Save: a published workflow, or somebody
 *   else's lock. The panel edits the **draft**, so on a published workflow these are the next
 *   version's settings and go live when it is published.
 *
 * The error workflow is chosen from the workflows this person can see, never typed as an id; this one
 * is not offered (a workflow cannot be its own error handler). An id already set that is not in that
 * list is kept as a choice, so opening the panel never silently clears it.
 */
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, LoaderCircle, Save } from "lucide-react";
import { useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, useFormErrors } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workflowSettings.json";
import type { DraftSync } from "./samples";
import { SELECT_CLASS } from "./selectClass";
import { revisionTag, type Workflow, type WorkflowSummary } from "./workflows";
import {
  changedSettings,
  checkSettingsDraft,
  draftOf,
  MAX_RUN_TIME,
  settingsFrom,
  settingsKey,
  type SettingsDraft,
  type SettingsField,
  type SettingsProblem,
  type WorkflowSettings,
} from "./workflowSettings";

// The settings words load with the editor, not with the first page.
addCatalogue(words);

/** `listWorkflows` pages are at most 200 (the kernel's page bound). */
const CHOICES_PAGE = 200;

/**
 * Every workflow this person can see, for the error-workflow choice. Read read-only too, so a
 * workflow already named shows its name rather than its id.
 */
function useWorkflowChoices() {
  const client = useApi();
  return useQuery({
    // Its own key, not under `workflows`: the editor invalidates that on every save of the draft.
    queryKey: ["error-workflow-choices"],
    staleTime: 60_000,
    queryFn: async (): Promise<WorkflowSummary[]> => {
      const out: WorkflowSummary[] = [];
      let cursor: string | undefined;
      // Bounded, as `listAllNodeKinds` is: fifty pages of two hundred is far past any workspace.
      for (let page = 0; page < 50; page++) {
        const { data, error } = await client.GET("/v1/workflows", { params: { query: { limit: CHOICES_PAGE, cursor } } });
        if (!data) throw error;
        out.push(...data.items);
        if (!data.next_cursor) return out;
        cursor = data.next_cursor;
      }
      return out;
    },
  });
}

export function WorkflowSettingsPanel({
  workflow,
  editable,
  sync,
  autosave = false,
  readOnlyNote,
}: {
  workflow: Pick<Workflow, "id" | "settings">;
  editable: boolean;
  sync: DraftSync;
  autosave?: boolean;
  /** What a read-only panel says about why, instead of the draft's own line (a published version's settings, WF-6). */
  readOnlyNote?: string;
}) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const settings: WorkflowSettings = workflow.settings;
  const [seen, setSeen] = useState(() => settingsKey(settings));
  const [draft, setDraft] = useState<SettingsDraft>(() => draftOf(settings));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  // The settings the last save returned, so the confirmation survives the read-back that follows it:
  // that read changes the settings on this screen, which is the save landing, not a change to drop.
  const [savedAs, setSavedAs] = useState<string | null>(null);
  // The settings changed away from this panel (its own save, or the lock holder's while viewing):
  // the fields read them again. An unchanged read leaves what is being typed alone.
  const now = settingsKey(settings);
  if (seen !== now) {
    setSeen(now);
    setDraft(draftOf(settings));
  }
  // Held until the read-back lands: it replaces the fields, and would drop anything typed meanwhile.
  const locked = !editable || busy;
  const saved = savedAs !== null && savedAs === now;
  const choices = useWorkflowChoices();
  const problems = checkSettingsDraft(draft);
  const problemOf = (field: SettingsField) => problems.find((p) => p.field === field);
  const set = (patch: Partial<SettingsDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setSavedAs(null);
    setError(null);
  };

  const save = async (next: SettingsDraft = draft) => {
    if (checkSettingsDraft(next).length > 0) return;
    setBusy(true);
    setError(null);
    setSavedAs(null);
    try {
      const revision = await sync.flush();
      // `null`: the pending graph save was refused, and its own status says why. Nothing follows it.
      if (revision === null) return;
      const { data, error: refused } = await client.PATCH("/v1/workflows/{workflow_id}", {
        params: { path: { workflow_id: workflow.id }, header: { "if-match": revisionTag(revision) } },
        body: { settings: settingsFrom(settings, next) },
      });
      if (!data) {
        setError(asErrorBody(refused));
        return;
      }
      setSavedAs(settingsKey(data.settings));
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      await sync.refresh().catch(() => undefined);
      setBusy(false);
    }
  };

  /**
   * Autosave: what is on screen, less any field with a problem (that one keeps its saved value), when it
   * differs from what is saved. `patch` is a choice just made, not yet in `draft`.
   */
  const commit = (patch: Partial<SettingsDraft> = {}) => {
    if (!autosave || !editable) return;
    const shown = { ...draft, ...patch };
    const stored = draftOf(settings);
    const bad = new Set(checkSettingsDraft(shown).map((p) => p.field));
    const next: SettingsDraft = { ...shown };
    for (const field of bad) (next as unknown as Record<string, unknown>)[field] = stored[field];
    if (changedSettings(settings, next)) void save(next);
  };
  const choose = (patch: Partial<SettingsDraft>) => {
    set(patch);
    commit(patch);
  };

  const problemText = (problem: SettingsProblem | undefined) =>
    problem === undefined ? undefined : t(`workflows.settings.${problem.reason}`, { host: problem.host ?? "", min: MAX_RUN_TIME.minimum, max: MAX_RUN_TIME.maximum });
  // Validation B: nothing said while typing. With Save, every problem on the press (a summary for two or
  // more), then again on leaving a marked field. With autosave there is no press: a field's problem is
  // said once it has been left, and goes away as soon as it is fixed.
  const form = useFormErrors<SettingsField>(() => ({
    allowed_hosts: problemText(problemOf("allowed_hosts")),
    vars: problemText(problemOf("vars")),
    max_run_time_s: problemText(problemOf("max_run_time_s")),
  }));
  const [left, setLeft] = useState<ReadonlySet<SettingsField>>(new Set());
  const errorOf = (field: SettingsField) => (autosave ? (left.has(field) ? problemText(problemOf(field)) : undefined) : form.errors[field]);
  const leave = (field: SettingsField) => {
    if (autosave) setLeft((s) => (s.has(field) ? s : new Set([...s, field])));
    else form.blur(field);
    commit();
  };
  const announce = autosave || form.announceFields;
  const others = (choices.data ?? []).filter((w) => w.id !== workflow.id);
  const current = draft.error_workflow_id;
  const unlisted = current !== "" && !others.some((w) => w.id === current);

  return (
    <section aria-labelledby={`${id}-title`} className="grid content-start gap-4 rounded-lg border border-border bg-surface p-4" data-testid="workflow-settings">
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("workflows.settings.title")}
      </h2>
      {!editable && <p className="text-sm text-fg-muted">{readOnlyNote ?? t("workflows.settings.read_only")}</p>}
      {!autosave && <ErrorSummary {...form.summary} />}
      {/* In the workflow page's panel (autosave) one column: two would not fit its width. */}
      <div className={autosave ? "grid gap-4" : "grid gap-4 lg:grid-cols-2"}>
        <Field
          label={t("workflows.settings.allowed_hosts")}
          description={t("workflows.settings.allowed_hosts_hint")}
          id={form.fieldId("allowed_hosts")}
          error={errorOf("allowed_hosts")}
          announceError={announce}
        >
          {(p) => (
            <Textarea {...p} rows={4} className="font-mono" value={draft.allowed_hosts} readOnly={locked} onChange={(e) => set({ allowed_hosts: e.target.value })} onBlur={() => leave("allowed_hosts")} />
          )}
        </Field>
        <Field label={t("workflows.settings.vars")} description={t("workflows.settings.vars_hint")} id={form.fieldId("vars")} error={errorOf("vars")} announceError={announce}>
          {(p) => <Textarea {...p} rows={4} className="font-mono" value={draft.vars} readOnly={locked} onChange={(e) => set({ vars: e.target.value })} onBlur={() => leave("vars")} />}
        </Field>
        <Field label={t("workflows.settings.error_workflow")} description={t("workflows.settings.error_workflow_hint")}>
          {(p) => (
            <select {...p} className={SELECT_CLASS} value={current} disabled={locked} onChange={(e) => choose({ error_workflow_id: e.target.value })}>
              <option value="">{t("workflows.settings.error_workflow_none")}</option>
              {/* An id the list does not carry (one this person cannot see) stays a choice. */}
              {unlisted && <option value={current}>{current}</option>}
              {others.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          label={t("workflows.settings.max_run_time")}
          description={t("workflows.settings.max_run_time_hint", { max: MAX_RUN_TIME.maximum })}
          id={form.fieldId("max_run_time_s")}
          error={errorOf("max_run_time_s")}
          announceError={announce}
        >
          {(p) => <Input {...p} inputMode="numeric" value={draft.max_run_time_s} readOnly={locked} onChange={(e) => set({ max_run_time_s: e.target.value })} onBlur={() => leave("max_run_time_s")} />}
        </Field>
      </div>
      <div className="grid gap-stack-sm">
        <label className="flex items-center gap-2 text-sm text-fg">
          <input type="checkbox" className="size-4 accent-accent" checked={draft.summary_only} disabled={locked} onChange={(e) => choose({ summary_only: e.target.checked })} />
          {t("workflows.settings.summary_only")}
        </label>
        <p className="text-sm text-fg-muted">{t("workflows.settings.summary_only_hint")}</p>
      </div>
      {error && <ApiErrorMessage error={error} />}
      {editable && autosave && (busy || saved) && (
        <p role="status" className={`inline-flex items-center gap-inline-xs text-sm ${busy ? "text-activity" : "text-success"}`} data-testid="settings-autosave" data-look={busy ? "saving" : "saved"}>
          {busy ? <LoaderCircle aria-hidden className="fb-spin size-4 shrink-0" /> : <DrawIcon icon={CircleCheck} className="size-4 shrink-0" />}
          <span className="text-fg">{busy ? t("workflows.settings.saving") : t("workflows.settings.saved")}</span>
        </p>
      )}
      {editable && !autosave && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => {
              if (form.submit()) void save();
            }}
            busy={busy}
            busyLabel={t("ds.busy.saving")}
            // A field with a problem counts as a change: the press says the problem rather than "nothing changed".
            disabledReason={problems.length === 0 && !changedSettings(settings, draft) ? t("ds.disabled.nothing_changed") : undefined}
          >
            <Save aria-hidden />
            {t("workflows.settings.save")}
          </Button>
          {saved && (
            <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-fg" data-look="saved">
              <DrawIcon icon={CircleCheck} className="size-4 shrink-0 text-success" />
              {t("workflows.settings.saved")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
