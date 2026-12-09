// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Models** (OpenAgenticFramework#592): the workspace's model defaults after setup, through M04's
 * `getModelDefaults` / `setModelDefaults`. Before this, the only screen that wrote them was the
 * assistant's one-time picker, and changing a default afterwards needed the API.
 *
 * - **The assistant's model offers only models that can use tools**, by the same list the one-time
 *   picker uses (`modelOptionsQuery(client, "tools")`); M04 refuses any other anyway
 *   (`model.capability_missing`) and that refusal is shown by its catalogue text.
 * - **The whole body is sent.** `setModelDefaults` replaces `assistant_model`, `new_agent_model` and
 *   `fallback_order` together, so a save carries all three as the form holds them, the unchanged
 *   ones as they were read. `embedding_model` is replaced only when the body names it, so it is
 *   named only when it was changed here; otherwise the service keeps it.
 * - **The embedding model is shown only when one is set.** There is nothing to choose between when
 *   the workspace has none, and clearing one is not offered: knowledge that was embedded with it
 *   would need it.
 * - **An agent's own model is not touched.** The new-agent model is the one a *new* agent starts
 *   with; an agent that already has a model keeps it (Agent → Edit → AI & Tools).
 * - Read with `provider.read`, changed with `provider.manage`; without the second the values are
 *   shown and no control is.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Select, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { STATUS_KEY } from "../m15/assistant";
import { BuilderModelWarning } from "../m15/BuilderModelWarning";
import { isRecommendedBuilderModel } from "../m15/builderModel";
import { ModelListContent } from "./ModelListContent";
import { MODEL_DEFAULTS_KEY, modelOptionsQuery, sameModel, type ModelOptions, type ModelRef } from "./modelOptions";

type Defaults = components["schemas"]["ModelDefaults"];
interface Edits {
  assistant?: ModelRef | null;
  newAgent?: ModelRef | null;
  fallback?: ModelRef[];
  embedding?: ModelRef | null;
}

/** A model as a select holds it: both halves, so two providers serving one name stay apart. */
const encode = (m: ModelRef) => JSON.stringify([m.provider_id, m.model_name]);
const decode = (v: string): ModelRef => {
  const [provider_id, model_name] = JSON.parse(v) as [string, string];
  return { provider_id, model_name };
};
const NO_DEFAULT = "none";

export function ModelDefaults({ mayManage }: { mayManage: boolean }) {
  const t = useT();
  const client = useApi();
  const defaults = useQuery({
    queryKey: MODEL_DEFAULTS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/model-defaults");
      if (!data) throw error;
      return data;
    },
  });
  // Every model, for the new-agent default, the fallback order and the providers' names.
  const any = useQuery(modelOptionsQuery(client, null));
  const failed = defaults.error ?? any.error;

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="workspace-models">
      <h2 id="workspace-models" className="text-base font-semibold text-fg">
        {t("settings.models.title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("settings.models.intro")}</p>
      {failed ? (
        <ApiErrorMessage error={asErrorBody(failed)} />
      ) : !defaults.data || !any.data ? (
        <p className="text-sm text-fg-muted">{t("shell.loading")}</p>
      ) : mayManage ? (
        <ModelsForm defaults={defaults.data} any={any.data} />
      ) : (
        <ModelsReadOnly defaults={defaults.data} names={any.data.names} />
      )}
    </section>
  );
}

function useLabel(names: Map<string, string>) {
  const t = useT();
  return (m: ModelRef) => t("settings.models.option", { model: m.model_name, provider: names.get(m.provider_id) ?? m.provider_id });
}

function ModelsReadOnly({ defaults, names }: { defaults: Defaults; names: Map<string, string> }) {
  const t = useT();
  const label = useLabel(names);
  const shown = (m: ModelRef | null | undefined) => (m ? label(m) : t("settings.models.not_set"));
  const fallback = defaults.fallback_order ?? [];
  return (
    <>
      <dl className={DETAILS_CLASS}>
        <div className={DETAILS_ROW_CLASS}>
          <dt className="text-fg-muted">{t("settings.models.assistant")}</dt>
          <dd className="text-fg">{shown(defaults.assistant_model)}</dd>
        </div>
        <div className={DETAILS_ROW_CLASS}>
          <dt className="text-fg-muted">{t("settings.models.new_agent")}</dt>
          <dd className="text-fg">{shown(defaults.new_agent_model)}</dd>
        </div>
        <div className={DETAILS_ROW_CLASS}>
          <dt className="text-fg-muted">{t("settings.models.fallback")}</dt>
          <dd className="text-fg">
            {fallback.length === 0 ? (
              t("settings.models.fallback_none")
            ) : (
              <ol className="grid list-decimal gap-0.5 pl-5">
                {fallback.map((m) => (
                  <li key={encode(m)}>{label(m)}</li>
                ))}
              </ol>
            )}
          </dd>
        </div>
        {defaults.embedding_model && (
          <div className={DETAILS_ROW_CLASS}>
            <dt className="text-fg-muted">{t("settings.models.embedding")}</dt>
            <dd className="text-fg">{label(defaults.embedding_model)}</dd>
          </div>
        )}
      </dl>
      <p className="text-sm text-fg-muted">{t("settings.models.ask_admin")}</p>
    </>
  );
}

