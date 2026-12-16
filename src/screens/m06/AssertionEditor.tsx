// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A saved test's assertions** (oaf-ui#18; design 6.8, the kernel's shared `TestCase`): exact
 * fields, contains, matches a schema, and a reviewer agent judges.
 *
 * - Exact fields and a schema are typed as JSON objects; each must parse to an object before the
 *   test can be saved (`assertionProblems`), so the service is never sent text it can only refuse.
 * - Contains is a path into the output (`answer`, or a dotted path), the text, and whether case
 *   matters.
 * - **A reviewer agent's judgement is unavailable for now**: reviewer runs do not exist yet, and the
 *   service fails such an assertion as `testformat.reviewer_unavailable`, never as a pass
 *   (oaf-api#491 ruling 8). So it cannot be added here, and one already on a test is shown with
 *   "Unavailable for now" and kept as it is unless removed.
 */
import { Plus, Trash2 } from "lucide-react";
import { useId } from "react";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import type { Assertion, AssertionKind } from "./agentTests";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";

addCatalogue(agentTestsWords);

/** One assertion as it is being edited: the JSON fields as typed, so a half-typed object is kept. */
export type AssertionDraft =
  | { type: "exact_fields"; fieldsText: string }
  | { type: "contains"; path: string; text: string; caseSensitive: boolean }
  | { type: "matches_schema"; schemaText: string }
  | { type: "reviewer_judges"; kept: Extract<Assertion, { type: "reviewer_judges" }> };

const KINDS: readonly AssertionKind[] = ["exact_fields", "contains", "matches_schema", "reviewer_judges"];

export function draftOf(assertion: Assertion): AssertionDraft {
  switch (assertion.type) {
    case "exact_fields":
      return { type: "exact_fields", fieldsText: JSON.stringify(assertion.fields, null, 2) };
    case "contains":
      return { type: "contains", path: assertion.path, text: assertion.text, caseSensitive: assertion.case_sensitive ?? false };
    case "matches_schema":
      return { type: "matches_schema", schemaText: JSON.stringify(assertion.schema, null, 2) };
    default:
      return { type: "reviewer_judges", kept: assertion };
  }
}

export function blankDraft(type: Exclude<AssertionKind, "reviewer_judges"> = "contains"): AssertionDraft {
  if (type === "exact_fields") return { type, fieldsText: "{\n  \n}" };
  if (type === "matches_schema") return { type, schemaText: '{\n  "type": "object"\n}' };
  return { type: "contains", path: "answer", text: "", caseSensitive: false };
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The problem with each draft as a catalogue key, or `null`; one entry per draft. */
export function assertionProblems(drafts: AssertionDraft[]): (string | null)[] {
  return drafts.map((d) => {
    if (d.type === "exact_fields") return parseObject(d.fieldsText) && Object.keys(parseObject(d.fieldsText)!).length > 0 ? null : "agents.tests.problem_fields";
    if (d.type === "matches_schema") return parseObject(d.schemaText) ? null : "agents.tests.problem_schema";
    if (d.type === "contains") return d.path.trim() === "" ? "agents.tests.problem_path" : d.text === "" ? "agents.tests.problem_text" : null;
    return null;
  });
}

/** The assertions to send. Only called once `assertionProblems` found none. */
export function assertionsOf(drafts: AssertionDraft[]): Assertion[] {
  return drafts.map((d) => {
    if (d.type === "exact_fields") return { type: "exact_fields", fields: parseObject(d.fieldsText)! };
    if (d.type === "matches_schema") return { type: "matches_schema", schema: parseObject(d.schemaText)! };
    if (d.type === "contains") return { type: "contains", path: d.path.trim(), text: d.text, case_sensitive: d.caseSensitive };
    return d.kept;
  });
}

export function AssertionEditor({
  drafts,
  onChange,
  showProblems,
}: {
  drafts: AssertionDraft[];
  onChange(drafts: AssertionDraft[]): void;
  showProblems: boolean;
}) {
  const t = useT();
  const id = useId();
  const problems = assertionProblems(drafts);
  const set = (i: number, next: AssertionDraft) => onChange(drafts.map((d, j) => (j === i ? next : d)));

  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-sm font-medium">{t("agents.tests.assertions")}</legend>
      {drafts.length === 0 && <p className="text-sm text-fg-muted">{t("agents.tests.no_assertions")}</p>}
      <ol className="grid gap-3" aria-label={t("agents.tests.assertions")}>
        {drafts.map((d, i) => {
          const problem = showProblems && problems[i] ? t(problems[i]!) : undefined;
          return (
            <li key={i} className="grid gap-3 rounded-md border border-border p-3" data-testid="assertion">
              <div className="flex flex-wrap items-end gap-3">
                {d.type === "reviewer_judges" ? (
                  <p className="flex flex-1 flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{t("agents.tests.kind_reviewer_judges")}</span>
                    <Badge>{t("agents.tests.unavailable")}</Badge>
                  </p>
                ) : (
                  <Field label={t("agents.tests.kind", { n: i + 1 })} className="min-w-48 flex-1">
                    {(p) => (
                      <Select value={d.type} onValueChange={(v) => set(i, blankDraft(v as Exclude<AssertionKind, "reviewer_judges">))}>
                        <SelectTrigger id={p.id}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {KINDS.map((kind) => (
                            <SelectItem key={kind} value={kind} disabled={kind === "reviewer_judges"}>
                              {kind === "reviewer_judges" ? t("agents.tests.kind_reviewer_unavailable") : t(`agents.tests.kind_${kind}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </Field>
                )}
                <Button variant="ghost" size="sm" aria-label={t("agents.tests.remove_assertion", { n: i + 1 })} onClick={() => onChange(drafts.filter((_, j) => j !== i))}>
                  <Trash2 aria-hidden />
                </Button>
              </div>
              {d.type === "exact_fields" && (
                <Field label={t("agents.tests.fields")} description={t("agents.tests.fields_hint")} error={problem}>
                  {(p) => <Textarea {...p} rows={4} className="font-mono text-xs" value={d.fieldsText} onChange={(e) => set(i, { ...d, fieldsText: e.target.value })} />}
                </Field>
              )}
              {d.type === "matches_schema" && (
                <Field label={t("agents.tests.schema")} description={t("agents.tests.schema_hint")} error={problem}>
                  {(p) => <Textarea {...p} rows={5} className="font-mono text-xs" value={d.schemaText} onChange={(e) => set(i, { ...d, schemaText: e.target.value })} />}
                </Field>
              )}
              {d.type === "contains" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t("agents.tests.path")} description={t("agents.tests.path_hint")} error={problems[i] === "agents.tests.problem_path" ? problem : undefined}>
                    {(p) => <Input {...p} className="font-mono text-xs" value={d.path} onChange={(e) => set(i, { ...d, path: e.target.value })} />}
                  </Field>
                  <Field label={t("agents.tests.text")} error={problems[i] === "agents.tests.problem_text" ? problem : undefined}>
                    {(p) => <Input {...p} value={d.text} onChange={(e) => set(i, { ...d, text: e.target.value })} />}
                  </Field>
                  <label className="inline-flex items-center gap-2 text-sm sm:col-span-2">
                    <input type="checkbox" className="size-4 accent-accent" checked={d.caseSensitive} onChange={(e) => set(i, { ...d, caseSensitive: e.target.checked })} />
                    {t("agents.tests.case_sensitive")}
                  </label>
                </div>
              )}
              {d.type === "reviewer_judges" && (
                <p className="text-sm text-fg-muted" id={`${id}-reviewer-${i}`}>
                  {t("agents.tests.reviewer_unavailable_body", { criteria: d.kept.criteria })}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      <Button variant="secondary" size="sm" className="w-fit" onClick={() => onChange([...drafts, blankDraft()])}>
        <Plus aria-hidden />
        {t("agents.tests.add_assertion")}
      </Button>
    </fieldset>
  );
}
