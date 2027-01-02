// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The assistant's place while the status is `needs_provider` (M15 rule 2; design 7.1): the short
 * provider form — pick a provider and paste a key, or point at a local Ollama — and then the model
 * the assistant should use.
 *
 * **Two steps, because the service needs both.** `needs_provider` is what M15 answers with no
 * provider *and* with providers but no assistant default (oaf-api#484 rulings 1). So a workspace
 * with no working provider gets M04's own form (`ProviderForm`, inline), and one with a working
 * provider gets the model picker, with the form one click away for another provider. Once a model
 * is chosen the status reads `ready` and the place moves on to the conversation.
 *
 * **Permission-gated.** Both writes need `provider.manage` (M04 section 3). Anybody `listRoles` does
 * not give it is told, plainly, to ask an admin, and is shown no form they would only be refused.
 */
import { TriangleAlert } from "lucide-react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { walkPages } from "../../api/paging";
import { useApi, useMyActions } from "../../api/react";
import { LockLine } from "../../ds/patterns/LockLine";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { PROVIDERS_KEY, ProviderForm, type SaveNotice } from "../connections/ProviderForm";
import { AssistantModelPicker } from "./AssistantModelPicker";
import { PROVIDER_MANAGE } from "./assistant";

addCatalogue(assistantScreenWords);

export default function ProviderFormGate() {
  const t = useT();
  const mayManage = useMyActions().has(PROVIDER_MANAGE);
  if (!mayManage) {
    return (
      <section aria-labelledby="assistant-needs-provider" className="grid gap-2">
        <h2 id="assistant-needs-provider" className="text-lg font-semibold">
          {t("assistant.needs_provider.title")}
        </h2>
        {/* Blocked for this role (feedback states, blocked B): the lock, and who can do it. */}
        <div>
          <LockLine message={t("assistant.needs_provider.ask_admin")} />
        </div>
      </section>
    );
  }
  return <ManageGate />;
}

function ManageGate() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const providers = useSuspenseQuery({
    queryKey: PROVIDERS_KEY,
    // Every page, as the Providers screen reads the same key: a short or empty first page with more
    // after it must not ask for a provider when a working one is further on.
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/providers", { params: { query: { limit: 100, cursor } } });
        if (!data) throw error;
        return data;
      }),
  }).data;
  const working = providers.some((p) => p.status === "ok");
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<SaveNotice | null>(null);
  // The provider just added is the one the model step selects (oaf-ui#120).
  const [added, setAdded] = useState<string | undefined>(undefined);

  if (!working || adding) {
    return (
      <section className="grid gap-3">
        {notice && (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm text-danger">
            <TriangleAlert aria-hidden className="mt-0.5 size-icon-sm flex-none" />
            {t(notice.key, notice.vars)}
          </p>
        )}
        <ProviderForm
          mode="create"
          inline
          description={t("assistant.needs_provider.body")}
          onCancel={working ? () => setAdding(false) : undefined}
          onDone={(_notice, created) => {
            if (created && !created.test.ok) {
              // Stored and not working: the form stays, and says why.
              setNotice({ key: "assistant.needs_provider.added_refused", vars: { name: created.name } });
              return;
            }
            setNotice(null);
            if (created) setAdded(created.id);
            setAdding(false);
            // The models it brought, and the status, are what the next step reads.
            void queryClient.invalidateQueries({ queryKey: ["assistant"] });
          }}
        />
      </section>
    );
  }

  return (
    <section aria-labelledby="assistant-pick-model" className="grid gap-3">
      <h2 id="assistant-pick-model" className="text-lg font-semibold">
        {t("assistant.needs_provider.pick_model_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("assistant.needs_provider.pick_model_body")}</p>
      <AssistantModelPicker prefer={added} />
      <button type="button" className="w-fit text-sm text-accent underline-offset-4 hover:underline" onClick={() => setAdding(true)}>
        {t("assistant.needs_provider.add_another")}
      </button>
    </section>
  );
}
