// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **SchemaFieldsEditor**: write a JSON Schema object by naming its fields, or as JSON
 * (OpenAgenticFramework#601). `schemaFields.ts` holds the model; `SchemaForm` is its counterpart that
 * fills a schema in rather than writing one.
 *
 * Controlled by schema, not by rows: the caller holds the schema (or `null` while what is typed is
 * not one yet) and hears every change with whether it can be saved. The rows live here, so a field
 * being named is not lost to a round trip through the schema.
 *
 * `withDefaults` adds a default to each one-value field (an agent's input, #601); the output format
 * leaves it out, since nothing fills an answer in.
 *
 * A schema the field list cannot say all of opens as JSON, and the switch back to fields is offered
 * only once the JSON is one it can say (`fromSchema`), so nothing is dropped by switching.
 *
 * Its problems show while the person writes (a name taken, JSON that does not parse), so they are drawn
 * as field errors (icon, message, 2 px edge) but not announced as alerts on each keystroke.
 */
import { Braces, ListTree, Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../components/button";
import { Field, FieldError } from "../components/form";
import { Input, Textarea } from "../components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/select";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/schemaFields.json";
import type { JsonSchema } from "./schemaFormModel";
import {
  DEFAULT_TYPES,
  fieldProblems,
  fromSchema,
  NEW_OBJECT_EXTRAS,
  objectExtras,
  MAX_DEPTH,
  NESTED_TYPES,
  newField,
  parseSchemaText,
  SCHEMA_FIELD_TYPES,
  toSchema,
  type SchemaFieldProblem,
  type SchemaFieldRow,
  type SchemaFieldType,
} from "./schemaFields";

export interface SchemaFieldsEditorProps {
  /** The schema as it stands; `null` starts an empty field list. */
  schema: JsonSchema | null;
  /** Every edit: the schema it makes, or `null` with `valid: false` while it is not one yet. */
  onChange(schema: JsonSchema | null, valid: boolean): void;
  disabled?: boolean;
  /** What the list is of, for its accessible name ("Output fields"). */
  label: string;
  /** Offer a default per one-value field. */
  withDefaults?: boolean;
}

// This editor's words load with it, not with the first page (`i18n/lazy.ts`).
addCatalogue(words);

/** The problems shown under a field's name; the rest are shown where they arise. */
const NAME_PROBLEMS: ReadonlySet<SchemaFieldProblem> = new Set(["name_required", "name_duplicate", "too_deep"]);

const NO_DEFAULT = "none";

/** A one-value field's default: a box for text and numbers, a choice for yes or no. */
function DefaultControl(props: { row: SchemaFieldRow; disabled?: boolean; error?: string; onChange(value: string): void }) {
  const t = useT();
  const id = useId();
  if (props.row.type === "boolean") {
    return (
      <div className="grid gap-stack-sm">
        <span id={`${id}-default`} className="text-sm font-medium text-fg">
          {t("ds.schema_fields.default")}
        </span>
        <Select value={props.row.defaultValue === "" ? NO_DEFAULT : props.row.defaultValue} disabled={props.disabled} onValueChange={(v) => props.onChange(v === NO_DEFAULT ? "" : v)}>
          <SelectTrigger aria-labelledby={`${id}-default`} className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_DEFAULT}>{t("ds.schema_fields.no_default")}</SelectItem>
            <SelectItem value="true">{t("ds.structured.yes")}</SelectItem>
            <SelectItem value="false">{t("ds.structured.no")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    );
  }
  const numeric = props.row.type === "number" || props.row.type === "integer";
  return (
    <Field announceError={false} label={t("ds.schema_fields.default")} description={t("ds.schema_fields.default_hint")} error={props.error}>
      {(control) => (
        <Input
          {...control}
          value={props.row.defaultValue}
          inputMode={numeric ? (props.row.type === "integer" ? "numeric" : "decimal") : undefined}
          disabled={props.disabled}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

type Mode = { kind: "fields"; rows: SchemaFieldRow[] } | { kind: "json"; text: string };

function startMode(schema: JsonSchema | null): Mode {
  if (schema === null) return { kind: "fields", rows: [newField()] };
  const rows = fromSchema(schema);
  return rows ? { kind: "fields", rows } : { kind: "json", text: JSON.stringify(schema, null, 2) };
}

export function SchemaFieldsEditor({ schema, onChange, disabled, label, withDefaults = false }: SchemaFieldsEditorProps) {
  const t = useT();
  const [mode, setMode] = useState<Mode>(() => startMode(schema));
  // What the root object says besides its fields, kept and written back (`objectExtras`).
  const [extras, setExtras] = useState(() => (schema ? objectExtras(schema) : NEW_OBJECT_EXTRAS));

  const emitRows = (rows: SchemaFieldRow[]) => {
    setMode({ kind: "fields", rows });
    const valid = Object.keys(fieldProblems(rows)).length === 0;
    onChange(valid ? toSchema(rows, extras) : null, valid);
  };
  const emitText = (text: string) => {
    setMode({ kind: "json", text });
    const parsed = parseSchemaText(text);
    onChange("schema" in parsed ? parsed.schema : null, "schema" in parsed);
  };

  if (mode.kind === "json") {
    const parsed = parseSchemaText(mode.text);
    const rows = "schema" in parsed ? fromSchema(parsed.schema) : null;
    return (
      <div className="grid gap-3">
        <Field
          announceError={false}
          label={t("ds.schema_fields.json_label")}
          description={rows === null && "schema" in parsed ? t("ds.schema_fields.json_only") : undefined}
          error={"problem" in parsed ? t(parsed.problem === "not_json" ? "ds.schema_form.not_json" : `ds.schema_fields.${parsed.problem}`) : undefined}
        >
          {(control) => (
            <Textarea {...control} rows={10} className="font-mono" value={mode.text} disabled={disabled} onChange={(e) => emitText(e.target.value)} />
          )}
        </Field>
        <Button
          variant="secondary"
          size="sm"
          className="w-fit"
          disabled={disabled || rows === null}
          onClick={() => {
            if (!rows || !("schema" in parsed)) return;
            setExtras(objectExtras(parsed.schema));
            setMode({ kind: "fields", rows });
          }}
        >
          <ListTree aria-hidden />
          {t("ds.schema_fields.to_fields")}
        </Button>
      </div>
    );
  }

  const problems = fieldProblems(mode.rows);
  return (
    <div className="grid gap-3">
      <FieldRows rows={mode.rows} problems={problems} depth={1} disabled={disabled} label={label} withDefaults={withDefaults} onChange={emitRows} />
      {problems[""] && <FieldError>{t(`ds.schema_fields.${problems[""]}`)}</FieldError>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" disabled={disabled} onClick={() => emitRows([...mode.rows, newField()])}>
          <Plus aria-hidden />
          {t("ds.schema_fields.add")}
        </Button>
        {/* Only a list that is a schema can be shown as one: a field with no name, two with one
            name or a default that is not its type would be dropped by the JSON, unseen. */}
        <Button
          variant="ghost"
          size="sm"
          disabled={disabled || Object.keys(problems).length > 0}
          onClick={() => setMode({ kind: "json", text: JSON.stringify(toSchema(mode.rows, extras), null, 2) })}
        >
          <Braces aria-hidden />
          {t("ds.schema_fields.to_json")}
        </Button>
      </div>
    </div>
  );
}

function FieldRows(props: {
  rows: SchemaFieldRow[];
  problems: Record<string, SchemaFieldProblem>;
  depth: number;
  disabled?: boolean;
  label: string;
  withDefaults: boolean;
  onChange(rows: SchemaFieldRow[]): void;
}) {
  const replace = (key: string, next: SchemaFieldRow | null) =>
    props.onChange(props.rows.flatMap((row) => (row.key === key ? (next ? [next] : []) : [row])));
  return (
    <ul aria-label={props.label} className="grid gap-3">
      {props.rows.map((row) => (
        <FieldRow
          key={row.key}
          row={row}
          problems={props.problems}
          depth={props.depth}
          disabled={props.disabled}
          withDefaults={props.withDefaults}
          onChange={(next) => replace(row.key, next)}
        />
      ))}
    </ul>
  );
}

function FieldRow(props: {
  row: SchemaFieldRow;
  problems: Record<string, SchemaFieldProblem>;
  depth: number;
  disabled?: boolean;
  withDefaults: boolean;
  onChange(row: SchemaFieldRow | null): void;
}) {
  const t = useT();
  const id = useId();
  const { row } = props;
  const set = (patch: Partial<SchemaFieldRow>) => props.onChange({ ...row, ...patch });
  const problem = props.problems[row.key];
  const nested = NESTED_TYPES.has(row.type);
  const shown = row.name.trim() || t("ds.schema_fields.name");
  // A nested type is offered only where its fields could still be given fields of their own.
  const types = SCHEMA_FIELD_TYPES.filter((type) => !NESTED_TYPES.has(type) || props.depth < MAX_DEPTH || type === row.type);
  return (
    <li data-field={row.name} className="grid gap-2 rounded-md border border-border p-3">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <Field announceError={false} label={t("ds.schema_fields.name")} error={problem && NAME_PROBLEMS.has(problem) ? t(`ds.schema_fields.${problem}`) : undefined}>
          {(control) => <Input {...control} value={row.name} disabled={props.disabled} onChange={(e) => set({ name: e.target.value })} />}
        </Field>
        <div className="grid gap-stack-sm">
          <span id={`${id}-type`} className="text-sm font-medium text-fg">
            {t("ds.schema_fields.type")}
          </span>
          <Select
            value={row.type}
            disabled={props.disabled}
            onValueChange={(v) => {
              const type = v as SchemaFieldType;
              // A new type starts plain: the old property's annotations described the old type.
              set({ type, keep: undefined, fields: NESTED_TYPES.has(type) && row.fields.length === 0 ? [newField()] : row.fields });
            }}
          >
            <SelectTrigger aria-labelledby={`${id}-type`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {types.map((type) => (
                <SelectItem key={type} value={type}>
                  {t(`ds.schema_fields.types.${type}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <Field announceError={false} label={t("ds.schema_fields.description")}>
        {(control) => <Input {...control} value={row.description} disabled={props.disabled} onChange={(e) => set({ description: e.target.value })} />}
      </Field>
      {/* Top level only: the platform fills an absent top-level input field, nothing below it. */}
      {props.withDefaults && props.depth === 1 && DEFAULT_TYPES.has(row.type) && (
        <DefaultControl row={row} disabled={props.disabled} error={problem && !NAME_PROBLEMS.has(problem) && problem !== "needs_fields" ? t(problem === "default_not_an_integer" ? "ds.schema_form.not_an_integer" : "ds.schema_form.not_a_number") : undefined} onChange={(defaultValue) => set({ defaultValue })} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-fg">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={row.required}
            disabled={props.disabled}
            onChange={(e) => set({ required: e.target.checked })}
          />
          {t("ds.schema_fields.required")}
        </label>
        <Button variant="ghost" size="sm" disabled={props.disabled} onClick={() => props.onChange(null)}>
          <Trash2 aria-hidden />
          {t("ds.schema_fields.remove", { name: shown })}
        </Button>
      </div>
      {nested && (
        <div className="grid gap-2 border-l-2 border-border pl-3">
          <FieldRows
            rows={row.fields}
            problems={props.problems}
            depth={props.depth + 1}
            disabled={props.disabled}
            withDefaults={props.withDefaults}
            label={shown}
            onChange={(fields) => set({ fields })}
          />
          {problem === "needs_fields" && <FieldError>{t("ds.schema_fields.needs_fields")}</FieldError>}
          <Button variant="secondary" size="sm" className="w-fit" disabled={props.disabled} onClick={() => set({ fields: [...row.fields, newField()] })}>
            <Plus aria-hidden />
            {t("ds.schema_fields.add")}
          </Button>
        </div>
      )}
    </li>
  );
}
