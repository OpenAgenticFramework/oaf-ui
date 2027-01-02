// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The picker for the assistant's own model (M15 rule 2; M04 section 3).
 *
 * - **One list, every provider.** A Provider box that opened on the current default's provider hid
 *   every other provider's models until it was switched: with OpenRouter set, a workspace's Ollama
 *   models were on no list anybody saw. Every model that can use tools is one searchable list,
 *   grouped by provider and maker, recommended builder models on top. A small model is offered with
 *   the warning, not hidden.
 * - **Only models that can use tools are offered.** The list is `listModels?capability=tools`
 *   (`modelOptionsQuery`, shared with the workspace's model settings), so a model the assistant
 *   would refuse never reaches the choice; M04 refuses one anyway
 *   (`model.capability_missing`), and that refusal is shown by its catalogue text.
 * - **Only the assistant's default changes.** `setModelDefaults` replaces `assistant_model`,
 *   `new_agent_model` and `fallback_order` in one write, so the other two are read first and sent
 *   back as they were; `embedding_model` is left out of the body, which keeps it (M04: replaced only
 *   when the body names it).
 * - Choosing needs `provider.manage`; the place shows a plain "ask an admin" instead of this picker
 *   to anybody `listRoles` does not give it.
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Select, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { LoadingLabel } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import busyWords from "../../i18n/lazy/builderBusy.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { MODEL_DEFAULTS_KEY, modelOptionsQuery } from "../m04/modelOptions";
import { STATUS_KEY, type ModelRef } from "./assistant";
import { BuilderModelWarning } from "./BuilderModelWarning";
import { ModelListContent } from "../m04/ModelListContent";
import { RECOMMENDED_BUILDER_MODELS, isRecommendedBuilderModel, sameModel } from "./builderModel";

addCatalogue(busyWords);
addCatalogue(assistantScreenWords);

export function AssistantModelPicker({
  current,
  prefer,
  onSaved,
}: {
  current?: ModelRef;
  /** A provider just added: one of its models is selected once its models are listed. */
  prefer?: string;
  /** Called after the new model is saved, e.g. to close the place the picker opened in. */
  onSaved?(): void;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const { data: options, isFetching } = useSuspenseQuery(modelOptionsQuery(client, "tools"));
  const providerName = (id: string) => options.names.get(id) ?? id;

  // **What is selected is worked out on every render, not frozen at mount** (oaf-ui#120). The
  // picker can mount on a cached list that is about to be read again (a provider was just added
  // while it was away). Only what the person picks is state; until they pick, it is a model of the
  // provider just added, else the current default, else a recommended model, else the first listed.
  const [picked, setPicked] = useState<string | null>(null);
  const listed = (v: string | null | undefined): v is string => !!v && options.models.some((m) => encode(m) === v);
  const suggest = (pool: ModelRef[]) => RECOMMENDED_BUILDER_MODELS.map((r) => pool.find((m) => sameModel(m.model_name, r))).find(Boolean) ?? pool[0];
  const fromPreferred = options.models.filter((m) => m.provider_id === prefer);
  const fallback =
    fromPreferred.length > 0 ? suggest(fromPreferred) : current && listed(encode(current)) ? current : suggest(options.models);
  const value = listed(picked) ? picked : fallback ? encode(fallback) : "";
  const chosen = value ? decode(value) : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  // A list held from before a provider was added is shown while it is read again: an empty one says
  // nothing about the provider just added until that read is back (OpenAgenticFramework#704).
  if (options.models.length === 0 && isFetching)
    return (
      <LoadingLabel />
    );
  if (options.models.length === 0) return <p className="text-sm text-fg-muted">{t("assistant.model_picker.none")}</p>;

  const save = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      const read = await client.GET("/v1/model-defaults");
      if (!read.data) throw read.error;
      const { data, error: refused } = await client.PUT("/v1/model-defaults", {
        body: {
          assistant_model: chosen,
          new_agent_model: read.data.new_agent_model ?? null,
          fallback_order: read.data.fallback_order ?? [],
        },
      });
      if (!data) throw refused;
      // The status decides what the place shows next: ready, or still not.
      queryClient.setQueryData(MODEL_DEFAULTS_KEY, data);
      await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
      onSaved?.();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form
      onSubmit={(e) => {
        e.preventDefault();
        if (chosen && !busy) void save();
      }}
    >
      {error && <ApiErrorMessage error={error} />}
      <Field label={t("assistant.model_picker.model")} description={t("assistant.model_picker.help")}>
        {(p) => (
          <Select value={value} onValueChange={setPicked}>
            <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
              <SelectValue placeholder={t("assistant.model_picker.choose")} />
            </SelectTrigger>
            <ModelListContent
              items={options.models.map((m) => ({
                value: encode(m),
                name: m.model_name,
                context: providerName(m.provider_id),
                text: `${m.model_name} (${providerName(m.provider_id)})`,
              }))}
              selected={value}
              isRecommended={isRecommendedBuilderModel}
            />
          </Select>
        )}
      </Field>
      <BuilderModelWarning model={chosen?.model_name} />
      <p className="text-sm text-fg-muted">{t("assistant.model_picker.agents_note")}</p>
      <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.saving")} disabledReason={!chosen ? t("builder_busy.choose_model_first") : undefined}>
        {t("assistant.model_picker.save")}
      </Button>
    </Form>
  );
}

/** A model as the select holds it: both halves, so two providers serving one name stay apart. */
const encode = (m: ModelRef) => JSON.stringify([m.provider_id, m.model_name]);
const decode = (v: string): ModelRef => {
  const [provider_id, model_name] = JSON.parse(v) as [string, string];
  return { provider_id, model_name };
};
