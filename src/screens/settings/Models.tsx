// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → Models** (OpenAgenticFramework#592; oaf-ui#135): the workspace's model defaults after setup,
 * through M04's `getModelDefaults` / `setModelDefaults`. Before #592 the only screen that wrote them was
 * the assistant's one-time picker. It lived in `m04/ModelDefaults.tsx` until Settings became its only home.
 *
 * - **Each field saves when it is left** (mockup `settings.html?state=models`, as the workflow's Settings,
 *   decision 3): every control here is a choice, so a choice saves when it is made, and so does adding,
 *   moving or removing a fallback. There is no Save button. One status at the head of the section says
 *   Saving…, Saved or Couldn't save (always mounted, `role="status"`).
 * - **A refusal is said under the field it is about** and that field is not saved: it shows the last saved
 *   value again, which still applies. The rest of the section stays as it was.
 * - **The assistant's model offers only models that can use tools**, by the same list the one-time
 *   picker uses (`modelOptionsQuery(client, "tools")`); M04 refuses any other anyway
 *   (`model.capability_missing`) and that refusal is shown by its catalogue text.
 * - **The whole body is sent.** `setModelDefaults` replaces `assistant_model`, `new_agent_model` and
 *   `fallback_order` together, so a save carries all three, the ones not changed here as last read
 *   (another admin's change made since the page opened is kept). `embedding_model` is replaced only
 *   when the body names it, so it is named only when that is the field being saved.
 * - **One save at a time.** The section is held while a save is in flight: the answer replaces what is
 *   shown, and a choice made meanwhile, absent from the body sent, would be dropped without a word.
 *   Held is `aria-disabled`, never `disabled` (oaf-ui#158): a disabled control loses keyboard focus, and
 *   a save runs every time a field is left, so a person moving through the form would be dropped out of
 *   it after each one. The controls keep their place and their focus, and a press, a key that would open
 *   a list, or a choice does nothing until the answer is in (`ModelSelect` and the icon buttons below).
 *   A held control names the section's status as its reason (`aria-describedby`, COMPONENTS.md,
 *   DisabledReason): "Saving…" is that line.
 * - **A fallback change that removes the focused control puts the focus on a neighbour.** Adding closes
 *   the list that had it, removing deletes its row, and moving a row up into first place drops its Move
 *   up button; the focus goes to Add a fallback, the next row's Remove (or the previous), or the row's
 *   own button, and to the form itself when nothing is left (`focus-and-selection.md`, a focused item
 *   that disappears).
 * - **The knowledge model is shown only when one is set.** There is nothing to choose between when the
 *   workspace has none, and clearing one is not offered: knowledge embedded with it would need it.
 * - **An agent's own model is not touched.** The new-agent model is the one a *new* agent starts with.
 * - Read with `provider.read`, changed with `provider.manage`; without the second the values are shown
 *   and no control is.
 *
 * Its words load with it (`lazy/settingsModels.json`).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, CircleAlert, CircleCheck, LoaderCircle, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useCurrentTenant } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Select, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { cn } from "../../ds/cn";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { Loading } from "../../ds/patterns/Loading";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { Link } from "../../shell/router";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/settingsModels.json";
import { ModelListContent } from "../m04/ModelListContent";
import { MODEL_DEFAULTS_KEY, modelOptionsQuery, sameModel, type ModelOptions, type ModelRef } from "../m04/modelOptions";
import { STATUS_KEY } from "../m15/assistant";
import { BuilderModelWarning } from "../m15/BuilderModelWarning";
import { isRecommendedBuilderModel } from "../m15/builderModel";

addCatalogue(words);

type Defaults = components["schemas"]["ModelDefaults"];
/** The fields that save on their own, each with its own place for a refusal. */
type ModelField = "assistant" | "newAgent" | "fallback" | "embedding";
interface Values {
  assistant: ModelRef | null;
  newAgent: ModelRef | null;
  fallback: ModelRef[];
  embedding: ModelRef | null;
}
type SaveState = { state: "idle" } | { state: "saving"; field: ModelField } | { state: "saved" } | { state: "failed"; field: ModelField; error: ApiErrorBody };

/** Where AI providers are added: the models listed here come from them. */
const PROVIDERS_PATH = "/connections";

