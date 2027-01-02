// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A step's panel** (Task 6, "node panels generated from each kind's settings schema with plain
 * labels and raw JSON on demand"): the kind's settings as fields (`settingsForm.ts`), then how the
 * step runs: once per item or once for all (when the kind allows both), what happens on an error,
 * "always run", and retries (P4S-4, opt-in: zero retries is the default).
 *
 * `tool.call` and `output.message` pick their tool and its connection by name (`StepToolPicker.tsx`,
 * `StepConnection.tsx`); `output.webhook` picks its connection; `agent.published` picks its agent from a list
 * (`StepAgentPicker.tsx`, the DS `AgentPicker`).
 *
 * Every change is the whole new node, handed to `onChange`; the editor puts it in the draft, which
 * saves it. Read-only (a published workflow, or somebody else's lock) shows the same fields, unchanged.
 * Problems the last save reported for this step are listed at the top, by their M08 text.
 *
 * An agent step's message is mapped on the connection that leads to it, not in its settings (oaf-ui#380): a
 * problem about it (`CONNECTION_REASONS`) carries a button that opens that connection, and once mapped the
 * step says which connection gives it its message.
 */
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { AGENT_STEP_KIND, AgentStepAvatar, agentStepId, useAgentStepKindText } from "../../ds/avatar/AgentStep";
import { useId, useState } from "react";
import { useFocusOnMount } from "./focusOnMount";
import { useTranslation } from "react-i18next";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { PROBLEM_ACTION, PROBLEM_ACTION_ICON_END, ProblemList, connectionOf } from "../../ds/canvas/problems";
import type { GraphProblem, WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";
import { NodeKindIcon } from "../../ds/canvas/nodeIcon";
import { cn } from "../../ds/cn";
import { ACTION_LINK } from "../../ds/patterns/ActionLink";
import type { NodeKind } from "../../ds/canvas/nodeKinds";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { SELECT_CLASS } from "./selectClass";
import { checkSetting, checkSettings, type SchemaProblem } from "./schemaCheck";
import { PICKS_CONNECTION, StepConnection } from "./StepConnection";
import { StepAgentPicker } from "./StepAgentPicker";
import { StepToolPicker } from "./StepToolPicker";
import { fieldsOf, jsonText, parseInteger, parseJson, withStepSetting, type FieldSpec } from "./settingsForm";

addCatalogue(canvasScreenWords);
addCatalogue(workflowsScreenWords);

/** The contract's retry defaults (`RetryPolicy`): no retries, exponential from 5 s up to an hour. */
export const RETRY_DEFAULTS = { count: 0, backoff: "exponential", delay_s: 5, max_delay_s: 3600 } as const;

interface Props {
  node: WorkflowNode;
  kind: NodeKind | undefined;
  problems: readonly GraphProblem[];
  editable: boolean;
  onChange(node: WorkflowNode): void;
  onClose(): void;
  /**
   * Shown as a view of the workflow page's Edit tab (oaf-ui#114): no box of its own, and the way out is a
   * back arrow before the title, named by this text ("Back to Edit"), instead of ×.
   */
  back?: string;
  /** The graph the step is in: where its incoming connections are read from. */
  graph?: WorkflowGraph;
  /** Opens connection `index` (the graph's edge). Left out (a read-only view), no step points to one. */
  onOpenConnection?(index: number): void;
  /** Put the focus on the title when shown (back from a connection opened here). */
  focusTitle?: boolean;
}

/** The agent kinds whose message comes from the connection into them (oaf-kernel `_AGENT_SLUGS`). */
const AGENT_KINDS = new Set(["agent.published", "agent.quick"]);
/** The mapped fields that give an agent step its message, in the order they are named. */
const MESSAGE_FIELDS = ["task", "input"] as const;

/** The setting's plain label; a property this catalogue does not know shows its own name. */
export function settingLabel(t: Translate, exists: (key: string) => boolean, name: string): string {
  const key = `workflows.setting.${name}`;
  return exists(key) ? t(key) : name;
}

export function NodePanel({ node, kind, problems, editable, onChange, onClose, back, graph, onOpenConnection, focusTitle }: Props) {
  const t = useT();
  const id = useId();
  const title = useFocusOnMount<HTMLHeadingElement>(focusTitle ?? false);
  const kindName = kind ? t(kind.label_key) : t("canvas.kind_unknown", { kind: `${node.kind.slug}@${node.kind.version}` });
  // An agent step names its agent in the head, beside the agent's own avatar, as the canvas step does.
  const agentId = agentStepId(node);
  const headKind = useAgentStepKindText(agentId, kindName);
  const fields = kind ? fieldsOf(kind.settings_schema) : [];
  const set = (patch: Partial<WorkflowNode>) => onChange({ ...node, ...patch });
  const setSetting = (name: string, value: unknown) => set({ settings: withStepSetting(node.kind.slug, node.settings, name, value) });
  const retry = { ...RETRY_DEFAULTS, ...(node.retry ?? {}) };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={back ? "grid content-start gap-4" : "grid content-start gap-4 rounded-lg border border-border bg-surface p-4"}
      data-testid="node-panel"
    >
      <div className="flex items-start gap-2">
        {back && (
          <Button size="sm" variant="ghost" onClick={onClose} aria-label={back}>
            <ArrowLeft aria-hidden />
          </Button>
        )}
        {agentId ? <AgentStepAvatar agentId={agentId} size={20} className="mt-0.5" /> : <NodeKindIcon kind={kind} className="mt-1 size-4 text-fg-muted" />}
        {/* The step's name, then its kind muted at regular weight (the approved mockup); heard as one name,
            "triage (Agent · Lead triage)". */}
        <h2 ref={title} tabIndex={focusTitle ? -1 : undefined} id={`${id}-title`} aria-label={t("workflows.panel.title", { name: node.id, kind: headKind })} className="mr-auto min-w-0 text-base font-semibold wrap-anywhere">
          {node.id} <span className="font-normal text-fg-muted">{headKind}</span>
        </h2>
        {!back && (
          <Button size="sm" variant="ghost" onClick={onClose} aria-label={t("workflows.panel.close")}>
            <X aria-hidden />
          </Button>
        )}
      </div>
      <ProblemList
        problems={problems}
        action={(p) => {
          const at = graph && onOpenConnection ? connectionOf(p, graph) : null;
          if (at === null) return null;
          return (
            <Button size="sm" variant="secondary" className={PROBLEM_ACTION} onClick={() => onOpenConnection!(at)} data-testid="step-open-connection">
              <span>
                {t("workflows.panel.open_connection", { from: graph!.edges[at].from_node })}
                <ArrowRight aria-hidden className={PROBLEM_ACTION_ICON_END} />
              </span>
            </Button>
          );
        }}
      />
      {graph && onOpenConnection && AGENT_KINDS.has(node.kind.slug) && (
        <MessageSources node={node} graph={graph} problems={problems} onOpen={onOpenConnection} />
      )}
      {!kind && <p className="text-sm text-fg-muted">{t("workflows.panel.unknown_kind")}</p>}

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-semibold">{t("workflows.panel.settings")}</legend>
        {fields.length === 0 && kind && <p className="text-sm text-fg-muted">{t("workflows.panel.no_settings")}</p>}
        {fields.map((field) => {
          const plain = (
            <SettingField
              key={field.name}
              field={field}
              value={node.settings[field.name]}
              editable={editable}
              check={(v) => (kind ? checkSetting(kind.settings_schema, field.name, v) : [])}
              onCommit={(v) => setSetting(field.name, v)}
            />
          );
          if (node.kind.slug === AGENT_STEP_KIND && field.name === "agent_id")
            return <StepAgentPicker key={field.name} value={node.settings.agent_id} editable={editable} onCommit={(v) => setSetting(field.name, v)} fallback={plain} />;
          if (!PICKS_CONNECTION.has(node.kind.slug)) return plain;
          if (field.name === "connection_id") return <StepConnection key={field.name} slug={node.kind.slug} settings={node.settings} editable={editable} onCommit={(v) => setSetting(field.name, v)} />;
          if (field.name === "tool") return <StepToolPicker key={field.name} value={node.settings.tool} editable={editable} onCommit={(v) => setSetting(field.name, v)} fallback={plain} />;
          return plain;
        })}
        <RawSettings
          settings={node.settings}
          editable={editable}
          check={(v) => (kind ? checkSettings(kind.settings_schema, v) : [])}
          onCommit={(settings) => set({ settings })}
        />
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-semibold">{t("workflows.panel.how_it_runs")}</legend>
        {kind && kind.modes.length > 1 && (
          <Field label={t("workflows.panel.mode")}>
            {(p) => (
              <select {...p} className={SELECT_CLASS} value={node.mode} disabled={!editable} onChange={(e) => set({ mode: e.target.value as WorkflowNode["mode"] })}>
                {kind.modes.map((m) => (
                  <option key={m} value={m}>
                    {t(`workflows.panel.mode_${m}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label={t("workflows.panel.on_error")}>
          {(p) => (
            <select
              {...p}
              className={SELECT_CLASS}
              value={node.on_error ?? "stop"}
              disabled={!editable}
              onChange={(e) => set({ on_error: e.target.value as NonNullable<WorkflowNode["on_error"]> })}
            >
              {(["stop", "continue", "error_edge"] as const).map((v) => (
                <option key={v} value={v}>
                  {t(`workflows.panel.on_error_${v}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <label className="flex items-center gap-2 text-sm text-fg">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={node.always_run ?? false}
            disabled={!editable}
            onChange={(e) => set({ always_run: e.target.checked })}
          />
          {t("workflows.panel.always_run")}
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <IntegerField
            label={t("workflows.panel.retry_count")}
            value={retry.count}
            bounds={{ minimum: 0, maximum: 10 }}
            editable={editable}
            onCommit={(count) => set({ retry: { ...retry, count: count ?? RETRY_DEFAULTS.count } })}
          />
          <Field label={t("workflows.panel.retry_backoff")}>
            {(p) => (
              <select
                {...p}
                className={SELECT_CLASS}
                value={retry.backoff}
                disabled={!editable}
                onChange={(e) => set({ retry: { ...retry, backoff: e.target.value as "fixed" | "exponential" } })}
              >
                <option value="exponential">{t("workflows.panel.backoff_exponential")}</option>
                <option value="fixed">{t("workflows.panel.backoff_fixed")}</option>
              </select>
            )}
          </Field>
          <IntegerField
            label={t("workflows.panel.retry_delay")}
            value={retry.delay_s}
            bounds={{ minimum: 1, maximum: 3600 }}
            editable={editable}
            onCommit={(delay) => set({ retry: { ...retry, delay_s: delay ?? RETRY_DEFAULTS.delay_s } })}
          />
          <IntegerField
            label={t("workflows.panel.retry_max_delay")}
            value={retry.max_delay_s}
            bounds={{ minimum: 1, maximum: 3600 }}
            editable={editable}
            onCommit={(max) => set({ retry: { ...retry, max_delay_s: max ?? RETRY_DEFAULTS.max_delay_s } })}
          />
        </div>
      </fieldset>
    </section>
  );
}

/**
 * Where an agent step's message comes from: one line per incoming connection that maps `task` (or `input`),
 * with a link to it. A connection with a problem of its own is left to that problem's button.
 */
function MessageSources({ node, graph, problems, onOpen }: { node: WorkflowNode; graph: WorkflowGraph; problems: readonly GraphProblem[]; onOpen(index: number): void }) {
  const t = useT();
  const flagged = new Set(problems.map((p) => connectionOf(p, graph)));
  const sources = graph.edges.flatMap((e, index) => {
    if (e.to_node !== node.id || flagged.has(index)) return [];
    // A field with a value only: an empty one gives no message (review of #435, F1).
    const field = MESSAGE_FIELDS.find((f) => (e.mapping?.fields[f] ?? "").trim() !== "");
    return field ? [{ index, from: e.from_node, field }] : [];
  });
  if (sources.length === 0) return null;
  return (
    <ul className="grid gap-1 text-sm text-fg-muted" data-testid="step-message-sources">
      {sources.map((s) => (
        <li key={s.index}>
          {t("workflows.panel.message_from", { from: s.from, field: s.field })}{" "}
          <button type="button" className={cn(ACTION_LINK, "rounded-sm")} onClick={() => onOpen(s.index)}>
            {t("workflows.panel.open_connection_short")}
          </button>
        </li>
      ))}
    </ul>
  );
}

type Check = (value: unknown) => SchemaProblem[];

/** A problem's text: where it is (a JSON Pointer, or "this value") and what is wrong, from the catalogue. */
export function schemaProblemText(t: Translate, problem: SchemaProblem): string {
  const params = { ...problem.params };
  if (problem.keyword === "type" && typeof params.expected === "string") {
    // The JSON types in plain words: "string" is "text", "integer" a whole number.
    params.expected = params.expected
      .split(", ")
      .map((type) => t(`workflows.panel.schema.types.${type}`))
      .reduce((a, b) => t("workflows.panel.schema.type_or", { a, b }));
  }
  const what = t(`workflows.panel.schema.${problem.keyword}`, params);
  // Problems that name a key say where they are already.
  if ("name" in problem.params) return what;
  return t("workflows.panel.schema.problem", { subject: problem.path === "" ? t("workflows.panel.schema.this_value") : problem.path, problem: what });
}

/** The first three problems, one sentence each: enough to fix, without a wall of text. */
function problemsText(t: Translate, problems: SchemaProblem[]): string | undefined {
  return problems.length === 0 ? undefined : problems.slice(0, 3).map((p) => schemaProblemText(t, p)).join(" ");
}

function SettingField({ field, value, editable, check, onCommit }: { field: FieldSpec; value: unknown; editable: boolean; check: Check; onCommit(value: unknown): void }) {
  const t = useT();
  const exists = useExists();
  const label = settingLabel(t, exists, field.name);
  const description = field.required ? t("workflows.panel.required") : undefined;
  if (field.kind === "boolean") {
    return (
      <label className="flex items-center gap-2 text-sm text-fg">
        <input type="checkbox" className="size-4 accent-accent" checked={value === true} disabled={!editable} onChange={(e) => onCommit(e.target.checked)} />
        {label}
      </label>
    );
  }
  if (field.kind === "enum") {
    const optionKey = (o: string) => `workflows.option.${field.name}.${o}`;
    return (
      <Field label={label} description={description}>
        {(p) => (
          <select {...p} className={SELECT_CLASS} value={typeof value === "string" ? value : ""} disabled={!editable} onChange={(e) => onCommit(e.target.value === "" ? undefined : e.target.value)}>
            <option value="">{t("workflows.panel.default_choice")}</option>
            {field.options!.map((o) => (
              <option key={o} value={o}>
                {exists(optionKey(o)) ? t(optionKey(o)) : o}
              </option>
            ))}
          </select>
        )}
      </Field>
    );
  }
  if (field.kind === "integer") {
    return <IntegerField label={label} description={description} value={typeof value === "number" ? value : undefined} bounds={field} editable={editable} onCommit={onCommit} />;
  }
  if (field.kind === "json") return <JsonField label={label} description={description} value={value} editable={editable} check={check} onCommit={onCommit} />;
  const text = typeof value === "string" ? value : "";
  return (
    <Field label={label} description={description}>
      {(p) =>
        field.kind === "textarea" ? (
          <Textarea {...p} rows={4} className="font-mono" value={text} readOnly={!editable} maxLength={field.maxLength} onChange={(e) => onCommit(e.target.value === "" ? undefined : e.target.value)} />
        ) : (
          <Input {...p} value={text} readOnly={!editable} maxLength={field.maxLength} onChange={(e) => onCommit(e.target.value === "" ? undefined : e.target.value)} />
        )
      }
    </Field>
  );
}

function useExists(): (key: string) => boolean {
  const { i18n } = useTranslation();
  return (key) => i18n.exists(key);
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A whole number typed as text: committed when it is one inside the bounds, an error otherwise. */
function IntegerField(props: {
  label: string;
  description?: string;
  value: number | undefined;
  bounds: { minimum?: number; maximum?: number };
  editable: boolean;
  onCommit(value: number | undefined): void;
}) {
  const t = useT();
  const [text, setText] = useState(props.value === undefined ? "" : String(props.value));
  // A value changed from outside (the raw JSON, or the holder's save on a read-only view) replaces
  // the text, unless the text already means it.
  const [seen, setSeen] = useState(props.value);
  if (seen !== props.value) {
    setSeen(props.value);
    if (parseInteger(text, props.bounds) !== props.value) setText(props.value === undefined ? "" : String(props.value));
  }
  const parsed = parseInteger(text, props.bounds);
  const error =
    parsed === null
      ? props.bounds.maximum !== undefined
        ? t("workflows.panel.integer_between", { min: props.bounds.minimum ?? 0, max: props.bounds.maximum })
        : t("workflows.panel.integer_at_least", { min: props.bounds.minimum ?? 0 })
      : undefined;
  return (
    <Field label={props.label} description={props.description} error={error}>
      {(p) => (
        <Input
          {...p}
          inputMode="numeric"
          value={text}
          readOnly={!props.editable}
          onChange={(e) => {
            setText(e.target.value);
            const next = parseInteger(e.target.value, props.bounds);
            if (next !== null) props.onCommit(next);
          }}
        />
      )}
    </Field>
  );
}

/**
 * A value typed as JSON. It is put in the draft only when it parses **and** passes its property's
 * schema (`schemaCheck.ts`); otherwise it stays here with the problem shown and nothing is saved.
 */
function JsonField(props: { label: string; description?: string; value: unknown; editable: boolean; check: Check; onCommit(value: unknown): void }) {
  const t = useT();
  const [text, setText] = useState(jsonText(props.value));
  const [seen, setSeen] = useState(props.value);
  if (!sameJson(seen, props.value)) {
    setSeen(props.value);
    if (!sameJson(parseJson(text)?.value, props.value)) setText(jsonText(props.value));
  }
  const parsed = parseJson(text);
  const problems = parsed ? props.check(parsed.value) : [];
  const error = parsed === null ? t("workflows.panel.json_invalid") : problemsText(t, problems);
  return (
    <Field label={props.label} description={props.description ?? t("workflows.panel.json_hint")} error={error}>
      {(p) => (
        <Textarea
          {...p}
          rows={4}
          className="font-mono"
          value={text}
          readOnly={!props.editable}
          onChange={(e) => {
            setText(e.target.value);
            const next = parseJson(e.target.value);
            if (next === undefined) props.onCommit(undefined);
            else if (next !== null && props.check(next.value).length === 0) props.onCommit(next.value);
          }}
        />
      )}
    </Field>
  );
}

/**
 * The whole settings object as JSON, one click away. Put in the draft only when it is one object that
 * passes the kind's settings schema (`checkSettings`); otherwise it stays here with the problem shown.
 */
function RawSettings({ settings, editable, check, onCommit }: { settings: Record<string, unknown>; editable: boolean; check: Check; onCommit(settings: Record<string, unknown>): void }) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const problemsOf = (raw: string): { value?: Record<string, unknown>; error?: string } => {
    const parsed = parseJson(raw);
    if (parsed === undefined) return { value: {} };
    if (parsed === null || typeof parsed.value !== "object" || parsed.value === null || Array.isArray(parsed.value)) return { error: t("workflows.panel.raw_invalid") };
    const problems = check(parsed.value);
    return problems.length > 0 ? { error: problemsText(t, problems) } : { value: parsed.value as Record<string, unknown> };
  };
  const error = open ? problemsOf(text).error : undefined;
  return (
    <div className="grid gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        className={cn(ACTION_LINK, "w-fit rounded-sm text-sm")}
        onClick={() => {
          if (!open) setText(JSON.stringify(settings, null, 2));
          setOpen((o) => !o);
        }}
      >
        {open ? t("workflows.panel.raw_hide") : t("workflows.panel.raw_show")}
      </button>
      {open && (
        <div id={id}>
          <Field label={t("workflows.panel.raw_label")} error={error}>
            {(p) => (
              <Textarea
                {...p}
                rows={8}
                className="font-mono"
                value={text}
                readOnly={!editable}
                onChange={(e) => {
                  setText(e.target.value);
                  const next = problemsOf(e.target.value);
                  if (next.value) onCommit(next.value);
                }}
              />
            )}
          </Field>
        </div>
      )}
    </div>
  );
}
