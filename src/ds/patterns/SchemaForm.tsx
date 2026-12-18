// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **SchemaForm**: the fields of a JSON Schema object, as a form (`schemaForm.ts` says which control
 * each property gets). Controlled: the caller holds the values and the problems, so it decides when a
 * submit is attempted and what is sent.
 *
 * A required field is marked in its label as well as by `aria-required`, so the mark is never the only
 * cue; a problem is shown under its field and announced with it (`Field`'s wiring).
 */
import { Field } from "../components/form";
import { Input, Textarea } from "../components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/select";
import { useT } from "../../i18n";
import { OTHER_INPUT, WHOLE_INPUT, type FieldProblem, type FieldValues, type SchemaField } from "./schemaFormModel";

export function SchemaForm(props: {
  fields: readonly SchemaField[];
  values: FieldValues;
  problems?: Partial<Record<string, FieldProblem>>;
  onChange(values: FieldValues): void;
  disabled?: boolean;
}) {
  const t = useT();
  const set = (name: string, value: string | boolean) => props.onChange({ ...props.values, [name]: value });
  return (
    <div className="grid gap-4">
      {props.fields.map((field) => {
        const problem = props.problems?.[field.name];
        const named =
          field.name === WHOLE_INPUT ? t("ds.schema_form.whole_input") : field.name === OTHER_INPUT ? t("ds.schema_form.other_input") : field.label;
        const label = field.required ? t("ds.schema_form.required_label", { label: named }) : named;
        const description = field.kind === "json" ? (field.description ?? t("ds.schema_form.json_hint")) : field.description;
        if (field.kind === "boolean") {
          return (
            <label key={field.name} className="flex items-start gap-2 text-sm text-fg">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-accent"
                name={field.name}
                checked={props.values[field.name] === true}
                disabled={props.disabled}
                onChange={(e) => set(field.name, e.target.checked)}
              />
              <span className="grid gap-stack-xs">
                <span className="font-medium">{label}</span>
                {field.description && <span className="text-fg-muted">{field.description}</span>}
              </span>
            </label>
          );
        }
        const text = typeof props.values[field.name] === "string" ? (props.values[field.name] as string) : "";
        return (
          <Field key={field.name} label={label} description={description} error={problem ? t(`ds.schema_form.${problem}`) : undefined}>
            {(control) => {
              if (field.kind === "choice") {
                return (
                  <Select value={text} disabled={props.disabled} onValueChange={(v) => set(field.name, v)}>
                    <SelectTrigger {...control} aria-required={field.required || undefined}>
                      <SelectValue placeholder={t("ds.select.placeholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(field.options ?? []).map((option) => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                );
              }
              if (field.kind === "long_text" || field.kind === "json") {
                return (
                  <Textarea
                    {...control}
                    name={field.name}
                    value={text}
                    rows={field.kind === "json" ? 3 : 4}
                    className={field.kind === "json" ? "font-mono" : undefined}
                    aria-required={field.required || undefined}
                    disabled={props.disabled}
                    onChange={(e) => set(field.name, e.target.value)}
                  />
                );
              }
              const numeric = field.kind === "number" || field.kind === "integer";
              return (
                <Input
                  {...control}
                  name={field.name}
                  value={text}
                  inputMode={numeric ? (field.kind === "integer" ? "numeric" : "decimal") : undefined}
                  aria-required={field.required || undefined}
                  disabled={props.disabled}
                  onChange={(e) => set(field.name, e.target.value)}
                />
              );
            }}
          </Field>
        );
      })}
    </div>
  );
}
