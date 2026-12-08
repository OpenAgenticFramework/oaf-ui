// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **AI & Tools** (design 6.6): the model, its settings, the engine, the tools, the agents used as
 * tools, the limits, and the run settings a version freezes (output schema, allowed hosts, runner
 * labels, summary-only).
 *
 * What a draft can set is what `updateAgentDraft` takes on oaf-api's published document: the model,
 * conversation memory, the tools with their two switches, and the run time. A published version
 * shows everything it froze, read-only. Reasoning strategy, creativity and max tokens appear only
 * where the model and the engine both support them (`visibleModelSettings`). The secrets and
 * connections the agent may use, and whether each is assigned to it, are listed here too
 * (`TargetConnections`, OpenAgenticFramework#671), below the one HTTP connection its HTTP tools call
 * through (`HttpConnectionSetting`, OpenAgenticFramework#754).
 */
import { useId, useState, type ReactNode } from "react";
import { asErrorBody } from "../../api/errors";
import { Field } from "../../ds/components/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { useProviderModels, useProviders } from "./catalogue";
import { EngineSettings } from "./EngineSettings";
import { sortedByName } from "../m04/modelOptions";
import { TargetConnections } from "../m05/TargetConnections";
import { HttpConnectionSetting } from "./HttpConnectionSetting";
import { LimitsSection } from "./LimitsSection";
import { visibleModelSettings, type ModelSetting } from "./modelSettings";
import { NewerVersionsNotice } from "./NewerVersionsNotice";
import type { FrozenAgent, ProfileTabProps } from "./profile";
import { ToolPicker } from "./ToolPicker";

const SETTING_LABEL: Record<ModelSetting, string> = {
  reasoning_strategy: "agents.profile.reasoning_strategy",
  creativity: "agents.profile.creativity",
  max_tokens: "agents.profile.max_tokens",
};

/** The settings a frozen definition carries, which publish checked against the engine's descriptor. */
function frozenSettings(definition: FrozenAgent): Set<string> {
  const m = definition.model;
  return new Set(
    [
      m.reasoning_strategy != null && "reasoning_strategy",
      m.creativity != null && "creativity",
      m.max_tokens != null && "max_tokens",
    ].filter((name): name is string => typeof name === "string"),
  );
}

export function AiAndToolsTab(props: ProfileTabProps) {
  const t = useT();
  const id = useId();
  const { agent, version, values, setValues, editable, technicalLevel } = props;
  const frozen = agent.state === "published" ? version?.definition : undefined;
  const providers = useProviders();
  // The provider picked before a model of it is: the draft's model names its provider once chosen.
  const [picked, setPicked] = useState<string | null>(null);
  const providerId = picked ?? values.model?.provider_id ?? null;
  const models = useProviderModels(providerId);
  const modelInfo = models.data?.find((m) => m.model_name === values.model?.model_name);
  // The engine side: a draft has no descriptor to ask (null), a version has what publish checked.
  const shownSettings = visibleModelSettings(modelInfo, frozen ? frozenSettings(frozen) : null);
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
                    setValues((v) => (v.model?.provider_id === pid ? v : { ...v, model: null }));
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
              onChange={(name) => providerId && setValues((v) => ({ ...v, model: { provider_id: providerId, model_name: name } }))}
            />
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
            {frozen && (
              <Row label={t("agents.profile.fallback")}>
                {frozen.model.fallback.length === 0
                  ? t("agents.profile.no_fallback")
                  : frozen.model.fallback.map((f) => `${f.model_name} (${providerName(f.provider_id)})`).join(", ")}
              </Row>
            )}
            {frozen &&
              shownSettings.map((setting) => (
                <Row key={setting} label={t(SETTING_LABEL[setting])}>
                  {String(frozen.model[setting])}
                </Row>
              ))}
          </dl>
        )}
      </section>

      <EngineSettings {...props} />

      <ToolPicker
        tools={values.tools}
        editable={editable}
        technical={technicalLevel === "technical"}
        onChange={(tools) => setValues((v) => ({ ...v, tools }))}
      />

      {frozen && frozen.child_agents.length > 0 && (
        <section aria-labelledby={`${id}-children`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
          <h2 id={`${id}-children`} className="text-base font-semibold">
            {t("agents.profile.child_agents")}
          </h2>
          <ul className="grid gap-1 text-sm">
            {frozen.child_agents.map((child) => (
              <li key={child.agent_id}>
                <Link href={`/agents/${encodeURIComponent(child.agent_id)}`} className="text-accent underline-offset-4 hover:underline">
                  {child.agent_id}
                </Link>{" "}
                <span className="text-fg-muted">{t("agents.profile.pinned_version", { version: child.version })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <NewerVersionsNotice agentId={agent.id} />

      <HttpConnectionSetting
        agentId={agent.id}
        connections={values.connections}
        editable={editable}
        onChange={(connections) => setValues((v) => ({ ...v, connections }))}
      />

      <TargetConnections kind="agent" id={agent.id} named={agent.connections ?? []} />

      <LimitsSection {...props} />

      {frozen && <RunSettings frozen={frozen} technical={technicalLevel === "technical"} />}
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
          <SelectContent>
            {props.names.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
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

/** What a version froze about where and how it runs (design 6.10). */
function RunSettings({ frozen, technical }: { frozen: FrozenAgent; technical: boolean }) {
  const t = useT();
  const id = useId();
  const none = t("agents.profile.none");
  return (
    <section aria-labelledby={`${id}-run`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 id={`${id}-run`} className="text-base font-semibold">
        {t("agents.profile.run_settings")}
      </h2>
      <dl className={DETAILS_CLASS}>
        <Row label={t("agents.profile.allowed_hosts")}>{frozen.allowed_hosts.length ? frozen.allowed_hosts.join(", ") : none}</Row>
        <Row label={t("agents.profile.runner_labels")}>{frozen.runner_labels.length ? frozen.runner_labels.join(", ") : none}</Row>
        <Row label={t("agents.profile.summary_only")}>{frozen.summary_only ? t("agents.profile.yes") : t("agents.profile.no")}</Row>
        <Row label={t("agents.profile.output_schema")}>{frozen.output_schema ? t("agents.profile.output_schema_set") : none}</Row>
      </dl>
      {technical && frozen.output_schema && (
        <DetailOnDemand summary={<p className="text-sm text-fg-muted">{t("agents.profile.output_schema")}</p>} raw={frozen.output_schema} />
      )}
    </section>
  );
}
