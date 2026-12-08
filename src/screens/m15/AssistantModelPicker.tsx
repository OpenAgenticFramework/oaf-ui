// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The provider and model picker for the assistant's own model (M15 rule 2; M04 section 3).
 *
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { MODEL_DEFAULTS_KEY, modelOptionsQuery, sortedByName } from "../m04/modelOptions";
import { STATUS_KEY, type ModelRef } from "./assistant";
import { BuilderModelWarning, RecommendedLabel } from "./BuilderModelWarning";
import { RECOMMENDED_BUILDER_MODELS, sameModel } from "./builderModel";

export function AssistantModelPicker({ current, prefer }: { current?: ModelRef; /** A provider just added: selected once its models are listed. */ prefer?: string }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const { data: options, isFetching } = useSuspenseQuery(modelOptionsQuery(client, "tools"));

  // Providers by the name shown; the models come sorted by name from `modelOptionsQuery`.
  const providerIds = sortedByName([...new Set(options.models.map((m) => m.provider_id))], (id) => options.names.get(id) ?? id);
  // **What is selected is worked out on every render, not frozen at mount** (oaf-ui#120). The
  // picker can mount on a cached list that is about to be read again (a provider was just added
  // while it was away), so a choice fixed at mount pointed at a provider the fresh list no longer
  // led with, or at none: an empty Provider box and an empty Model list. Only what the person picks
  // is state; until they pick, it is the provider just added, else the current default's, else the
  // first listed.
  const [pickedProvider, setPickedProvider] = useState<string | null>(null);
  const [pickedModel, setPickedModel] = useState<string | null>(null);
  const listed = (id: string | null | undefined): id is string => !!id && providerIds.includes(id);
  const providerId = listed(pickedProvider) ? pickedProvider : listed(prefer) ? prefer : listed(current?.provider_id) ? current.provider_id : (providerIds[0] ?? "");
  const offered = options.models.filter((m) => m.provider_id === providerId);
  // The most preferred recommended builder model the provider offers is chosen to begin with, else
  // the first offered: one click to accept, and the choice is still the person's — nothing is written
  // until they press the button.
  const suggested = RECOMMENDED_BUILDER_MODELS.map((r) => offered.find((m) => sameModel(m.model_name, r))).find(Boolean) ?? offered[0];
  const modelName = pickedModel && offered.some((m) => m.model_name === pickedModel) ? pickedModel : (suggested?.model_name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  // A list held from before a provider was added is shown while it is read again: an empty one says
  // nothing about the provider just added until that read is back (OpenAgenticFramework#704).
  if (providerIds.length === 0 && isFetching)
    return (
      <p role="status" className="text-sm text-fg-muted">
        {t("shell.loading")}
      </p>
    );
  if (providerIds.length === 0) return <p className="text-sm text-fg-muted">{t("assistant.model_picker.none")}</p>;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const read = await client.GET("/v1/model-defaults");
      if (!read.data) throw read.error;
      const { data, error: refused } = await client.PUT("/v1/model-defaults", {
        body: {
          assistant_model: { provider_id: providerId, model_name: modelName },
          new_agent_model: read.data.new_agent_model ?? null,
          fallback_order: read.data.fallback_order ?? [],
        },
      });
      if (!data) throw refused;
      // The status decides what the place shows next: ready, or still not.
      queryClient.setQueryData(MODEL_DEFAULTS_KEY, data);
      await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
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
        if (modelName && !busy) void save();
      }}
    >
      {error && <ApiErrorMessage error={error} />}
      <Field label={t("assistant.model_picker.provider")}>
        {(p) => (
          <Select
            value={providerId}
            onValueChange={(v) => {
              setPickedProvider(v);
              setPickedModel(null);
            }}
          >
            <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {providerIds.map((id) => (
                <SelectItem key={id} value={id}>
                  {options.names.get(id) ?? id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("assistant.model_picker.model")} description={t("assistant.model_picker.help")}>
        {(p) => (
          <Select
            value={modelName}
            onValueChange={(v) => {
              // A model is picked for the provider on screen: hold that provider too.
              setPickedProvider(providerId);
              setPickedModel(v);
            }}
          >
            <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
              <SelectValue placeholder={t("assistant.model_picker.choose")} />
            </SelectTrigger>
            <SelectContent>
              {offered.map((m) => (
                <SelectItem key={m.model_name} value={m.model_name}>
                  {m.model_name}
                  <RecommendedLabel model={m.model_name} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <BuilderModelWarning model={modelName} />
      <p className="text-sm text-fg-muted">{t("assistant.model_picker.agents_note")}</p>
      <Button type="submit" className="w-fit" disabled={busy || !modelName}>
        {t("assistant.model_picker.save")}
      </Button>
    </Form>
  );
}
