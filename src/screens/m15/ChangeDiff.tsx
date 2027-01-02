// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The change an approval asks about, in words** (oaf-ui#117): the platform-rendered diff
 * (`readDiff`) laid out for a person — a workflow's steps and connections added, removed or changed
 * by name and kind, its settings and an agent's fields as before and now. A diff in a shape the
 * screen cannot read is counted, with the service's own text behind **Technical view**.
 */
import { useTranslation } from "react-i18next";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import builderWords from "../../i18n/lazy/builderWords.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { withoutDigest } from "./changeRisk";
import { changedParts, edgeEnds, nodeKind, plain, readDiff, words, type WorkflowEntry } from "./changeDiffModel";
import { Disclosure } from "../../ds/patterns/Disclosure";

addCatalogue(builderWords);
addCatalogue(agentsScreenWords);
addCatalogue(assistantScreenWords);

const AGENT_FIELD_LABELS = new Set([
  "name",
  "prompt",
  "guidelines",
  "role",
  "purpose",
  "background_knowledge",
  "examples",
  "model",
  "fallback",
  "reasoning_strategy",
  "creativity",
  "max_tokens",
  "tools",
  "allowed_hosts",
]);

/** A field the service names, in words: the profile's label, else the builder's own, else its words. */
export function fieldLabel(field: string, t: (key: string) => string, i18n: { exists(key: string): boolean }): string {
  if (AGENT_FIELD_LABELS.has(field)) return t(`agents.profile.${field}`);
  if (field === "input_schema") return t("builder_words.input_fields");
  return i18n.exists(`assistant.change.field.${field}`) ? t(`assistant.change.field.${field}`) : words(field);
}

