// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A form's answer** (M09 section 9, `human.form`; phase 4 Task 7d): the fields of a `form` pending
 * action, read from its `form_schema` (JSON Schema, written by the workflow's form node), and
 * `submitPendingActionForm` with the values and an optional comment.
 *
 * **Checked before it is sent.** Every value is checked against the schema with the same client-side
 * check the workflow editor uses (`checkValue`), and nothing is sent while a field has a problem: the
 * problem is shown under its field, and the first one is focused. The service still checks the
 * submission against the node's schema (`pending_action.form_invalid`), and that refusal is shown by
 * its key; this check only saves the person a round trip with an answer that cannot pass.
 *
 * Each top-level property becomes one field (`fieldsOf`): text, a long text box, a whole number, a
 * yes/no box, a choice, or JSON for anything else. Its label is the property's `title` (the form
 * author's own words), else its name. An emptied field is left out of the values, so a required one
 * is reported missing rather than sent as `""`.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { asErrorBody, isApiErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, FieldError, Form } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { AnswerError } from "../shared/AnswerError";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { checkValue, type SchemaProblem } from "../m08/schemaCheck";
import { fieldsOf, parseInteger, parseJson, type FieldSpec } from "../m08/settingsForm";
import type { PendingAction } from "./PendingActions";

addCatalogue(runsScreenWords);
addCatalogue(workflowsScreenWords);

type Schema = Record<string, unknown>;
/** What a field holds while it is edited: text for every kind but the yes/no box. */
type Draft = Record<string, string | boolean>;

/** The values a draft stands for, and the fields whose text could not be read at all. */
export function valuesOf(fields: FieldSpec[], draft: Draft): { values: Record<string, unknown>; unreadable: Map<string, string> } {
  const values: Record<string, unknown> = {};
  const unreadable = new Map<string, string>();
  for (const field of fields) {
    const raw = draft[field.name];
    if (field.kind === "boolean") {
      if (raw !== undefined) values[field.name] = raw === true;
      continue;
    }
    const text = typeof raw === "string" ? raw : "";
    if (field.kind === "integer") {
      // Bounds are the schema check's to report, with its own words; only the shape is read here.
      const n = parseInteger(text, {});
      if (n === null) unreadable.set(field.name, "runs.form.not_whole_number");
      else if (n !== undefined) values[field.name] = n;
    } else if (field.kind === "json") {
      const parsed = parseJson(text);
      if (parsed === null) unreadable.set(field.name, "runs.form.json_invalid");
      else if (parsed !== undefined) values[field.name] = parsed.value;
    } else if (text !== "" || (field.required && field.kind !== "enum")) {
      // Empty text is a value: a required text field is sent as "" and the schema (`minLength`)
      // decides whether that is enough. Only an optional one left empty is absent. A choice nobody
      // made has no value to send, so it stays absent and a required one is reported missing.
      values[field.name] = text;
    }
  }
  return { values, unreadable };
}

/** Each field's first problem, in the reader's words; `""` for problems that belong to no field. */
export function problemsByField(fields: FieldSpec[], problems: SchemaProblem[], t: Translate): Map<string, string> {
  const out = new Map<string, string>();
  const names = new Set(fields.map((f) => f.name));
  for (const problem of problems) {
    let field = "";
    let text: string;
    if (problem.keyword === "required" && typeof problem.params.name === "string" && problem.path === "") {
      field = problem.params.name;
      text = t("runs.form.required");
    } else {
      const top = /^\/([^/]+)/.exec(problem.path)?.[1]?.replace(/~1/g, "/").replace(/~0/g, "~");
      if (top !== undefined && names.has(top)) field = top;
      const params = { ...problem.params };
      if (problem.keyword === "type" && typeof params.expected === "string") {
        params.expected = params.expected
          .split(", ")
          .map((type) => t(`workflows.panel.schema.types.${type}`))
          .reduce((a, b) => t("workflows.panel.schema.type_or", { a, b }));
      }
      const what = t(`workflows.panel.schema.${problem.keyword}`, params);
      text = "name" in problem.params ? what : t("workflows.panel.schema.problem", { subject: t("workflows.panel.schema.this_value"), problem: what });
    }
    if (!out.has(field)) out.set(field, text);
  }
  return out;
}

function labelOf(schema: Schema, name: string): string {
  const prop = ((schema.properties ?? {}) as Record<string, Schema>)[name];
  return typeof prop?.title === "string" && prop.title.trim() !== "" ? prop.title : name;
}

function helpOf(schema: Schema, name: string): string | undefined {
  const prop = ((schema.properties ?? {}) as Record<string, Schema>)[name];
  return typeof prop?.description === "string" && prop.description.trim() !== "" ? prop.description : undefined;
}

/**
 * The form and its Submit. `framed` (the pending action's own page) draws it as a section of its own;
 * unframed, it sits inside a run's card (`PendingActionInline`), under the card's own heading.
 */
export function FormAnswer({
  action,
  disabled,
  onAnswered,
  framed = true,
  level = 4,
}: {
  action: PendingAction;
  disabled: boolean;
  onAnswered(answered: PendingAction): void;
  framed?: boolean;
  /** The unframed title's level: one below the card's own heading. */
  level?: 3 | 4;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const formId = useId();
  const InnerTitle = level === 3 ? "h3" : "h4";
  const schema: Schema = action.form_schema ?? { type: "object" };
  const fields = fieldsOf(schema);
  const [draft, setDraft] = useState<Draft>({});
  const [comment, setComment] = useState("");
  const [problems, setProblems] = useState<Map<string, string>>(new Map());
  // Validation B (approved 8): with 2 or more problems at Send, a summary above the button lists them and
  // takes the focus; with one, focus goes to its field. The summary stays while problems are left.
  const [summaryOpen, setSummaryOpen] = useState(false);
  const fieldId = (name: string) => `${formId}-field-${fields.findIndex((f) => f.name === name)}`;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  /** The submit's answer was lost and the re-read failed too: nothing may be sent until it is known. */
  const [unknown, setUnknown] = useState(false);

  /**
   * After a submit whose answer did not arrive (or was "already answered"), the action is read again
   * **before** the form is usable: answered means it landed, so the done state is shown and nothing is
   * sent twice; still open means it did not, and the person may send again. M09 declares no
   * idempotency key for `submitPendingActionForm`, so this read is the only way to know.
   */
  const settle = async (cause: ApiErrorBody): Promise<void> => {
    try {
      const { data, error: refused } = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: action.id } } });
      if (!data) throw refused;
      if (data.status !== "open") {
        void queryClient.invalidateQueries({ queryKey: ["pending-actions"] });
        onAnswered(data);
        return;
      }
      setUnknown(false);
      setError(cause);
    } catch {
      setUnknown(true);
      setError(cause);
    }
  };

  const set = (name: string, value: string | boolean) => {
    setDraft((d) => ({ ...d, [name]: value }));
    setProblems((p) => {
      if (!p.has(name)) return p;
      const next = new Map(p);
      next.delete(name);
      return next;
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || disabled || unknown) return;
    setError(null);
    const { values, unreadable } = valuesOf(fields, draft);
    const found = problemsByField(fields, checkValue(schema, values), t);
    for (const [name, key] of unreadable) found.set(name, t(key));
    setProblems(found);
    const inFields = fields.filter((f) => found.has(f.name)).length;
    setSummaryOpen(inFields >= 2);
    if (found.size > 0) {
      if (inFields >= 2) {
        // After the summary is drawn: it is the alert, and the focus lands on it.
        setTimeout(() => document.getElementById(`${formId}-summary`)?.focus(), 0);
        return;
      }
      // The field with the problem gets the focus, so a keyboard user lands where the fix is.
      const first = fields.find((f) => found.has(f.name));
      if (first) formRef.current?.querySelector<HTMLElement>(`[data-form-field="${CSS.escape(first.name)}"]`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const { data, error: refused } = await client.POST("/v1/pending-actions/{action_id}/submit", {
        params: { path: { action_id: action.id } },
        body: { values, comment: comment.trim() === "" ? null : comment },
      });
      if (!data) throw refused;
      void queryClient.invalidateQueries({ queryKey: ["pending-actions"] });
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      onAnswered(data);
    } catch (thrown) {
      const body = asErrorBody(thrown);
      // A refusal the service gave is an answer; a lost one (or a "someone already answered") is not.
      if (!isApiErrorBody(thrown) || body.error.code === "pending_action.already_answered") await settle(body);
      else setError(body);
    } finally {
      setBusy(false);
    }
  };

  const recheck = async () => {
    setBusy(true);
    await settle(error ?? asErrorBody(null));
    setBusy(false);
  };

  const general = problems.get("");
  // Each item: the field's own label, then its problem, as the field shows it.
  const summary = summaryOpen
    ? fields
        .filter((f) => problems.has(f.name))
        .map((f) => ({
          id: fieldId(f.name),
          message: (
            <>
              {labelOf(schema, f.name)}: {problems.get(f.name)}
            </>
          ),
        }))
    : [];
  // The summary is the one alert while it shows; otherwise each message is said as it appears.
  const summaryShown = summary.length >= 2;
  return (
    <section className={framed ? "grid gap-3 rounded-lg border border-border bg-surface p-4" : "grid gap-3"} aria-labelledby={`${formId}-title`}>
      {framed ? (
        <h2 id={`${formId}-title`} className="text-base font-semibold text-fg">
          {t("runs.form.title")}
        </h2>
      ) : (
        <InnerTitle id={`${formId}-title`} className="text-xs font-semibold text-fg">
          {t("runs.form.title")}
        </InnerTitle>
      )}
      <p className="text-sm text-fg-muted">{t("runs.form.intro")}</p>
      <Form ref={formRef} onSubmit={(e) => void submit(e)} aria-labelledby={`${formId}-title`}>
        {fields.map((field) => (
          <FormField
            key={field.name}
            id={fieldId(field.name)}
            field={field}
            label={labelOf(schema, field.name)}
            help={helpOf(schema, field.name)}
            value={draft[field.name]}
            problem={problems.get(field.name)}
            announce={!summaryShown}
            disabled={busy || disabled}
            onChange={(v) => set(field.name, v)}
          />
        ))}
        {fields.length === 0 && <p className="text-sm text-fg-muted">{t("runs.form.no_fields")}</p>}
        <Field label={t("runs.pending.comment_label")}>{(p) => <Textarea {...p} rows={2} value={comment} disabled={busy || disabled} onChange={(e) => setComment(e.target.value)} />}</Field>
        {general && <FieldError announce={!summaryShown}>{general}</FieldError>}
        <ErrorSummary id={`${formId}-summary`} open={summaryShown} errors={summary} />
        {problems.size > 0 && (
          <p role={summaryShown ? undefined : "alert"} className="text-sm text-danger" data-testid="form-problems">
            {t("runs.form.fix_first")}
          </p>
        )}
        {error && <AnswerError error={error} />}
        {unknown && (
          <div className="flex flex-wrap items-center gap-2" data-testid="form-unknown">
            <p className="text-sm text-fg">{t("runs.form.unknown")}</p>
            <Button variant="secondary" size="sm" busy={busy} busyLabel={t("ds.busy.checking")} onClick={() => void recheck()}>
              {t("runs.form.check_again")}
            </Button>
          </div>
        )}
        {/* Busy while the answer is on its way ("Sending" and its dots; focus stays on it, F-028). */}
        <Button type="submit" className="w-fit" disabled={disabled || unknown} busy={busy} busyLabel={t("ds.busy.sending")}>
          <Send aria-hidden />
          {t("runs.form.submit")}
        </Button>
      </Form>
    </section>
  );
}

function FormField({
  id,
  field,
  label,
  help,
  value,
  problem,
  announce,
  disabled,
  onChange,
}: {
  id: string;
  field: FieldSpec;
  label: string;
  help?: string;
  value: string | boolean | undefined;
  problem?: string;
  /** Say the problem as an alert when it appears (off while the summary says them all). */
  announce: boolean;
  disabled: boolean;
  onChange(value: string | boolean): void;
}) {
  const t = useT();
  const shown = field.required ? t("runs.form.required_label", { label }) : label;
  if (field.kind === "boolean") {
    const describedBy = [help ? `${id}-desc` : null, problem ? `${id}-err` : null].filter(Boolean).join(" ") || undefined;
    return (
      <div className="grid gap-stack-sm">
        <label className="flex items-center gap-2 text-sm font-medium text-fg">
          <input
            type="checkbox"
            id={id}
            data-form-field={field.name}
            className="size-4 accent-accent"
            checked={value === true}
            disabled={disabled}
            aria-describedby={describedBy}
            aria-invalid={problem ? true : undefined}
            onChange={(e) => onChange(e.target.checked)}
          />
          {shown}
        </label>
        {help && (
          <p id={`${id}-desc`} className="text-sm text-fg-muted">
            {help}
          </p>
        )}
        {problem && (
          <FieldError id={`${id}-err`} announce={announce}>
            {problem}
          </FieldError>
        )}
      </div>
    );
  }
  const text = typeof value === "string" ? value : "";
  return (
    <Field id={id} label={shown} description={help} error={problem} announceError={announce}>
      {(p) =>
        field.kind === "enum" ? (
          <Select value={text} onValueChange={onChange} disabled={disabled}>
            <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]} data-form-field={field.name} className="w-64">
              <SelectValue placeholder={t("runs.form.choose")} />
            </SelectTrigger>
            <SelectContent>
              {(field.options ?? []).map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : field.kind === "textarea" || field.kind === "json" ? (
          <Textarea {...p} data-form-field={field.name} rows={field.kind === "json" ? 4 : 3} className={field.kind === "json" ? "font-mono" : undefined} value={text} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <Input {...p} data-form-field={field.name} inputMode={field.kind === "integer" ? "numeric" : undefined} value={text} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
        )
      }
    </Field>
  );
}
