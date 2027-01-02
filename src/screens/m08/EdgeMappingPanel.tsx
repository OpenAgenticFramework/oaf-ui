// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The mapping panel of a connection** (Phase 4 Task 6b; design 6.13): what each item looks like when
 * it reaches the next step. A connection with no mapping passes items unchanged (`mapping: null`).
 *
 * - **Real fields to pick from**: the last run's output of the step the connection leaves, or a
 *   pinned sample of that step. The picker writes a holed reference, `{{ item.<path> }}`, or `item.<path>`
 *   for a list or an object, which a hole would turn into text; "use a
 *   default when missing" writes the optional form `{{ item.?<path>.orValue(<default>) }}`.
 * - **Rename and reshape**: each output field has its own name (`Mapping.fields` keys) and any
 *   expression, typed in the expression box (highlighting, completion of the item's field names).
 * - **Nothing is evaluated in the browser** (ADR 0003). The value is previewed by the service,
 *   **by reference** (`previewExpression` with the run and step, or the sample, and an item index;
 *   never the item), 400 ms after the last change. Every field is checked against the current
 *   sample (`checkExpression`, by reference too) when the panel opens and whenever the sample
 *   changes; a field the sample no longer has is marked with its position (Review Focus 4) rather
 *   than left to map `null`.
 * - **What the step it leads to needs** (oaf-ui#380): an agent step's message (`task`) or structured input
 *   (`input`) is mapped here. A save that found it missing (`problems`) is said at the top, with a button that
 *   adds the field by its name and puts the focus in its value. A field is written only once it has a value:
 *   until then it says so, and the step's problem stays what it was.
 */
import { useQueries, useQuery } from "@tanstack/react-query";
import { ArrowLeft, CircleAlert, Plus, Trash2, X } from "lucide-react";
import { FieldError } from "../../ds/components/form";
import { useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Input } from "../../ds/components/input";
import { portText } from "../../ds/canvas/portText";
import type { GraphProblem, WorkflowEdge, WorkflowGraph } from "../../ds/canvas/graph";
import { useFocusOnMount } from "./focusOnMount";
import { PROBLEM_ACTION, PROBLEM_ACTION_ICON_START } from "../../ds/canvas/problems";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { ExpressionBox } from "./ExpressionBox";
import {
  defaultReference,
  fieldReference,
  fieldsOf,
  freeKey,
  MAPPING_KEY,
  MAX_MAPPING_FIELDS,
  PREVIEW_DEBOUNCE_MS,
  referencedPath,
  type FieldInfo,
} from "./mapping";
import { SELECT_CLASS } from "./selectClass";
import { dataKept, nodeOutputItems, useLastRun, useSamples, type ExpressionProblem, type PinnedSample } from "./samples";

addCatalogue(workflowsScreenWords);

/** Where the fields, the preview and the checks come from: a past run's step output, or a pinned sample. */
export type MappingSource = { kind: "run"; runId: string; nodeId: string } | { kind: "sample"; sampleId: string };

/** The reference a preview or a check sends for `source`: ids only, never item data. */
export function sourceRef(source: MappingSource): { run_id: string; node_id: string } | { sample_id: string } {
  return source.kind === "run" ? { run_id: source.runId, node_id: source.nodeId } : { sample_id: source.sampleId };
}
const sourceKey = (s: MappingSource | null) => (s === null ? "none" : s.kind === "run" ? `run:${s.runId}:${s.nodeId}` : `sample:${s.sampleId}`);

interface Row {
  id: number;
  key: string;
  value: string;
}

/** `graph` with edge `index`'s mapping set to `fields`, or removed when there are none. */
export function withMapping(graph: WorkflowGraph, index: number, fields: Record<string, string>): WorkflowGraph {
  const mapping = Object.keys(fields).length === 0 ? null : { fields };
  return { ...graph, edges: graph.edges.map((e, i) => (i === index ? { ...e, mapping } : e)) };
}

/** Why a row's name cannot be saved, or `null`. */
function keyProblem(t: Translate, rows: readonly Row[], row: Row): string | null {
  if (!MAPPING_KEY.test(row.key)) return t("workflows.mapping.name_invalid");
  if (rows.some((r) => r.id !== row.id && r.key === row.key)) return t("workflows.mapping.name_taken");
  return null;
}

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}


export function EdgeMappingPanel({
  workflowId,
  graph,
  index,
  editable,
  onChange,
  onClose,
  previewDelayMs = PREVIEW_DEBOUNCE_MS,
  back,
  problems = [],
  focusTitle = false,
}: {
  workflowId: string;
  graph: WorkflowGraph;
  index: number;
  editable: boolean;
  onChange?(graph: WorkflowGraph): void;
  onClose(): void;
  previewDelayMs?: number;
  /** A view of the workflow page's Edit tab: no box, and a back arrow named by this text instead of ×. */
  back?: string;
  /** The last save's problems fixed on this connection (`connectionProblems`). */
  problems?: readonly GraphProblem[];
  /** Put the focus on the title when shown (opened from a step's panel). */
  focusTitle?: boolean;
}) {
  const t = useT();
  const id = useId();
  const title = useFocusOnMount<HTMLHeadingElement>(focusTitle);
  const edge = graph.edges[index] as WorkflowEdge | undefined;
  const samples = useSamples(workflowId);
  const lastRun = useLastRun(workflowId);
  const fromNode = edge?.from_node ?? "";

  // ---- the source -------------------------------------------------------------------------------
  const nodeSamples = useMemo(() => (samples.data ?? []).filter((s) => s.node_id === fromNode), [samples.data, fromNode]);
  const last = lastRun.data?.last ?? null;
  const runItems = last && dataKept(last.run) ? nodeOutputItems(last.steps, fromNode, edge?.from_port) : null;
  const runSource: MappingSource | null = last && runItems ? { kind: "run", runId: last.run.id, nodeId: fromNode } : null;
  const [chosen, setChosen] = useState<string | null>(null);
  const options: { key: string; source: MappingSource; label: string }[] = [
    ...nodeSamples.map((s) => ({ key: sourceKey({ kind: "sample", sampleId: s.id }), source: { kind: "sample", sampleId: s.id } as MappingSource, label: sampleLabel(t, s) })),
    ...(runSource ? [{ key: sourceKey(runSource), source: runSource, label: t("workflows.mapping.source_last_run", { count: runItems!.length }) }] : []),
  ];
  // The newest pinned sample by default (what the builder chose to keep), else the last run.
  const picked = options.find((o) => o.key === chosen) ?? options[0] ?? null;
  const source = picked?.source ?? null;
  const items: readonly Record<string, unknown>[] | null =
    source === null ? null : source.kind === "run" ? runItems : (nodeSamples.find((s) => s.id === source.sampleId)?.items ?? null);
  const itemCount = source === null ? 0 : source.kind === "run" ? (runItems?.length ?? 0) : (nodeSamples.find((s) => s.id === source.sampleId)?.item_count ?? 0);
  const fields = fieldsOf(items ?? []);
  const [itemIndex, setItemIndex] = useState(0);
  const item = Math.min(itemIndex, Math.max(itemCount - 1, 0));

  // ---- the rows ---------------------------------------------------------------------------------
  const [rows, setRows] = useState<Row[]>(() => Object.entries(edge?.mapping?.fields ?? {}).map(([key, value], i) => ({ id: i, key, value })));
  const [nextId, setNextId] = useState(rows.length);
  const [activeRow, setActiveRow] = useState<number | null>(rows[0]?.id ?? null);
  // The range the service marked when previewing the active field (a field one item lacks, a syntax
  // error), for the expression it was asked about.
  const [previewMark, setPreviewMark] = useState<{ expression: string; range: { start: number; end: number } } | null>(null);
  // A read-only panel follows the graph (another person's saves arrive through the editor's poll).
  const shown: Row[] = editable ? rows : Object.entries(edge?.mapping?.fields ?? {}).map(([key, value], i) => ({ id: i, key, value }));

  const commit = (next: Row[]) => {
    setRows(next);
    if (!onChange || !editable) return;
    if (next.some((r) => keyProblem(t, next, r) !== null) || next.length > MAX_MAPPING_FIELDS) return;
    // A field with no value yet stays here and is not written (review of #435, F1): the service would refuse an
    // empty expression, and the step it leads to would say so in words about an expression nobody wrote.
    onChange(withMapping(graph, index, Object.fromEntries(next.filter((r) => r.value.trim() !== "").map((r) => [r.key, r.value]))));
  };
  const update = (rowId: number, patch: Partial<Row>) => commit(rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
  const add = (field: FieldInfo | null) => {
    const key = freeKey(field?.path.at(-1) ?? "field", rows.map((r) => r.key));
    const row = { id: nextId, key, value: field ? fieldReference(field.path, field.type) : "" };
    setNextId((n) => n + 1);
    setActiveRow(row.id);
    commit([...rows, row]);
  };
  // The field a problem names, added empty, its value focused to be filled in.
  const [focusRow, setFocusRow] = useState<number | null>(null);
  const addNamed = (key: string) => {
    const row = { id: nextId, key, value: "" };
    setNextId((n) => n + 1);
    setActiveRow(row.id);
    setFocusRow(row.id);
    commit([...rows, row]);
  };

  // ---- checks against the current sample, on open and whenever the sample changes ---------------
  const client = useApi();
  const checks = useQueries({
    queries: shown.map((row) => ({
      queryKey: ["expression-check", sourceKey(source), row.value],
      enabled: source !== null && row.value.trim() !== "",
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: async () => {
        const { data, error } = await client.POST("/v1/expressions/check", { body: { expression: row.value, ...sourceRef(source!) } });
        if (!data) throw error;
        return data;
      },
    })),
  });

  if (!edge) return null;
  const from = graph.nodes.find((n) => n.id === edge.from_node);
  const active = shown.find((r) => r.id === activeRow) ?? shown[0];

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={back ? "grid content-start gap-4" : "grid content-start gap-4 rounded-lg border border-border bg-surface p-4"}
      data-testid="mapping-panel"
    >
      <div className="flex items-start gap-2">
        {back && (
          <Button size="sm" variant="ghost" onClick={onClose} aria-label={back}>
            <ArrowLeft aria-hidden />
          </Button>
        )}
        <h2 ref={title} tabIndex={focusTitle ? -1 : undefined} id={`${id}-title`} className="mr-auto min-w-0 text-base font-semibold wrap-anywhere">
          {t("workflows.mapping.title", { from: edge.from_node, from_port: portText(t, edge.from_port), to: edge.to_node, to_port: portText(t, edge.to_port) })}
        </h2>
        {!back && (
          <Button size="sm" variant="ghost" onClick={onClose} aria-label={t("workflows.mapping.close")}>
            <X aria-hidden />
          </Button>
        )}
      </div>
      <NeededFields problems={problems} step={edge.to_node} rows={shown} editable={editable && rows.length < MAX_MAPPING_FIELDS} onAdd={addNamed} />
      <p className="text-sm text-fg-muted">{t("workflows.mapping.intro")}</p>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <label className="grid gap-1 text-sm font-medium text-fg">
          {t("workflows.mapping.source")}
          <select className={SELECT_CLASS} value={picked?.key ?? ""} disabled={options.length === 0} onChange={(e) => setChosen(e.target.value)}>
            {options.length === 0 && <option value="">{t("workflows.mapping.source_none")}</option>}
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium text-fg">
          {t("workflows.mapping.item")}
          <Input
            type="number"
            min={1}
            max={Math.max(itemCount, 1)}
            value={item + 1}
            disabled={itemCount < 2}
            onChange={(e) => setItemIndex(Math.max(0, Math.min(itemCount - 1, Number(e.target.value) - 1)))}
          />
        </label>
      </div>
      {samples.isError && <ApiErrorMessage error={asErrorBody(samples.error)} />}
      {lastRun.isError && <ApiErrorMessage error={asErrorBody(lastRun.error)} />}
      {options.length === 0 && samples.isSuccess && lastRun.isSuccess && (
        <p className="text-sm text-fg-muted" data-testid="mapping-no-source">
          {last && !dataKept(last.run)
            ? t("workflows.mapping.source_summary_only")
            : t(lastRun.data.notFoundYet ? "workflows.mapping.source_run_not_found_yet" : "workflows.mapping.source_hint", { step: from?.id ?? edge.from_node })}
        </p>
      )}
      {source?.kind === "sample" && items === null && <p className="text-sm text-fg-muted">{t("workflows.mapping.sample_in_file")}</p>}

      {shown.length === 0 && <p className="text-sm text-fg-muted">{t("workflows.mapping.unchanged")}</p>}
      <ul className="grid gap-3" aria-label={t("workflows.mapping.fields")}>
        {shown.map((row, i) => (
          <MappingRow
            key={row.id}
            row={row}
            problem={editable ? keyProblem(t, shown, row) : null}
            check={checks[i]?.data?.problems ?? []}
            previewRange={row.id === active?.id && previewMark?.expression === row.value ? previewMark.range : null}
            checkError={checks[i]?.isError ? asErrorBody(checks[i].error) : null}
            fields={fields}
            editable={editable}
            onActive={() => setActiveRow(row.id)}
            focusValue={row.id === focusRow}
            onChange={(patch) => update(row.id, patch)}
            onRemove={() => commit(rows.filter((r) => r.id !== row.id))}
          />
        ))}
      </ul>
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium text-fg">
            {t("workflows.mapping.add_from_sample")}
            <select
              className={SELECT_CLASS}
              value=""
              disabled={fields.length === 0 || rows.length >= MAX_MAPPING_FIELDS}
              onChange={(e) => {
                const f = fields[Number(e.target.value)];
                if (f) add(f);
              }}
            >
              <option value="">{fields.length === 0 ? t("workflows.mapping.no_fields") : t("workflows.mapping.choose_field")}</option>
              {fields.map((f, n) => (
                <option key={f.path.join(".")} value={n}>
                  {fieldLabel(t, f)}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary" size="sm" onClick={() => add(null)} disabled={rows.length >= MAX_MAPPING_FIELDS}>
            <Plus aria-hidden />
            {t("workflows.mapping.add_field")}
          </Button>
        </div>
      )}

      {active && source && <Preview expression={active.value} name={active.key} source={source} itemIndex={item} delayMs={previewDelayMs} onMark={setPreviewMark} />}
    </section>
  );
}

/** The field each connection reason asks for, with its words (`CONNECTION_REASONS`). */
const NEEDED: Partial<Record<GraphProblem["reason"], { field: string; text: string; add: string }>> = {
  agent_task_missing: { field: "task", text: "workflows.mapping.task_missing", add: "workflows.mapping.add_task" },
  agent_input_missing: { field: "input", text: "workflows.mapping.input_missing", add: "workflows.mapping.add_input" },
};

/**
 * What the step this connection leads to still needs, from the last save, in the problem look (icon and text,
 * never colour alone). Each says the field by name and offers to add it, until a row has that name.
 */
function NeededFields({ problems, step, rows, editable, onAdd }: { problems: readonly GraphProblem[]; step: string; rows: readonly Row[]; editable: boolean; onAdd(key: string): void }) {
  const t = useT();
  const reasons = new Set(problems.map((p) => p.reason));
  // An agent with input fields wants `input` and no `task` (the kernel's rule 12): only that is offered.
  if (reasons.has("agent_input_missing")) reasons.delete("agent_task_missing");
  const needs = [...reasons].flatMap((r) => (NEEDED[r] ? [NEEDED[r]] : []));
  if (needs.length === 0) return null;
  return (
    <ul className="grid gap-2 text-sm text-danger" data-testid="mapping-needs">
      {needs.map((n) => (
        <li key={n.field} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-inline-sm gap-y-2">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 wrap-anywhere">{t(n.text, { step })}</span>
          {editable && !rows.some((r) => r.key === n.field) && (
            <div className="col-span-2 min-w-0 text-fg">
              <Button size="sm" variant="secondary" className={PROBLEM_ACTION} onClick={() => onAdd(n.field)}>
                <span>
                  <Plus aria-hidden className={PROBLEM_ACTION_ICON_START} />
                  {t(n.add)}
                </span>
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function sampleLabel(t: Translate, s: PinnedSample): string {
  return t("workflows.mapping.source_sample", { count: s.item_count, id: s.id.slice(-6) });
}

function fieldLabel(t: Translate, f: FieldInfo): string {
  return t("workflows.mapping.field_option", { path: f.path.join("."), type: t(`workflows.mapping.type_${f.type}`) });
}

function MappingRow({
  row,
  problem,
  check,
  previewRange,
  checkError,
  fields,
  editable,
  onActive,
  focusValue = false,
  onChange,
  onRemove,
}: {
  row: Row;
  problem: string | null;
  check: readonly ExpressionProblem[];
  /** Where the preview's refusal points, when it points somewhere in this field's expression. */
  previewRange: { start: number; end: number } | null;
  checkError: ApiErrorBody | null;
  fields: readonly FieldInfo[];
  editable: boolean;
  onActive(): void;
  /** Focus the value when the row is first shown (a field added by its problem's button). */
  focusValue?: boolean;
  onChange(patch: Partial<Row>): void;
  onRemove(): void;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const id = useId();
  const referenced = referencedPath(row.value);
  const [defaultText, setDefaultText] = useState("");
  // Validation B, live: a name's problem is said once the name is left (one alert), and goes when fixed.
  const [keyLeft, setKeyLeft] = useState(false);
  const keyProblemShown = keyLeft ? problem : null;
  const missing = check.find((p) => p.code === "expression.field_missing");
  const first = missing ?? check[0];
  const valueNeeded = editable && row.value.trim() === "";
  const range = first?.position ?? previewRange;
  const fieldType = referenced ? fields.find((f) => f.path.join("\u0000") === referenced.path.join("\u0000"))?.type : undefined;

  return (
    <li className="grid gap-2 rounded-md border border-border p-3" data-testid="mapping-row" data-broken={first ? "true" : undefined} onFocus={onActive}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium text-fg">
          {t("workflows.mapping.name")}
          <Input
            value={row.key}
            maxLength={64}
            disabled={!editable}
            aria-invalid={keyProblemShown ? true : undefined}
            aria-describedby={keyProblemShown ? `${id}-key-problem` : undefined}
            onChange={(e) => onChange({ key: e.target.value })}
            onBlur={() => setKeyLeft(true)}
          />
        </label>
        {first && (
          <Badge tone="danger" icon={CircleAlert}>
            {t("workflows.mapping.broken")}
          </Badge>
        )}
        {editable && (
          <Button variant="ghost" size="sm" aria-label={t("workflows.mapping.remove_named", { name: row.key })} onClick={onRemove}>
            <Trash2 aria-hidden />
          </Button>
        )}
      </div>
      {keyProblemShown && (
        <FieldError id={`${id}-key-problem`} announce>
          {keyProblemShown}
        </FieldError>
      )}
      {/* A field with no value yet is not saved (see `commit`): said under the box and read with it. */}
      <ExpressionBox
        label={t("workflows.mapping.value_of", { name: row.key })}
        value={row.value}
        onChange={(value) => onChange({ value })}
        fields={fields}
        problemRange={range}
        disabled={!editable}
        describedBy={[first && `${id}-problem`, valueNeeded && `${id}-value-needed`].filter(Boolean).join(" ") || undefined}
        onFocus={onActive}
        focusOnMount={focusValue}
      />
      {first && (
        // The service's check, not the person's typing: said politely, in the field error's look.
        <div role="status" data-testid="mapping-problem">
          <FieldError id={`${id}-problem`}>
            {first.code === "expression.field_missing" && typeof first.params?.field === "string"
              ? t("workflows.mapping.field_missing", { field: first.params.field })
              : i18n.exists(`errors.${first.code}`)
                ? t(`errors.${first.code}`)
                : first.code}
          </FieldError>
        </div>
      )}
      {valueNeeded && (
        // Tied to the value box, so a screen reader says it there too (review of #435, N1).
        <p id={`${id}-value-needed`} className="text-sm text-fg-muted" data-testid="mapping-value-needed">
          {t("workflows.mapping.value_needed", { name: row.key })}
        </p>
      )}
      {checkError && <ApiErrorMessage error={checkError} />}
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium text-fg">
            {t("workflows.mapping.pick")}
            <select
              className={SELECT_CLASS}
              value=""
              disabled={fields.length === 0}
              onChange={(e) => {
                const f = fields[Number(e.target.value)];
                if (f) onChange({ value: fieldReference(f.path, f.type) });
              }}
            >
              <option value="">{fields.length === 0 ? t("workflows.mapping.no_fields") : t("workflows.mapping.choose_field")}</option>
              {fields.map((f, n) => (
                <option key={f.path.join(".")} value={n}>
                  {fieldLabel(t, f)}
                </option>
              ))}
            </select>
          </label>
          {referenced && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-sm font-medium text-fg">
                {t("workflows.mapping.default_value")}
                <Input value={defaultText} onChange={(e) => setDefaultText(e.target.value)} className="w-36" />
              </label>
              <Button variant="secondary" size="sm" onClick={() => onChange({ value: defaultReference(referenced.path, defaultText, fieldType, referenced.whole) })}>
                {t("workflows.mapping.use_default")}
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** The service's preview of one field's value for one item, asked 400 ms after the last change. */
function Preview({
  expression,
  name,
  source,
  itemIndex,
  delayMs,
  onMark,
}: {
  expression: string;
  name: string;
  source: MappingSource;
  itemIndex: number;
  delayMs: number;
  onMark(mark: { expression: string; range: { start: number; end: number } } | null): void;
}) {
  const t = useT();
  const client = useApi();
  const settled = useDebounced(`${sourceKey(source)}\u0000${itemIndex}\u0000${expression}`, delayMs);
  const [settledSource, settledItem, settledExpression] = settled.split("\u0000");
  const current = settledSource === sourceKey(source) && Number(settledItem) === itemIndex && settledExpression === expression;
  const preview = useQuery({
    queryKey: ["expression-preview", settled],
    enabled: current && expression.trim() !== "",
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await client.POST("/v1/expressions/preview", {
        body: { expression, scope: "item", item_index: itemIndex, ...sourceRef(source) },
      });
      if (!data) throw error;
      return data;
    },
  });
  const error = preview.isError ? asErrorBody(preview.error) : null;
  const position = error?.error.details?.position as { start?: unknown; end?: unknown } | null | undefined;
  const start = typeof position?.start === "number" ? position.start : null;
  const end = typeof position?.end === "number" ? position.end : null;
  useEffect(() => {
    onMark(start !== null && end !== null ? { expression: settledExpression, range: { start, end } } : null);
  }, [onMark, start, end, settledExpression]);
  return (
    <div className="grid gap-1 rounded-md border border-border bg-surface-muted p-3" data-testid="mapping-preview">
      <p className="text-sm font-semibold">{t("workflows.mapping.preview_of", { name, item: itemIndex + 1 })}</p>
      {expression.trim() === "" ? (
        <p className="text-sm text-fg-muted">{t("workflows.mapping.preview_empty")}</p>
      ) : !current || preview.isFetching ? (
        <p className="text-sm text-fg-muted">{t("workflows.mapping.previewing")}</p>
      ) : error ? (
        <ApiErrorMessage error={error} />
      ) : preview.data ? (
        <output className="block whitespace-pre-wrap break-words font-mono text-sm" data-testid="mapping-preview-value">
          {JSON.stringify(preview.data.value)}
          <span className="ml-2 font-sans text-xs text-fg-muted">({preview.data.type})</span>
        </output>
      ) : null}
    </div>
  );
}