export function ChangeDiff({ diff, label }: { diff: string; label: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  // A request digest (an input's hash) is not a change a person reads (#646): left out here, and
  // still in the technical view of the text.
  const read = readDiff(diff);
  if (read.kind === "agent") read.fields = read.fields.filter((f) => f.field !== "request_digest");
  // A setting only: a step may be named anything, and every step's change is shown.
  if (read.kind === "workflow") read.entries = read.entries.filter((e) => !(e.target === "setting" && e.id === "request_digest"));
  const box = "rounded-md border border-border bg-surface-muted p-3 text-sm text-fg break-words";

  if (read.kind === "text") {
    const shown = withoutDigest(read.text);
    return (
      // Focusable and named: a long line scrolls sideways in the narrow pane, and a keyboard has to reach it.
      <div data-testid="approval-diff" tabIndex={0} role="region" aria-label={label} className={`grid gap-2 ${box}`}>
        <pre className="overflow-x-auto font-mono text-xs whitespace-pre">{shown}</pre>
        {shown !== read.text.trim() && <Technical text={read.text} />}
      </div>
    );
  }

  if (read.kind === "unknown")
    return (
      <div data-testid="approval-diff" tabIndex={0} role="region" aria-label={label} className={`grid gap-2 ${box}`}>
        <p>{t("assistant.change.unknown_count", { count: read.count })}</p>
        <Technical text={read.text} />
      </div>
    );

  const kindName = (slug: string | null) => (slug === null ? "" : i18n.exists(`node_kind.${slug}`) ? t(`node_kind.${slug}`) : slug);
  // A field the service names: the profile's label, else this screen's own, else its words.
  const fieldName = (field: string) => fieldLabel(field, t, i18n);

  if (read.kind === "agent")
    return (
      <div data-testid="approval-diff" tabIndex={0} role="region" aria-label={label} className={box}>
        {read.fields.length === 0 ? (
          <p>{t("assistant.change.nothing")}</p>
        ) : (
          <ul className="grid gap-2">
            {read.fields.map((f) => (
              <li key={f.field}>
                <BeforeAfter
                  name={f.unchanged ? `${fieldName(f.field)} (${t("assistant.change.unchanged")})` : fieldName(f.field)}
                  before={f.unchanged ? undefined : f.before}
                  after={f.after}
                  schema={SCHEMA_FIELDS.has(f.field)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    );

  const line = (e: WorkflowEntry): React.ReactNode => {
    if (e.target === "node") {
      const vars = { name: words(e.id), kind: kindName(nodeKind(e)) };
      if (e.change !== "changed") return t(`assistant.change.step_${e.change}`, vars);
      const parts = changedParts(e).map(words);
      return parts.length ? t("assistant.change.step_changed", { ...vars, parts: parts.join(", ") }) : t("assistant.change.step_changed_plain", vars);
    }
    if (e.target === "edge") {
      const { from, to } = edgeEnds(e);
      return t(`assistant.change.connection_${e.change}`, { from: words(from), to: words(to) });
    }
    const name = e.id === "name" ? t("assistant.change.setting_name") : fieldName(e.id);
    return <BeforeAfter name={name} before={e.change === "added" ? undefined : e.before} after={e.change === "removed" ? undefined : e.after} />;
  };

  return (
    <div data-testid="approval-diff" tabIndex={0} role="region" aria-label={label} className={box}>
      {read.entries.length === 0 ? (
        <p>{t("assistant.change.nothing")}</p>
      ) : (
        <ul className="grid list-disc gap-1 pl-5">
          {read.entries.map((e) => (
            <li key={`${e.target}:${e.id}`} data-change={e.change}>
              {line(e)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * A field as it was and as it will be. A side left out is not shown (added: only Now), nor is a
 * `null` before: the field had no value, which is what a never-published draft's every field says.
 */
function BeforeAfter({ name, before, after, schema = false }: { name: string; before?: unknown; after?: unknown; schema?: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const shown = (v: unknown): React.ReactNode => {
    const fields = schema ? schemaFieldsOf(v) : null;
    if (fields)
      return (
        <ul data-testid="schema-fields" className="ml-4 list-disc">
          {fields.map((f) => (
            <li key={f.name}>
              {[
                `${f.name}: ${i18n.exists(`builder_words.type.${f.type}`) ? t(`builder_words.type.${f.type}`) : f.type}`,
                ...(f.required ? [t("builder_words.field_required")] : []),
                ...(f.fallback !== undefined ? [t("builder_words.field_default", { value: plain(f.fallback) || JSON.stringify(f.fallback) })] : []),
              ].join(", ")}
              {f.description && <span className="text-fg-muted"> — {f.description}</span>}
            </li>
          ))}
        </ul>
      );
    return typeof v === "boolean" ? t(v ? "assistant.change.yes" : "assistant.change.no") : plain(v) || t("assistant.change.empty");
  };
  return (
    <div className="grid gap-stack-xs">
      <span className="font-medium">{name}</span>
      {before !== undefined && before !== null && (
        <div className="whitespace-pre-wrap text-fg-muted">
          {t("assistant.change.before")}: {shown(before)}
        </div>
      )}
      {after !== undefined && (
        <div className="whitespace-pre-wrap">
          {t("assistant.change.after")}: {shown(after)}
        </div>
      )}
    </div>
  );
}

/** The fields that hold a JSON Schema object: shown as its fields, not as schema text (#643). */
const SCHEMA_FIELDS = new Set(["input_schema", "output_schema"]);

/** What a root may say and still read as a field list; `additionalProperties` must be `false`. */
const ROOT_KEYS = new Set(["type", "properties", "required", "additionalProperties", "title", "description", "$schema"]);
/** What a field may say and still read as one line; anything else is shown as the schema's text. */
const FIELD_KEYS = new Set(["type", "description", "default", "title", "examples"]);
const ONE_VALUE = new Set(["string", "number", "integer", "boolean"]);

/**
 * An object schema's fields (name, type, required, default, description), or `null` when the list
 * could not say everything the schema says: a constraint (`enum`, `minimum`, `format`), a nested
 * field, or an object that admits other fields. The person approves exactly what the card shows,
 * so such a schema is shown as text instead, and a change to a constraint is never invisible.
 */
export function schemaFieldsOf(value: unknown): { name: string; type: string; required: boolean; fallback?: unknown; description?: string }[] | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const schema = value as Record<string, unknown>;
  const properties = schema.properties;
  if (schema.type !== "object" || typeof properties !== "object" || properties === null || Array.isArray(properties)) return null;
  if (Object.keys(schema).some((k) => !ROOT_KEYS.has(k)) || schema.additionalProperties !== false) return null;
  const required = new Set(Array.isArray(schema.required) ? schema.required.filter((r): r is string => typeof r === "string") : []);
  const fields = [];
  for (const [name, raw] of Object.entries(properties as Record<string, unknown>)) {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
    const property = raw as Record<string, unknown>;
    if (typeof property.type !== "string" || !ONE_VALUE.has(property.type) || Object.keys(property).some((k) => !FIELD_KEYS.has(k))) return null;
    fields.push({
      name,
      type: property.type,
      required: required.has(name),
      ...("default" in property ? { fallback: property.default } : {}),
      ...(typeof property.description === "string" && property.description !== "" ? { description: property.description } : {}),
    });
  }
  return fields;
}

function Technical({ text }: { text: string }) {
  const t = useT();
  const name = t("assistant.change.technical");
  return (
    <Disclosure technical bare summary={name} className="text-xs">
      <pre tabIndex={0} role="region" aria-label={name} className="m-0 overflow-x-auto rounded-md border border-border bg-inset px-inset-md py-inset-sm font-mono text-caption whitespace-pre">
        {text}
      </pre>
    </Disclosure>
  );
}
