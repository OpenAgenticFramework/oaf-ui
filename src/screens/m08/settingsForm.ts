// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A node panel's fields, read from the kind's settings schema** (`listNodeKinds`' `settings_schema`,
 * JSON Schema 2020-12 as oaf-kernel's `node_kinds` writes it). Each top-level property becomes one
 * field with a plain label from the catalogue (`workflows.setting.<name>`):
 *
 * - `enum` → a choice; `string` → a line, or a box for long text (`maxLength` ≥ 1000: conditions,
 *   code); `integer` → a whole number with the schema's bounds; `boolean` → a check box;
 * - anything else (an object, a list, a `oneOf`) → JSON, edited as text and committed only when it
 *   parses. The whole settings object is also editable as JSON on demand.
 *
 * `anyOf: [X, {type: "null"}]` (a pydantic optional) is read as X. An emptied field is **removed**
 * from the settings rather than saved as `""`, so the kind's default applies and a required field is
 * reported missing by the save (`settings_invalid`), never silently filled.
 *
 * The UI never checks the settings itself: the save's `problems` do (P4S-22). The bounds here only
 * shape the inputs.
 */

export type FieldKind = "text" | "textarea" | "integer" | "boolean" | "enum" | "json";

export interface FieldSpec {
  name: string;
  kind: FieldKind;
  required: boolean;
  options?: string[];
  minimum?: number;
  maximum?: number;
  maxLength?: number;
}

type Schema = Record<string, unknown>;

/**
 * Deadline outcomes a person may choose (Task 6: "outcome (only reject or fail the run)"). The schema
 * admits `approve` so the graph check can name it (`deadline_outcome_not_allowed`, R25); the panel
 * never offers it.
 */
const OFFERED: Record<string, (value: string) => boolean> = {
  deadline_outcome: (value) => value !== "approve",
};

function unwrapNullable(schema: Schema): Schema {
  const anyOf = schema.anyOf;
  if (Array.isArray(anyOf)) {
    const rest = (anyOf as Schema[]).filter((s) => s.type !== "null");
    if (rest.length === 1) return { ...rest[0], ...Object.fromEntries(Object.entries(schema).filter(([k]) => k !== "anyOf")) };
  }
  return schema;
}

export function fieldsOf(settingsSchema: Schema): FieldSpec[] {
  const properties = (settingsSchema.properties ?? {}) as Record<string, Schema>;
  const required = new Set(Array.isArray(settingsSchema.required) ? (settingsSchema.required as string[]) : []);
  return Object.entries(properties).map(([name, raw]) => {
    const prop = unwrapNullable(raw);
    const base = { name, required: required.has(name) };
    if (Array.isArray(prop.enum)) {
      const offered = OFFERED[name] ?? (() => true);
      return { ...base, kind: "enum", options: (prop.enum as unknown[]).map(String).filter(offered) };
    }
    if (prop.type === "string") {
      const maxLength = typeof prop.maxLength === "number" ? prop.maxLength : undefined;
      return { ...base, kind: maxLength !== undefined && maxLength >= 1000 ? "textarea" : "text", maxLength };
    }
    if (prop.type === "integer") {
      return {
        ...base,
        kind: "integer",
        minimum: typeof prop.minimum === "number" ? prop.minimum : undefined,
        maximum: typeof prop.maximum === "number" ? prop.maximum : undefined,
      };
    }
    if (prop.type === "boolean") return { ...base, kind: "boolean" };
    return { ...base, kind: "json" };
  });
}

/** `settings` with `name` set to `value`, or without it when `value` is `undefined`. */
export function withSetting(settings: Record<string, unknown>, name: string, value: unknown): Record<string, unknown> {
  const next = { ...settings };
  if (value === undefined) delete next[name];
  else next[name] = value;
  return next;
}

/**
 * `withSetting` for a step of `slug`. An `output.webhook` step saved when it took a `url` loses it once its
 * connection or its path is set: no field shows the `url`, and publish refuses a step that still has one.
 */
export function withStepSetting(slug: string, settings: Record<string, unknown>, name: string, value: unknown): Record<string, unknown> {
  const next = withSetting(settings, name, value);
  if (slug === "output.webhook" && (name === "connection_id" || name === "path") && value !== undefined) delete next.url;
  return next;
}

/** A whole number inside the field's bounds, `undefined` for empty, `null` for anything else. */
export function parseInteger(text: string, field: Pick<FieldSpec, "minimum" | "maximum">): number | undefined | null {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  if (!/^-?\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  if (field.minimum !== undefined && n < field.minimum) return null;
  if (field.maximum !== undefined && n > field.maximum) return null;
  return n;
}

/** Parsed JSON, `undefined` for empty, or `null` when it does not parse. */
export function parseJson(text: string): { value: unknown } | undefined | null {
  if (text.trim() === "") return undefined;
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return null;
  }
}

/** The text a JSON field starts from. */
export function jsonText(value: unknown): string {
  return value === undefined ? "" : JSON.stringify(value, null, 2);
}
