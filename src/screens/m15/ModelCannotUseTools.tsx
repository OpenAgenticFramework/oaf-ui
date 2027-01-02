// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The assistant's place while the status is `model_cannot_use_tools` (M15 rule 2; 6.7): the
 * workspace's assistant model cannot call tools, so it cannot build anything. The place says so in
 * the contract's own words — "This model can't use tools, so it can't build for you. Pick another."
 * — names the model, and offers the provider and model picker (or a new provider, through M04's
 * form). Choosing needs `provider.manage`; anybody else is told to ask an admin.
 *
 * This and the provider form are the only model pickers on Home: the assistant cannot work until one
 * is chosen. Afterwards the model is changed in Settings → Models (oaf-ui#109).
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useMyActions } from "../../api/react";
import { Banner } from "../../ds/patterns/Banner";
import { LockLine } from "../../ds/patterns/LockLine";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { ProviderForm } from "../connections/ProviderForm";
import { AssistantModelPicker } from "./AssistantModelPicker";
import { PROVIDER_MANAGE, type ModelRef } from "./assistant";

addCatalogue(assistantScreenWords);

export default function ModelCannotUseTools({ model }: { model: ModelRef }) {
  const t = useT();
  const queryClient = useQueryClient();
  const mayManage = useMyActions().has(PROVIDER_MANAGE);
  const [adding, setAdding] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  // The provider just added is the one the picker selects (oaf-ui#120).
  const [added, setAdded] = useState<string | undefined>(undefined);
  return (
    <section aria-labelledby="assistant-cannot-use-tools" className="grid gap-3">
      <h2 id="assistant-cannot-use-tools" className="text-lg font-semibold">
        {t("assistant.cannot_use_tools.title")}
      </h2>
      <p role="status" className="text-sm text-fg">
        {t("assistant.cannot_use_tools.body")}
      </p>
      <p className="text-sm text-fg-muted">{t("assistant.cannot_use_tools.current", { model: model.model_name })}</p>
      {!mayManage ? (
        <div>
          <LockLine message={t("assistant.cannot_use_tools.ask_admin")} />
        </div>
      ) : adding ? (
        <>
        {refused !== null && (
          <Banner tone="danger" urgent title={t("assistant.needs_provider.added_refused", { name: refused })} />
        )}
        <ProviderForm
          mode="create"
          inline
          description={t("assistant.needs_provider.body")}
          onCancel={() => setAdding(false)}
          onDone={(_notice, created) => {
            if (created && !created.test.ok) {
              setRefused(created.name);
              return;
            }
            setRefused(null);
            if (created) setAdded(created.id);
            setAdding(false);
            void queryClient.invalidateQueries({ queryKey: ["assistant"] });
          }}
        />
        </>
      ) : (
        <>
          <AssistantModelPicker current={model} prefer={added} />
          <button type="button" className="w-fit text-sm text-accent underline-offset-4 hover:underline" onClick={() => setAdding(true)}>
            {t("assistant.needs_provider.add_another")}
          </button>
        </>
      )}
    </section>
  );
}