/** A model as a select holds it: both halves, so two providers serving one name stay apart. */
const encode = (m: ModelRef) => JSON.stringify([m.provider_id, m.model_name]);
const decode = (v: string): ModelRef => {
  const [provider_id, model_name] = JSON.parse(v) as [string, string];
  return { provider_id, model_name };
};
const NO_DEFAULT = "none";
/** A control held while a save runs: it keeps its look and its focus, and the pointer says it is working. */
const HELD = "aria-disabled:cursor-progress";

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
  const [save, setSave] = useState<SaveState>({ state: "idle" });
  const statusId = useId();

  return (
    <section className="grid gap-4" aria-labelledby="workspace-models">
      <div className="flex min-h-control-md flex-wrap items-center gap-3">
        <h2 id="workspace-models" className="mr-auto text-base font-semibold text-fg">
          {t("settings.models.title")}
        </h2>
        {mayManage && <SaveStatus id={statusId} save={save} />}
      </div>
      {failed ? (
        <ApiErrorMessage error={asErrorBody(failed)} />
      ) : !defaults.data || !any.data ? (
        <Loading />
      ) : mayManage ? (
        <ModelsForm defaults={defaults.data} any={any.data} save={save} onSave={setSave} statusId={statusId} />
      ) : (
        <ModelsReadOnly defaults={defaults.data} names={any.data.names} />
      )}
      <p className="text-xs text-fg-muted">
        {t("settings.models.source_lead")}{" "}
        <Link href={PROVIDERS_PATH} className="text-accent underline underline-offset-4">
          {t("settings.models.source_link")}
        </Link>
        {t("settings.models.source_end")}
      </p>
    </section>
  );
}

/** Saving in the activity tone, saved in success with its check drawn, failed in danger (feedback states, saving A). */
const SAVE_TONE: Record<SaveState["state"], string> = { idle: "text-fg-muted", saving: "text-activity", saved: "text-success", failed: "text-danger" };

