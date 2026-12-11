// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Engine** (design 6.6, M07): which engine runs the agent, its settings, and its memory settings.
 *
 * The engine is shown and not chosen here (oaf-ui#20 owns choosing it). Its **memory settings are
 * the draft's own**: conversation memory keeps a thread's turns for the next run of that thread, and
 * notes memory lets a run save facts it chose to keep, agent-wide or per thread (`notes_scope`).
 *
 * **Each is offered only when this agent's engine declares it** (`supported_settings`:
 * `memory.conversation`, `memory.notes`), because `publishAgent` refuses a setting the descriptor
 * does not list with `agent.setting_unsupported` — the minimal engine up to 0.4.0 lists the first
 * and not the second. A setting nobody can use is not a disabled control; it is not there. A value
 * the draft **already holds** is shown whatever the descriptor says, so it can be cleared rather
 * than refused at publish with no field to fix it in.
 *
 * While the engines read is in flight nothing is offered: a descriptor that is not known yet is not
 * a descriptor that excludes the setting, and offering on a guess puts the refusal after the choice.
 *
 * The engine's own settings are an open map; the technical view shows them as they are.
 */
import { useId } from "react";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { Field } from "../../ds/components/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { useT } from "../../i18n";
import { memoryConflict, type NotesScope } from "./draft";
import { useEngines } from "./engineGit";
import type { ProfileTabProps } from "./profile";
import { SettingSwitch } from "./SettingSwitch";

const SCOPES: readonly NotesScope[] = ["agent", "thread"];

export function EngineSettings({ agent, version, values, setValues, editable, technicalLevel }: ProfileTabProps) {
  const t = useT();
  const id = useId();
  const frozen = agent.state === "published" ? version?.definition : undefined;
  const engine = frozen ? `${frozen.engine_id} ${frozen.engine_version}` : agent.engine ? `${agent.engine.engine_id} ${agent.engine.version}` : null;
  const settings = frozen ? frozen.engine_settings : agent.engine_settings;
  const hasSettings = settings !== undefined && Object.keys(settings).length > 0;
  // What this agent's engine declares, or `null` while the read is in flight or the engine is
  // unknown to the catalogue (an engine it cannot look up vouches for nothing).
  const engines = useEngines();
  const descriptor = (engines.data?.items ?? []).find((e) => e.engine_id === agent.engine?.engine_id && e.version === agent.engine?.version);
  const declares = engines.isSuccess && descriptor ? new Set(descriptor.supported_settings) : null;
  const offers = (setting: "memory.conversation" | "memory.notes", held: boolean) => held || (declares !== null && declares.has(setting));

  return (
    <section aria-labelledby={`${id}-engine`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 id={`${id}-engine`} className="text-base font-semibold">
        {t("agents.profile.engine")}
      </h2>
      <dl className={DETAILS_CLASS}>
        <div className={DETAILS_ROW_CLASS}>
          <dt className="text-fg-muted">{t("agents.profile.runs_on")}</dt>
          <dd className="font-mono text-xs">{engine ?? t("agents.profile.engine_default")}</dd>
        </div>
      </dl>
      {technicalLevel === "technical" && hasSettings && (
        <DetailOnDemand summary={<p className="text-sm text-fg-muted">{t("agents.profile.engine_settings")}</p>} raw={settings} />
      )}
      {frozen ? (
        // A version shows what publish accepted, whatever the draft says since.
        <dl className={DETAILS_CLASS}>
          <div className={DETAILS_ROW_CLASS}>
            <dt className="text-fg-muted">{t("agents.profile.conversation_memory")}</dt>
            <dd>{frozen.memory.conversation ? t("agents.profile.yes") : t("agents.profile.no")}</dd>
          </div>
          <div className={DETAILS_ROW_CLASS}>
            <dt className="text-fg-muted">{t("agents.profile.notes_memory")}</dt>
            <dd>{frozen.memory.notes ? t(`agents.profile.notes_scope_${frozen.memory.notes_scope}`) : t("agents.profile.no")}</dd>
          </div>
        </dl>
      ) : (
        <div className="grid gap-3">
          {offers("memory.conversation", values.conversationMemory) && (
            <SettingSwitch
              label={t("agents.profile.conversation_memory")}
              checked={values.conversationMemory}
              disabled={!editable}
              onChange={(conversationMemory) => setValues((v) => ({ ...v, conversationMemory }))}
            />
          )}
          {offers("memory.notes", values.notesMemory) && (
            <>
              <SettingSwitch
                label={t("agents.profile.notes_memory")}
                hint={t("agents.profile.notes_memory_hint")}
                checked={values.notesMemory}
                disabled={!editable}
                onChange={(notesMemory) => setValues((v) => ({ ...v, notesMemory }))}
              />
              {values.notesMemory && (
                <Field label={t("agents.profile.notes_scope")} className="sm:max-w-sm">
                  {(p) => (
                    <Select
                      value={values.notesScope}
                      disabled={!editable}
                      onValueChange={(scope) => setValues((v) => ({ ...v, notesScope: scope as NotesScope }))}
                    >
                      <SelectTrigger id={p.id}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SCOPES.map((scope) => (
                          <SelectItem key={scope} value={scope}>
                            {t(`agents.profile.notes_scope_${scope}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              )}
            </>
          )}
          {/* The one pair publish refuses outright. The save gate reads the same function, so the
              message and the mechanism cannot disagree. */}
          {memoryConflict(values) && (
            <p role="alert" className="text-sm text-danger">
              {t("agents.profile.memory_vs_summary_only")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
