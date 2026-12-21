// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Configuration → Input and Output** (OpenAgenticFramework#601): what the agent is given, what its
 * answer looks like, and examples of it. Both are written with the same field editor
 * (`SchemaFieldsEditor`).
 *
 * - **Input** is the agent's `input_schema` (#593): the fields the Run form asks for, each with an
 *   optional default. The Run form starts from the defaults, and the platform fills in a field that a
 *   run arrives without (an empty Run, a schedule, a webhook) before it checks the input (M06
 *   *Amendments (2026-11-28, OpenAgenticFramework#601)*). "No input" is no schema: the agent runs with
 *   none.
 *
 * - **Free text or Structured.** Free text is no `output_schema`: the answer is text under `answer`.
 *   Structured writes `output_schema` from a field list (`SchemaFieldsEditor`), with JSON for people who
 *   want the raw schema; the answer is then JSON under `data`, checked against it.
 * - **Examples** are input → expected output pairs (`examples`), which go into the agent's prompt.
 *   For a structured agent an example's output can be filled in by field, with the same form the Run
 *   dialog builds from a declared input (`SchemaForm`, #593).
 * - **The model is checked up front.** An output schema is met by the model's native structured output
 *   or by a forced tool call (M06 section 3), so a model whose catalogue entry has neither is said
 *   here, before publish refuses it (`agent.model_lacks_capability`). A model the catalogue does not
 *   list, or lists without capabilities, is not warned about: nothing is known about it.
 *
 * Whether it is Structured is read from the values, not held here: a schema, or something being typed
 * that is not a schema yet (`outputValid` false). So a save, a reload or a lost lock cannot leave the
 * choice saying one thing and the draft another.
 *
 * Loaded lazily from `ConfigurationTab`: the editor is only needed once an agent page is open.
 */
import { Plus, TriangleAlert, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { SchemaFieldsEditor } from "../../ds/patterns/SchemaFieldsEditor";
import { SchemaForm } from "../../ds/patterns/SchemaForm";
import { fieldsOf, initialValues, readValues, type FieldProblem, type FieldValues, type JsonSchema } from "../../ds/patterns/schemaFormModel";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/agentIo.json";
import { useQuery } from "@tanstack/react-query";
import { walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import { EXAMPLE_MAX, MAX_EXAMPLES, type DraftExample, type DraftValues } from "./draft";
import type { ProfileTabProps } from "./profile";

// These sections' words load with them, not with the first page (`i18n/lazy.ts`).
addCatalogue(words);

type Props = Pick<ProfileTabProps, "agent" | "values" | "setValues" | "editable">;

/** Whether the values say Structured: a schema, or one being written. */
export function isStructured(values: Pick<DraftValues, "outputSchema" | "outputValid">): boolean {
  return values.outputSchema !== null || !values.outputValid;
}

/** Both sections, in reading order: what goes in, then what comes out. Loaded as one chunk. */
export default function InputAndOutput(props: Props) {
  return (
    <>
      <InputSection {...props} />
      <OutputSection {...props} />
    </>
  );
}

export function InputSection({ agent, values, setValues, editable }: Props) {
  const t = useT();
  const id = useId();
  const declared = values.inputSchema !== null || !values.inputValid;
  // The last schema written, so No input and back does not throw the fields away.
  const [remembered, setRemembered] = useState<JsonSchema | null>(values.inputSchema);
  const choose = (next: "none" | "fields") => {
    if (next === "none") setValues((v) => ({ ...v, inputSchema: null, inputValid: true }));
    else setValues((v) => ({ ...v, inputSchema: remembered, inputValid: remembered !== null }));
  };
  return (
    <section aria-labelledby={`${id}-title`} data-testid="agent-input" className="grid gap-4 rounded-lg border border-border bg-surface p-4">
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="text-base font-semibold">
          {t("agents.input.title")}
        </h2>
      </div>
      <fieldset className="grid gap-2">
        <legend className="sr-only">{t("agents.input.title")}</legend>
        {(["none", "fields"] as const).map((choice) => (
          <label key={choice} className="flex items-start gap-2 text-sm text-fg">
            <input
              type="radio"
              name={`${id}-format`}
              className="mt-0.5 size-4 accent-accent"
              checked={choice === "fields" ? declared : !declared}
              disabled={!editable}
              onChange={() => choose(choice)}
            />
            <span className="grid gap-stack-xs">
              <span className="font-medium">{t(`agents.input.${choice}`)}</span>
              <span className="text-fg-muted">{t(`agents.input.${choice}_hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {declared && (
        <SchemaFieldsEditor
          key={editable ? "editing" : `rev-${agent.revision}`}
          schema={values.inputSchema ?? remembered}
          label={t("agents.input.fields")}
          disabled={!editable}
          withDefaults
          onChange={(schema, valid) => {
            if (schema) setRemembered(schema);
            setValues((v) => ({ ...v, inputSchema: schema, inputValid: valid }));
          }}
        />
      )}
    </section>
  );
}

export function OutputSection({ agent, values, setValues, editable }: Props) {
  const t = useT();
  const id = useId();
  const structured = isStructured(values);
  // The last schema written, so Free text and back does not throw the fields away.
  const [remembered, setRemembered] = useState<JsonSchema | null>(values.outputSchema);

  const choose = (next: "text" | "structured") => {
    if (next === "text") setValues((v) => ({ ...v, outputSchema: null, outputValid: true }));
    else setValues((v) => ({ ...v, outputSchema: remembered, outputValid: remembered !== null }));
  };

  return (
    <section aria-labelledby={`${id}-title`} data-testid="agent-output" className="grid gap-4 rounded-lg border border-border bg-surface p-4">
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="text-base font-semibold">
          {t("agents.output.title")}
        </h2>
      </div>
      <fieldset className="grid gap-2">
        <legend className="sr-only">{t("agents.output.title")}</legend>
        {(["text", "structured"] as const).map((choice) => (
          <label key={choice} className="flex items-start gap-2 text-sm text-fg">
            <input
              type="radio"
              name={`${id}-format`}
              className="mt-0.5 size-4 accent-accent"
              checked={choice === "structured" ? structured : !structured}
              disabled={!editable}
              onChange={() => choose(choice)}
            />
            <span className="grid gap-stack-xs">
              <span className="font-medium">{t(`agents.output.${choice}`)}</span>
              <span className="text-fg-muted">{t(`agents.output.${choice}_hint`)}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {structured && <ModelCheck model={values.model} />}
      {structured && (
        <SchemaFieldsEditor
          // A new editor whenever the values are replaced from outside (a save, a reload), so its rows
          // never show a schema the draft no longer has; while editing, the rows are the person's.
          key={editable ? "editing" : `rev-${agent.revision}`}
          schema={values.outputSchema ?? remembered}
          label={t("agents.output.fields")}
          disabled={!editable}
          onChange={(schema, valid) => {
            if (schema) setRemembered(schema);
            setValues((v) => ({ ...v, outputSchema: schema, outputValid: valid }));
          }}
        />
      )}

      <Examples values={values} setValues={setValues} editable={editable} schema={structured ? values.outputSchema : null} />
    </section>
  );
}

/**
 * The draft's model as the workspace catalogue describes it (`listModels`, which carries each
 * model's capabilities). Unknown (not listed, no capabilities, or the read refused) is no warning.
 */
function ModelCheck({ model }: { model: DraftValues["model"] }) {
  const t = useT();
  const client = useApi();
  const catalogue = useQuery({
    queryKey: ["models", "catalogue"],
    enabled: model !== null,
    staleTime: 60_000,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/models", { params: { query: { limit: 200, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
  const info = model ? catalogue.data?.find((m) => m.provider_id === model.provider_id && m.model_name === model.model_name) : undefined;
  const capabilities = info?.capabilities;
  if (!info || !capabilities || capabilities.tools || capabilities.structured_output_native) return null;
  return (
    <p role="status" data-testid="output-model-warning" className="inline-flex items-start gap-inline-sm rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-fg">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      {t("agents.output.model_lacks_capability", { model: info.model_name })}
    </p>
  );
}

function Examples({ values, setValues, editable, schema }: Pick<Props, "values" | "setValues" | "editable"> & { schema: JsonSchema | null }) {
  const t = useT();
  const id = useId();
  const set = (examples: DraftExample[]) => setValues((v) => ({ ...v, examples }));
  const at = (i: number, patch: Partial<DraftExample>) => set(values.examples.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <h3 id={`${id}-examples`} className="text-sm font-semibold">
          {t("agents.output.examples")}
        </h3>
        <p className="text-sm text-fg-muted">{t("agents.output.examples_hint")}</p>
      </div>
      {values.examples.length > 0 && (
        <ol aria-labelledby={`${id}-examples`} className="grid gap-3">
          {values.examples.map((example, i) => (
            <li key={i} data-example={i + 1} className="grid gap-2 rounded-md border border-border p-3">
              <Field label={t("agents.output.example_input", { n: i + 1 })} error={example.input.trim() === "" ? t("agents.output.example_missing") : undefined}>
                {(control) => (
                  <Textarea {...control} rows={2} maxLength={EXAMPLE_MAX} value={example.input} readOnly={!editable} onChange={(e) => at(i, { input: e.target.value })} />
                )}
              </Field>
              <Field
                label={t("agents.output.example_output", { n: i + 1 })}
                description={schema ? t("ds.schema_form.json_hint") : undefined}
                error={example.output.trim() === "" ? t("agents.output.example_missing") : undefined}
              >
                {(control) => (
                  <Textarea
                    {...control}
                    rows={schema ? 4 : 2}
                    maxLength={EXAMPLE_MAX}
                    className={schema ? "font-mono" : undefined}
                    value={example.output}
                    readOnly={!editable}
                    onChange={(e) => at(i, { output: e.target.value })}
                  />
                )}
              </Field>
              {schema && editable && <ByField schema={schema} n={i + 1} onValue={(output) => at(i, { output })} />}
              {editable && (
                <Button variant="ghost" size="sm" className="w-fit" onClick={() => set(values.examples.filter((_, j) => j !== i))}>
                  <Trash2 aria-hidden />
                  {t("agents.output.remove_example", { n: i + 1 })}
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
      {editable && (
        <Button
          variant="secondary"
          size="sm"
          className="w-fit"
          disabled={values.examples.length >= MAX_EXAMPLES}
          onClick={() => set([...values.examples, { input: "", output: "" }])}
        >
          <Plus aria-hidden />
          {t("agents.output.add_example")}
        </Button>
      )}
    </div>
  );
}

/** An example's output filled in through the output schema's own form, written as its JSON. */
function ByField({ schema, n, onValue }: { schema: JsonSchema; n: number; onValue(output: string): void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const fields = fieldsOf(schema);
  const [typed, setTyped] = useState<FieldValues>(() => initialValues(fields, schema));
  const [problems, setProblems] = useState<Partial<Record<string, FieldProblem>>>({});
  if (fields.length === 0) return null;
  if (!open)
    return (
      <Button variant="ghost" size="sm" className="w-fit" onClick={() => setOpen(true)}>
        {t("agents.output.by_field", { n })}
      </Button>
    );
  return (
    <div className="grid gap-2 rounded-md border border-dashed border-border-strong p-3">
      <SchemaForm
        fields={fields}
        values={typed}
        problems={problems}
        onChange={(next) => {
          setTyped(next);
          // Written only while every field reads: a half-filled form must not become an example
          // whose output silently lacks a required field or a number that was not one.
          const read = readValues(fields, next);
          setProblems(read.problems);
          // A form that stops reading clears the output, so the save gate holds it rather than
          // keeping the last complete value the form no longer shows.
          onValue(Object.keys(read.problems).length === 0 ? JSON.stringify(read.value, null, 2) : "");
        }}
      />
    </div>
  );
}