/** The section's one status (COMPONENTS.md, Inline status): mounted always, only its words change. */
function SaveStatus({ id, save }: { id: string; save: SaveState }) {
  const t = useT();
  return (
    <p id={id} role="status" data-testid="models-save-status" data-state={save.state} className={cn("inline-flex items-center gap-inline-sm text-sm", SAVE_TONE[save.state])}>
      {save.state === "saving" && (
        <>
          <LoaderCircle aria-hidden data-spinner="" className="size-4 fb-spin" />
          {t("settings.models.saving")}
        </>
      )}
      {save.state === "saved" && (
        <>
          <DrawIcon icon={CircleCheck} className="size-4" />
          {t("settings.models.saved")}
        </>
      )}
      {save.state === "failed" && (
        <>
          <CircleAlert aria-hidden className="size-4 fb-pop" />
          {t("settings.models.failed")}
        </>
      )}
    </p>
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
              <ol className="grid list-decimal gap-stack-xs pl-5">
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

function ModelsForm({ defaults, any, save, onSave, statusId }: { defaults: Defaults; any: ModelOptions; save: SaveState; onSave(s: SaveState): void; statusId: string }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const tenant = useCurrentTenant();
  const tools = useQuery(modelOptionsQuery(client, "tools"));
  const embeddings = useQuery({ ...modelOptionsQuery(client, "embeddings"), enabled: !!defaults.embedding_model });
  const label = useLabel(any.names);
  const providerName = (m: ModelRef) => any.names.get(m.provider_id) ?? m.provider_id;

  // **What is shown is the latest read**, and a save is that read with one field changed. A form that
  // copied the defaults at mount would send them back over a change another admin made since; the one
  // choice in flight shows until the answer replaces it.
  const saved: Values = {
    assistant: defaults.assistant_model ?? null,
    newAgent: defaults.new_agent_model ?? null,
    fallback: defaults.fallback_order ?? [],
    embedding: defaults.embedding_model ?? null,
  };
  const [pending, setPending] = useState<Partial<Values>>({});
  const values: Values = { ...saved, ...pending };
  const busy = save.state === "saving";
  /** The reason a held control gives: the section's status, which says Saving…. */
  const heldReason = busy ? statusId : undefined;

  // **Where the focus goes when the control that had it is gone.** Set with the change that removes it, used
  // once the list has been drawn again: the first of these that exists takes the focus.
  const form = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string[] | null>(null);
  const [adding, setAdding] = useState(false);
  const errorFor = (field: ModelField) => (save.state === "failed" && save.field === field ? save.error : null);

  const commit = async <F extends ModelField>(field: F, value: Values[F]) => {
    if (busy) return;
    setPending({ [field]: value });
    onSave({ state: "saving", field });
    const next = { ...saved, [field]: value };
    try {
      const { data, error: refused } = await client.PUT("/v1/model-defaults", {
        body: {
          assistant_model: next.assistant,
          new_agent_model: next.newAgent,
          fallback_order: next.fallback,
          // Named only when it is the field saved: the service keeps the knowledge model a body leaves out.
          ...(field === "embedding" ? { embedding_model: next.embedding } : {}),
        },
      });
      if (!data) throw refused;
      queryClient.setQueryData(MODEL_DEFAULTS_KEY, data);
      onSave({ state: "saved" });
      // The assistant's status names its model, so it is read again.
      if (field === "assistant") await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
    } catch (thrown) {
      // Not saved: the field shows what is saved again, which is what still applies.
      onSave({ state: "failed", field, error: asErrorBody(thrown) });
    } finally {
      setPending({});
    }
  };

  /** A refusal under its field, saying the last saved value still applies. */
  const refusal = (field: ModelField) => {
    const error = errorFor(field);
    return error ? (
      <ApiErrorMessage error={error}>
        <p className="text-fg">{t("settings.models.not_saved")}</p>
      </ApiErrorMessage>
    ) : null;
  };

  // A current choice the list no longer has (its provider removed, its key failing) stays visible as
  // what is set, rather than an empty box that reads as "none".
  const withCurrent = (models: ModelRef[], current: ModelRef | null) => (current && !models.some((m) => sameModel(m, current)) ? [current, ...models] : models);
  const fallback = values.fallback;
  const addable = any.models.filter((m) => !fallback.some((f) => sameModel(f, m)));
  /** A fallback change, with where the focus goes if the control that had it is removed by it. */
  const changeFallback = (next: ModelRef[], focus: string[]) => {
    if (busy) return;
    focusNext.current = focus;
    void commit("fallback", next);
  };
  const moveUp = (from: number) => {
    const next = [...fallback];
    const [m] = next.splice(from, 1);
    next.splice(from - 1, 0, m);
    // Its own Move up goes when it reaches first place, and then its Remove is the neighbour.
    changeFallback(next, [from - 1 > 0 ? `up:${encode(m)}` : `rm:${encode(m)}`, `rm:${encode(m)}`]);
  };
  const remove = (at: number) => {
    const next = fallback[at + 1] ?? fallback[at - 1];
    changeFallback(
      fallback.filter((_, j) => j !== at),
      [...(next ? [`rm:${encode(next)}`] : []), "add"],
    );
  };
  const add = (m: ModelRef) => changeFallback([...fallback, m], ["add", `rm:${encode(m)}`]);
  const stopAdding = () => {
    focusNext.current = ["add"];
    setAdding(false);
  };

  // Once the list has been drawn again, the focus goes where the change said, or to the form when none of
  // those is there. Only set by a change made here, so a refusal that brings a row back moves nothing more.
  const shape = fallback.map(encode).join(" ");
  useEffect(() => {
    const wanted = focusNext.current;
    if (!wanted || !form.current) return;
    focusNext.current = null;
    const there = [...form.current.querySelectorAll<HTMLElement>("[data-focus]")];
    const target = wanted.map((key) => there.find((el) => el.dataset.focus === key)).find(Boolean) ?? form.current;
    if (!form.current.contains(document.activeElement) || document.activeElement === document.body || document.activeElement === form.current || !document.activeElement?.isConnected || target.dataset.focus === wanted[0]) target.focus();
  }, [shape, adding]);

  return (
    <div className="grid gap-stack-md">
      {/* A list that failed to load says so, rather than offering only what is set. */}
      {(tools.error ?? embeddings.error) && <ApiErrorMessage error={asErrorBody(tools.error ?? embeddings.error)} />}
      <div ref={form} tabIndex={-1} aria-busy={busy || undefined} className="grid min-w-0 gap-stack-md outline-none">
        <ModelField label={t("settings.models.assistant")} description={t("settings.models.assistant_help")} after={<BuilderModelWarning model={values.assistant?.model_name} />} refusal={refusal("assistant")}>
          {(p) => (
            <ModelSelect
              control={p}
              value={values.assistant}
              models={withCurrent(tools.data?.models ?? [], values.assistant)}
              label={label}
              provider={providerName}
              placeholder={t("settings.models.not_set")}
              builder
              busy={busy}
              reason={heldReason}
              onChange={(m) => void commit("assistant", m)}
            />
          )}
        </ModelField>
        <ModelField label={t("settings.models.new_agent")} description={t("settings.models.new_agent_help", { workspace: tenant.name })} refusal={refusal("newAgent")}>
          {(p) => (
            <ModelSelect
              control={p}
              value={values.newAgent}
              models={withCurrent(any.models, values.newAgent)}
              label={label}
              provider={providerName}
              placeholder={t("settings.models.not_set")}
              noDefault={t("settings.models.no_default")}
              busy={busy}
              reason={heldReason}
              onChange={(m) => void commit("newAgent", m)}
            />
          )}
        </ModelField>

        <fieldset className="grid min-w-0 gap-2">
          <legend className="mb-2 text-sm font-medium text-fg">{t("settings.models.fallback")}</legend>
          {fallback.length === 0 ? (
            <p className="text-sm text-fg-muted">{t("settings.models.fallback_none")}</p>
          ) : (
            <ol className="grid divide-y divide-border rounded-lg border border-border bg-surface" aria-label={t("settings.models.fallback_list")}>
              {fallback.map((m, i) => (
                <li key={encode(m)} className="flex min-h-control-md items-center gap-1 py-1.5 ps-inset-md pe-inline-xs text-sm text-fg">
                  <span className="min-w-0 flex-1 break-words">
                    {i + 1}. {label(m)}
                  </span>
                  {i > 0 && (
                    <Button size="icon" variant="ghost" data-focus={`up:${encode(m)}`} onClick={() => moveUp(i)} aria-disabled={busy || undefined} aria-describedby={heldReason} className={HELD} aria-label={t("settings.models.move_up", { model: label(m) })}>
                      <ArrowUp aria-hidden />
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    data-focus={`rm:${encode(m)}`}
                    onClick={() => remove(i)}
                    aria-disabled={busy || undefined}
                    aria-describedby={heldReason}
                    className={HELD}
                    aria-label={t("settings.models.remove", { model: label(m) })}
                  >
                    <X aria-hidden />
                  </Button>
                </li>
              ))}
            </ol>
          )}
          {addable.length > 0 &&
            (adding ? (
              <div className="flex flex-wrap items-end gap-2">
                <Field label={t("settings.models.fallback_add_label")} className="min-w-0 flex-1">
                  {(p) => (
                    <ModelSelect
                      control={p}
                      value={null}
                      models={addable}
                      label={label}
                      provider={providerName}
                      placeholder={t("settings.models.choose")}
                      busy={busy}
                      reason={heldReason}
                      defaultOpen
                      onChange={(m) => {
                        setAdding(false);
                        if (m) add(m);
                      }}
                    />
                  )}
                </Field>
                <Button variant="ghost" onClick={stopAdding}>
                  {t("ds.cancel")}
                </Button>
              </div>
            ) : (
              <div>
                <Button size="sm" variant="ghost" data-focus="add" onClick={() => !busy && setAdding(true)} aria-disabled={busy || undefined} aria-describedby={heldReason} className={HELD}>
                  <Plus aria-hidden />
                  {t("settings.models.fallback_add")}
                </Button>
              </div>
            ))}
          {refusal("fallback")}
        </fieldset>

        {defaults.embedding_model && (
          <ModelField label={t("settings.models.embedding")} description={t("settings.models.embedding_help")} refusal={refusal("embedding")}>
            {(p) => (
              <ModelSelect
                control={p}
                value={values.embedding}
                models={withCurrent(embeddings.data?.models ?? [], values.embedding)}
                label={label}
                provider={providerName}
                placeholder={t("settings.models.not_set")}
                busy={busy}
                reason={heldReason}
                onChange={(m) => void commit("embedding", m)}
              />
            )}
          </ModelField>
        )}
      </div>
    </div>
  );
}

/** A field, then what follows it (the builder warning) and its refusal, in place. */
function ModelField({ label, description, after, refusal, children }: { label: string; description: string; after?: ReactNode; refusal: ReactNode; children: Parameters<typeof Field>[0]["children"] }) {
  return (
    <div className="grid gap-2">
      <Field label={label} description={description}>
        {children}
      </Field>
      {after}
      {refusal}
    </div>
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
  /** Opened as it appears (Add a fallback: the list is what was asked for). */
  defaultOpen?: boolean;
  /** A save is running: the trigger stays focusable (`aria-disabled`) but opens nothing and chooses nothing. */
  busy: boolean;
  /** While held, the id of the line that says why (the section's status). */
  reason?: string;
  onChange(m: ModelRef | null): void;
}) {
  const value = props.value ? encode(props.value) : props.noDefault ? NO_DEFAULT : "";
  return (
    <Select
      value={value}
      defaultOpen={props.defaultOpen}
      onValueChange={(v) => {
        // A choice of what is already set saves nothing, and none is taken while a save runs.
        if (!props.busy && v !== value) props.onChange(v === NO_DEFAULT ? null : decode(v));
      }}
    >
      <SelectTrigger
        id={props.control.id}
        aria-describedby={[props.control["aria-describedby"], props.reason].filter(Boolean).join(" ") || undefined}
        aria-disabled={props.busy || undefined}
        className={cn("w-full", HELD)}
        // Held, the list does not open: Radix skips its own handler when ours prevents the default. Tab goes on.
        onPointerDown={(e) => props.busy && e.preventDefault()}
        onClick={(e) => props.busy && e.preventDefault()}
        onKeyDown={(e) => props.busy && e.key !== "Tab" && e.preventDefault()}
      >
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
