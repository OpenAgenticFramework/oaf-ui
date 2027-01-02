// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **If the model fails** (`fallback`, oaf-ui#58): which models answer when the chosen one cannot.
 *
 * Three states, and the middle one is the reason this is a choice and not a list:
 *
 * - `"use_tenant"` — the workspace's own fallback list, which is the default.
 * - a list — this agent's own, tried in order, at most `MAX_FALLBACK_MODELS`.
 * - an **empty** list — this agent has no fallback at all, so a run fails when its model does.
 *
 * `"use_tenant"` and `[]` are different requests and the API tells them apart, so the control has to
 * as well: an empty list reached by removing every row must not quietly mean "use the workspace's".
 *
 * A row is editable in place rather than only addable, so a wrong provider can be corrected without
 * removing the row. A row with no model yet is held by the save gate (`fallbackValid`): sending it
 * would be a 422 on a field the person can see and fix.
 */
import { Plus, Trash2 } from "lucide-react";
import { useId } from "react";
import { Button } from "../../ds/components/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { ModelListContent } from "../m04/ModelListContent";
import { sortedByName } from "../m04/modelOptions";
import { useProviderModels, useProviders } from "./catalogue";
import { fallbackValid, MAX_FALLBACK_MODELS, type FallbackChoice, type ModelChoice } from "./draft";

addCatalogue(feedbackWords);
addCatalogue(agentsScreenWords);

const TENANT = "use_tenant";
const OWN = "own";

/** The draft's fallback in one line, for the read-only view. */
export function fallbackSummary(fallback: FallbackChoice, t: (key: string) => string): string {
  if (fallback === TENANT) return t("agents.profile.fallback_tenant");
  if (fallback.length === 0) return t("agents.profile.fallback_empty");
  return fallback.map((m) => m.model_name).join(", ");
}

export function FallbackModels({ fallback, onChange }: { fallback: FallbackChoice; onChange(fallback: FallbackChoice): void }) {
  const t = useT();
  const id = useId();
  const providers = useProviders();
  const own = fallback === TENANT ? null : fallback;
  const set = (next: ModelChoice[]) => onChange(next);
  return (
    <div className="grid gap-3 sm:col-span-2">
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t("agents.profile.fallback")}</legend>
        <p className="text-sm text-fg-muted">{t("agents.profile.fallback_hint")}</p>
        {[TENANT, OWN].map((option) => (
          <label key={option} className="inline-flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`${id}-fallback`}
              value={option}
              className="size-4 accent-accent"
              checked={option === TENANT ? own === null : own !== null}
              // Switching to this agent's own starts from whatever it already had, or from empty.
              onChange={() => onChange(option === TENANT ? TENANT : (own ?? []))}
            />
            {t(option === TENANT ? "agents.profile.fallback_tenant" : "agents.profile.fallback_own")}
          </label>
        ))}
      </fieldset>
      {own !== null && (
        <div className="grid gap-2">
          {own.length === 0 && <p className="text-sm text-fg-muted">{t("agents.profile.fallback_empty")}</p>}
          {own.map((model, i) => (
            <FallbackRow
              key={i}
              index={i}
              model={model}
              providers={providers.data ?? []}
              onChange={(next) => set(own.map((held, j) => (j === i ? next : held)))}
              onRemove={() => set(own.filter((_, j) => j !== i))}
            />
          ))}
          {own.length >= MAX_FALLBACK_MODELS ? (
            <p className="text-sm text-fg-muted">{t("agents.profile.fallback_full", { max: MAX_FALLBACK_MODELS })}</p>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="w-fit"
              // A new row names the first provider and no model yet; the gate holds the save until
              // one is chosen, rather than this control inventing a model nobody picked.
              onClick={() => set([...own, { provider_id: sortedByName(providers.data ?? [], (p) => p.name)[0]?.id ?? "", model_name: "" }])}
              disabledReason={(providers.data ?? []).length === 0 ? t("agent_feedback.connect_provider_first") : undefined}
            >
              <Plus aria-hidden />
              {t("agents.profile.fallback_add")}
            </Button>
          )}
          {/* The save gate reads `fallbackValid`, so this message and the gate cannot disagree. */}
          {!fallbackValid(own) && (
            <p role="alert" className="text-sm text-danger">
              {t("agents.profile.fallback_incomplete")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function FallbackRow({
  index,
  model,
  providers,
  onChange,
  onRemove,
}: {
  index: number;
  model: ModelChoice;
  providers: { id: string; name: string }[];
  onChange(model: ModelChoice): void;
  onRemove(): void;
}) {
  const t = useT();
  const id = useId();
  const models = useProviderModels(model.provider_id === "" ? null : model.provider_id);
  const names = sortedByName((models.data ?? []).map((m) => m.model_name), (name) => name);

  // Each row's labels name the row, not just "Provider" and "Model": the model chosen above is on
  // the same screen under those names, and two controls with one name is one name nobody can use.
  return (
    <div className="flex flex-wrap items-end gap-2" data-testid="fallback-row">
      <div className="grid gap-stack-sm">
        <label htmlFor={`${id}-provider`} className="text-sm font-medium">
          {t("agents.profile.fallback_row_provider", { n: index + 1 })}
        </label>
        <Select
          value={model.provider_id}
          // The model belongs to the provider, so changing one clears the other rather than leaving
          // a pair the catalogue cannot resolve.
          onValueChange={(provider_id) => onChange({ provider_id, model_name: "" })}
        >
          <SelectTrigger id={`${id}-provider`}>
            <SelectValue placeholder={t("ds.select.placeholder")} />
          </SelectTrigger>
          <SelectContent>
            {sortedByName(providers, (p) => p.name).map((provider) => (
              <SelectItem key={provider.id} value={provider.id}>
                {provider.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-stack-sm">
        <label htmlFor={`${id}-model`} className="text-sm font-medium">
          {t("agents.profile.fallback_row_model", { n: index + 1 })}
        </label>
        <Select value={model.model_name} onValueChange={(model_name) => onChange({ ...model, model_name })} disabled={names.length === 0}>
          <SelectTrigger id={`${id}-model`}>
            <SelectValue placeholder={t("ds.select.placeholder")} />
          </SelectTrigger>
          <ModelListContent items={names.map((name) => ({ value: name, name }))} selected={model.model_name} />
        </Select>
      </div>
      <Button variant="ghost" size="sm" onClick={onRemove} aria-label={t("agents.profile.fallback_remove", { n: index + 1 })}>
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}