function ModelsForm({ defaults, any }: { defaults: Defaults; any: ModelOptions }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const tools = useQuery(modelOptionsQuery(client, "tools"));
  const embeddings = useQuery({ ...modelOptionsQuery(client, "embeddings"), enabled: !!defaults.embedding_model });
  const label = useLabel(any.names);
  const providerName = (m: ModelRef) => any.names.get(m.provider_id) ?? m.provider_id;

  // **Only what the person edits is state; everything else is the latest read.** A form that copied
  // the defaults at mount would send them back on the next save, over a change another screen or
  // another admin made since. `undefined` is "not touched here": the field shows, and a save sends,
  // what the service last answered.
  const [edits, setEdits] = useState<Edits>({});
  const assistant = "assistant" in edits ? edits.assistant! : (defaults.assistant_model ?? null);
  const newAgent = "newAgent" in edits ? edits.newAgent! : (defaults.new_agent_model ?? null);
  const fallback = edits.fallback ?? defaults.fallback_order ?? [];
  const embedding = "embedding" in edits ? edits.embedding! : (defaults.embedding_model ?? null);
  const setAssistant = (v: ModelRef | null) => setEdits((e) => ({ ...e, assistant: v }));
  const setNewAgent = (v: ModelRef | null) => setEdits((e) => ({ ...e, newAgent: v }));
  const setFallback = (v: ModelRef[]) => setEdits((e) => ({ ...e, fallback: v }));
  const setEmbedding = (v: ModelRef | null) => setEdits((e) => ({ ...e, embedding: v }));
  const [adding, setAdding] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [saved, setSaved] = useState(false);

  const embeddingChanged = !sameModel(embedding, defaults.embedding_model);
  const changed =
    !sameModel(assistant, defaults.assistant_model) ||
    !sameModel(newAgent, defaults.new_agent_model) ||
    embeddingChanged ||
    fallback.length !== (defaults.fallback_order ?? []).length ||
    fallback.some((m, i) => !sameModel(m, defaults.fallback_order?.[i]));

  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setSaved(false);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !changed) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.PUT("/v1/model-defaults", {
        body: {
          assistant_model: assistant,
          new_agent_model: newAgent,
          fallback_order: fallback,
          // Named only when changed: the service keeps the embedding default a body leaves out.
          ...(embeddingChanged ? { embedding_model: embedding } : {}),
        },
      });
      if (!data) throw refused;
      queryClient.setQueryData(MODEL_DEFAULTS_KEY, data);
      setEdits({});
      // The assistant's status names its model, so it is read again.
      await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
      setSaved(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  // A current choice the list no longer has (its provider removed, its key failing) stays visible as
  // what is set, rather than an empty box that reads as "none".
  const withCurrent = (models: ModelRef[], current: ModelRef | null) => (current && !models.some((m) => sameModel(m, current)) ? [current, ...models] : models);
  const addable = any.models.filter((m) => !fallback.some((f) => sameModel(f, m)));
  const move = (from: number, to: number) => {
    const next = [...fallback];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    edit(setFallback)(next);
  };

  return (
    <Form onSubmit={(e) => void save(e)}>
      {error && <ApiErrorMessage error={error} />}
      {/* A list that failed to load says so, rather than offering only what is set. */}
      {(tools.error ?? embeddings.error) && <ApiErrorMessage error={asErrorBody(tools.error ?? embeddings.error)} />}
      {/* Nothing can be edited while a save is in flight: the answer replaces the edits, so a change
          made meanwhile, absent from the body sent, would be dropped without a word. */}
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
      <Field label={t("settings.models.assistant")} description={t("settings.models.assistant_help")}>
        {(p) => (
          <ModelSelect
            control={p}
            value={assistant}
            models={withCurrent(tools.data?.models ?? [], assistant)}
            label={label}
            provider={providerName}
            placeholder={t("settings.models.not_set")}
            builder
            onChange={edit(setAssistant)}
          />
        )}
      </Field>
      <BuilderModelWarning model={assistant?.model_name} />
      <Field label={t("settings.models.new_agent")} description={t("settings.models.new_agent_help")}>
        {(p) => (
          <ModelSelect
            control={p}
            value={newAgent}
            models={withCurrent(any.models, newAgent)}
            label={label}
            provider={providerName}
            placeholder={t("settings.models.not_set")}
            noDefault={t("settings.models.no_default")}
            onChange={edit(setNewAgent)}
          />
        )}
      </Field>

      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium text-fg">{t("settings.models.fallback")}</legend>
        <p className="text-sm text-fg-muted">{t("settings.models.fallback_help")}</p>
        {fallback.length === 0 ? (
          <p className="text-sm text-fg">{t("settings.models.fallback_none")}</p>
        ) : (
          <ol className="grid gap-1" aria-label={t("settings.models.fallback")}>
            {fallback.map((m, i) => (
              <li key={encode(m)} className="flex flex-wrap items-center gap-2 text-sm text-fg">
                <span className="min-w-0 flex-1 break-words">
                  {i + 1}. {label(m)}
                </span>
                <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={t("settings.models.move_up", { model: label(m) })}>
                  {t("settings.models.up")}
                </Button>
                <Button size="sm" variant="ghost" disabled={i === fallback.length - 1} onClick={() => move(i, i + 1)} aria-label={t("settings.models.move_down", { model: label(m) })}>
                  {t("settings.models.down")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => edit(setFallback)(fallback.filter((_, j) => j !== i))} aria-label={t("settings.models.remove", { model: label(m) })}>
                  {t("settings.models.remove_short")}
                </Button>
              </li>
            ))}
          </ol>
        )}
        {addable.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t("settings.models.fallback_add_label")} className="min-w-0 flex-1">
              {(p) => <ModelSelect control={p} value={adding ? decode(adding) : null} models={addable} label={label} provider={providerName} placeholder={t("settings.models.choose")} onChange={(m) => setAdding(m ? encode(m) : "")} />}
            </Field>
            <Button
              variant="secondary"
              disabled={!adding}
              onClick={() => {
                edit(setFallback)([...fallback, decode(adding)]);
                setAdding("");
              }}
            >
              {t("settings.models.fallback_add")}
            </Button>
          </div>
        )}
      </fieldset>

      {defaults.embedding_model && (
        <Field label={t("settings.models.embedding")} description={t("settings.models.embedding_help")}>
          {(p) => <ModelSelect control={p} value={embedding} models={withCurrent(embeddings.data?.models ?? [], embedding)} label={label} provider={providerName} placeholder={t("settings.models.not_set")} onChange={edit(setEmbedding)} />}
        </Field>
      )}

      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="w-fit" disabled={busy || !changed}>
          {t("settings.models.save")}
        </Button>
        <p role="status" className="text-sm text-fg empty:hidden">
          {saved ? t("settings.models.saved") : ""}
        </p>
      </div>
    </Form>
  );
}

