// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **AI & Tools** (design 6.6): the model, its fallbacks, its settings, the engine and its memory,
 * the tools, the agents used as tools, the limits, and the run settings.
 *
 * What a draft can set is what `updateAgentDraft` takes on oaf-api's published document: the model
 * and its fallbacks, its settings, the memory settings, the tools with their two switches, the
 * child agents, all three limits, the hosts it may reach, and whether the agent stays running or
 * keeps only a summary. A
 * published version shows everything it froze, read-only. Reasoning strategy, creativity and max
 * tokens are offered by the rule in `visibleModelSettings` (oaf-ui#52), with the engine read from
 * `listEngines`; the memory settings follow the same descriptor (`EngineSettings`). The hosts it may
 * reach are set on the draft under the run settings (`AllowedHosts`, oaf-ui#11); the engine itself
 * (oaf-ui#20) and runner labels (oaf-ui#25) are the two fields
 * still read-only, each with a ticket of its own. The secrets and
 * connections the agent may use, and whether each is assigned to it, are listed here too
 * (`TargetConnections`, OpenAgenticFramework#671), below the one HTTP connection its HTTP tools call
 * through (`HttpConnectionSetting`, OpenAgenticFramework#754).
 */
import { useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { useApi } from "../../api/react";
import { asErrorBody } from "../../api/errors";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/modelSettings.json";
import fieldWords from "../../i18n/lazy/agentFields.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { useProviderModels, useProviders } from "./catalogue";
import { ChildAgents } from "./ChildAgents";
import { EngineSettings } from "./EngineSettings";
import { FallbackModels, fallbackSummary } from "./FallbackModels";
import { MODEL_DEFAULTS_KEY, sortedByName } from "../m04/modelOptions";
import { ModelListContent } from "../m04/ModelListContent";
import { TargetConnections } from "../m05/TargetConnections";
import { HttpConnectionSetting } from "./HttpConnectionSetting";
import { LimitsSection } from "./LimitsSection";
import { RunSettingsSection } from "./RunSettingsSection";
import { useEngines } from "./engineGit";
import { MODEL_SETTINGS, creativityValid, maxTokensValid, reasoningModes, visibleModelSettings, type ModelInfo, type ModelSetting } from "./modelSettings";
import { NewerVersionsNotice } from "./NewerVersionsNotice";
import type { ProfileTabProps } from "./profile";
import { ToolPicker } from "./ToolPicker";

// The model settings' hints and errors load with this tab, not with the first page (oaf-ui#107), and
// so do the words for the fields oaf-ui#58 added.
addCatalogue(words);
addCatalogue(fieldWords);
addCatalogue(agentsScreenWords);

const SETTING_LABEL: Record<ModelSetting, string> = {
  reasoning_strategy: "agents.profile.reasoning_strategy",
  creativity: "agents.profile.creativity",
  max_tokens: "agents.profile.max_tokens",
};

/** The settings that hold a value, in display order: what a version froze, or what a draft stores. */
function heldSettings(held: Partial<Record<ModelSetting, string | number | null>>): ModelSetting[] {
  return MODEL_SETTINGS.filter((setting) => held[setting] != null && held[setting] !== "");
}

export function AiAndToolsTab(props: ProfileTabProps) {
  const t = useT();
  const id = useId();
  const { agent, version, values, setValues, editable, technicalLevel } = props;
  const frozen = agent.state === "published" ? version?.definition : undefined;
  const providers = useProviders();
  const client = useApi();
  // The workspace's fallback order, which `use_tenant` resolves to at publish: the engine warning
  // checks those models too. Only read while the draft uses it.
  const tenantDefaults = useQuery({
    queryKey: MODEL_DEFAULTS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/model-defaults");
      if (!data) throw error;
      return data;
    },
    enabled: !frozen && values.fallback === "use_tenant",
  });
  // The provider picked before a model of it is: the draft's model names its provider once chosen.
  const [picked, setPicked] = useState<string | null>(null);
  const providerId = picked ?? values.model?.provider_id ?? null;
  const models = useProviderModels(providerId);
  const modelInfo = models.data?.find((m) => m.model_name === values.model?.model_name);
  // The engine side, for a draft: its engine's descriptor from `listEngines`, `null` until known.
  const engines = useEngines();
  const engine = (engines.data?.items ?? []).find((e) => e.engine_id === values.engine?.engine_id && e.version === values.engine?.version);
  const engineSupports = engine ? new Set(engine.supported_settings) : null;
  const held = heldSettings({ reasoning_strategy: values.reasoningStrategy, creativity: values.creativity, max_tokens: values.maxTokens });
  const offered = visibleModelSettings(modelInfo, engineSupports);
  const editableSettings = MODEL_SETTINGS.filter((s) => offered.includes(s) || held.includes(s));
  // Read-only: what a version froze, or what a draft stores.
  const readOnlySettings = frozen ? heldSettings(frozen.model) : held;
  const readOnlyValue = (setting: ModelSetting) =>
    frozen ? String(frozen.model[setting]) : setting === "reasoning_strategy" ? values.reasoningStrategy : setting === "creativity" ? values.creativity : values.maxTokens;
  const providerName = (pid: string) => providers.data?.find((p) => p.id === pid)?.name ?? pid;

  return (
    <div className="grid gap-6">
      <section aria-labelledby={`${id}-model`} className="grid gap-4 rounded-lg border border-border bg-surface p-4">
        <h2 id={`${id}-model`} className="text-base font-semibold">
          {t("agents.profile.model")}
        </h2>
        {providers.isError && <ApiErrorMessage error={asErrorBody(providers.error)} />}
        {models.isError && <ApiErrorMessage error={asErrorBody(models.error)} />}
        {editable ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("agents.profile.provider")}>
              {(p) => (
                <Select
                  value={providerId ?? ""}
                  onValueChange={(pid) => {
                    setPicked(pid);
                    setValues((v) => (v.model?.provider_id === pid ? v : { ...v, model: null, reasoningStrategy: "" }));
                  }}
                >
                  <SelectTrigger id={p.id}>
                    <SelectValue placeholder={t("ds.select.placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {sortedByName(providers.data ?? [], (provider) => provider.name).map((provider) => (
                      <SelectItem key={provider.id} value={provider.id}>
                        {provider.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <ModelSelect
              providerId={providerId}
              value={values.model?.model_name ?? ""}
              names={sortedByName((models.data ?? []).map((m) => m.model_name), (name) => name)}
              onChange={(name) => {
                if (!providerId) return;
                // A reasoning strategy the new model lacks would be refused at publish
                // (`agent.model_lacks_capability`), so it is dropped with the model change. The
                // stored one comes back when a model that has it is chosen again, so switching away
                // and back does not clear a value nobody touched.
                const modes = reasoningModes(models.data?.find((m) => m.model_name === name));
                setValues((v) => ({
                  ...v,
                  model: { provider_id: providerId, model_name: name },
                  reasoningStrategy: [v.reasoningStrategy, agent.reasoning_strategy ?? ""].find((mode) => mode !== "" && modes.includes(mode)) ?? "",
                }));
              }}
            />
            {editableSettings.length > 0 && (
              <ModelSettingsFields
                settings={editableSettings}
                reasoningChoosable={offered.includes("reasoning_strategy")}
                model={modelInfo}
                reasoningStrategy={values.reasoningStrategy}
                creativity={values.creativity}
                maxTokens={values.maxTokens}
                onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
              />
            )}
            <FallbackModels fallback={values.fallback} onChange={(fallback) => setValues((v) => ({ ...v, fallback }))} />
          </div>
        ) : (
          <dl className={DETAILS_CLASS}>
            <Row label={t("agents.profile.model")}>
              {values.model ? (
                <>
                  <span className="font-mono text-xs">{values.model.model_name}</span>
                  <span className="text-fg-muted"> · {providerName(values.model.provider_id)}</span>
                </>
              ) : (
                t("agents.profile.no_model")
              )}
            </Row>
            {/* A version shows what it froze; a draft read-only shows its own choice, which is the
                one thing the frozen list cannot say — "use the workspace's" and "none" both freeze
                as an empty list. */}
            <Row label={t("agents.profile.fallback")}>
              {frozen
                ? frozen.model.fallback.length === 0
                  ? t("agents.profile.no_fallback")
                  : frozen.model.fallback.map((f) => `${f.model_name} (${providerName(f.provider_id)})`).join(", ")
                : fallbackSummary(values.fallback, t)}
            </Row>
            {readOnlySettings.map((setting) => (
              <Row key={setting} label={t(SETTING_LABEL[setting])}>
                {readOnlyValue(setting)}
              </Row>
            ))}
          </dl>
        )}
      </section>

      <EngineSettings
        {...props}
        providerProtocol={providers.data?.find((p) => p.id === values.model?.provider_id)?.protocol ?? null}
        fallbackProtocols={
          (values.fallback === "use_tenant" ? (tenantDefaults.data?.fallback_order ?? []) : values.fallback).flatMap(
            (m) => providers.data?.find((p) => p.id === m.provider_id)?.protocol ?? [],
          )
        }
      />

      <ToolPicker
        tools={values.tools}
        editable={editable}
        technical={technicalLevel === "technical"}
        onChange={(tools) => setValues((v) => ({ ...v, tools }))}
      />

      <ChildAgents
        agentId={agent.id}
        chosen={values.childAgents}
        frozen={frozen?.child_agents}
        editable={editable}
        onChange={(childAgents) => setValues((v) => ({ ...v, childAgents }))}
      />
      <NewerVersionsNotice agentId={agent.id} />

      <HttpConnectionSetting
        agentId={agent.id}
        connections={values.connections}
        editable={editable}
        onChange={(connections) => setValues((v) => ({ ...v, connections }))}
      />

      <TargetConnections kind="agent" id={agent.id} named={agent.connections ?? []} />

      <LimitsSection {...props} />

      <RunSettingsSection {...props} />
    </div>
  );
}

function ModelSelect(props: { providerId: string | null; value: string; names: string[]; onChange(name: string): void }) {
  const t = useT();
  const none = props.providerId !== null && props.names.length === 0;
  return (
    <Field label={t("agents.profile.model")} error={none ? t("agents.try.no_models") : undefined}>
      {(p) => (
        <Select value={props.value} onValueChange={props.onChange} disabled={props.providerId === null || none}>
          <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]}>
            <SelectValue placeholder={t("ds.select.placeholder")} />
          </SelectTrigger>
          <ModelListContent items={props.names.map((name) => ({ value: name, name }))} selected={props.value} />
        </Select>
      )}
    </Field>
  );
}

type SettingsPatch = Partial<{ reasoningStrategy: string; creativity: string; maxTokens: string }>;

/**
 * The model settings a draft can set: each one where `visibleModelSettings` offers it, or where the
 * draft already holds a value. A reasoning strategy held but not offered (the engine does not
 * declare it, or the model has no modes) can only be kept or cleared, not changed.
 */
function ModelSettingsFields(props: {
  settings: ModelSetting[];
  reasoningChoosable: boolean;
  model: ModelInfo | undefined;
  reasoningStrategy: string;
  creativity: string;
  maxTokens: string;
  onChange(patch: SettingsPatch): void;
}) {
  const t = useT();
  const NONE = "__none__";
  // A stored mode the model no longer lists is kept as an option, so it shows and can be cleared.
  const modes = props.reasoningChoosable ? reasoningModes(props.model) : [];
  const options = props.reasoningStrategy && !modes.includes(props.reasoningStrategy) ? [...modes, props.reasoningStrategy] : modes;
  return (
    <>
      {props.settings.includes("reasoning_strategy") && (
        <Field label={t("agents.profile.reasoning_strategy")}>
          {(p) => (
            <Select value={props.reasoningStrategy || NONE} onValueChange={(mode) => props.onChange({ reasoningStrategy: mode === NONE ? "" : mode })}>
              <SelectTrigger id={p.id}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t("agents.profile.reasoning_none")}</SelectItem>
                {options.map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    {mode}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      {props.settings.includes("creativity") && (
        <Field
          label={t("agents.profile.creativity")}
          description={t("agents.profile.creativity_hint")}
          error={creativityValid(props.creativity) ? undefined : t("agents.profile.creativity_invalid")}
        >
          {(p) => <Input {...p} inputMode="decimal" value={props.creativity} onChange={(e) => props.onChange({ creativity: e.target.value })} />}
        </Field>
      )}
      {props.settings.includes("max_tokens") && (
        <Field
          label={t("agents.profile.max_tokens")}
          description={t("agents.profile.max_tokens_hint")}
          error={maxTokensValid(props.maxTokens) ? undefined : t("agents.profile.max_tokens_invalid")}
        >
          {(p) => <Input {...p} inputMode="numeric" value={props.maxTokens} onChange={(e) => props.onChange({ maxTokens: e.target.value })} />}
        </Field>
      )}
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={DETAILS_ROW_CLASS}>
      <dt className="text-fg-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