function ModelSelect(props: {
  control: { id: string; "aria-describedby"?: string };
  value: ModelRef | null;
  models: ModelRef[];
  label: (m: ModelRef) => string;
  /** The provider's name, for the group headings. */
  provider: (m: ModelRef) => string;
  placeholder: string;
  /** When given, the choice may be "no default" (`null`). */
  noDefault?: string;
  /** The assistant's model: recommended builder models are marked. */
  builder?: boolean;
  onChange(m: ModelRef | null): void;
}) {
  const value = props.value ? encode(props.value) : props.noDefault ? NO_DEFAULT : "";
  return (
    <Select value={value} onValueChange={(v) => props.onChange(v === NO_DEFAULT ? null : decode(v))}>
      <SelectTrigger id={props.control.id} aria-describedby={props.control["aria-describedby"]} className="w-full sm:w-96">
        <SelectValue placeholder={props.placeholder} />
      </SelectTrigger>
      <ModelListContent
        items={props.models.map((m) => ({ value: encode(m), name: m.model_name, context: props.provider(m), text: props.label(m) }))}
        selected={value}
        isRecommended={props.builder ? isRecommendedBuilderModel : undefined}
        before={props.noDefault && <SelectItem value={NO_DEFAULT}>{props.noDefault}</SelectItem>}
      />
    </Select>
  );
}
