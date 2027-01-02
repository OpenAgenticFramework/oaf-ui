// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Configuration** (design 6.6): what a person writes about the agent.
 *
 * Name, prompt, guidelines, purpose, role and background knowledge are the configuration fields
 * `updateAgentDraft` takes, edited here while this person holds the lock and read-only otherwise.
 * The three after the guidelines arrived with oaf-ui#58: before it they were shown read-only off a
 * published version and could not be written from any screen. **Specialisation stays read-only** —
 * `AgentDraftChange` does not take it, so there is nothing for a field to write.
 *
 * The output format and the input/output examples are the draft's own `output_schema` and
 * `examples`, edited in the Output section (#601), and the picture is a file uploaded under this
 * agent (`AgentAvatar`).
 *
 * `knowledge` is the slot the knowledge section fills (oaf-ui#15).
 */
import { Suspense, useId, type ReactNode } from "react";
import { Field } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { RouteFallback } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/agentFields.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { AgentAvatar } from "./AgentAvatar";
import { EngineGitSetting } from "./EngineGitSetting";
import { TEXT_MAX } from "./draft";
import type { ProfileTabProps } from "./profile";
import { lazyRoute } from "../../lazyRoute";

// The words for the fields oaf-ui#58 added load with the profile, not with the first page.
addCatalogue(words);
addCatalogue(agentsScreenWords);

// The input and output editors are only needed once an agent page is open, so it stays out of the first load.
const InputAndOutput = lazyRoute(() => import("./OutputSection"));

export function ConfigurationTab({ agent, version, values, setValues, editable, knowledge, robotSeed, onRobot, robotError }: ProfileTabProps & { knowledge?: ReactNode }) {
  const t = useT();
  const id = useId();
  const configuration = version?.definition.configuration;
  const examples = version?.definition.examples ?? [];
  const nameMissing = editable && values.name.trim() === "";
  // Only what no field above writes: the three that used to be here are editable now (oaf-ui#58),
  // and showing a version's copy of a field the form also holds would be two answers to one question.
  const frozen: [string, string | null | undefined][] = configuration ? [["agents.profile.specialisation", configuration.specialisation]] : [];
  const shown = frozen.filter(([, value]) => value);

  return (
    <div className="grid gap-6">
      <section aria-labelledby={`${id}-about`} className="grid gap-4 rounded-lg border border-border bg-surface p-4">
        <h2 id={`${id}-about`} className="text-base font-semibold">
          {t("agents.profile.about")}
        </h2>
        <Field label={t("agents.profile.name")} error={nameMissing ? t("agents.profile.name_required") : undefined}>
          {(p) => (
            <Input
              {...p}
              value={values.name}
              readOnly={!editable}
              maxLength={120}
              onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
            />
          )}
        </Field>
        <Field label={t("agents.profile.prompt")} description={t("agents.profile.prompt_hint")}>
          {(p) => (
            <Textarea
              {...p}
              rows={8}
              value={values.prompt}
              readOnly={!editable}
              onChange={(e) => setValues((v) => ({ ...v, prompt: e.target.value }))}
            />
          )}
        </Field>
        <Field label={t("agents.profile.guidelines")} description={t("agents.profile.guidelines_hint")}>
          {(p) => (
            <Textarea
              {...p}
              rows={4}
              value={values.guidelines}
              readOnly={!editable}
              onChange={(e) => setValues((v) => ({ ...v, guidelines: e.target.value }))}
            />
          )}
        </Field>
        <Field label={t("agents.profile.purpose")} description={t("agents.profile.purpose_hint")}>
          {(p) => (
            <Textarea
              {...p}
              rows={2}
              maxLength={TEXT_MAX}
              value={values.purpose}
              readOnly={!editable}
              onChange={(e) => setValues((v) => ({ ...v, purpose: e.target.value }))}
            />
          )}
        </Field>
        <Field label={t("agents.profile.role")} description={t("agents.profile.role_hint")}>
          {(p) => (
            <Textarea
              {...p}
              rows={2}
              maxLength={TEXT_MAX}
              value={values.role}
              readOnly={!editable}
              onChange={(e) => setValues((v) => ({ ...v, role: e.target.value }))}
            />
          )}
        </Field>
        <Field label={t("agents.profile.background_knowledge")} description={t("agents.profile.background_knowledge_hint")}>
          {(p) => (
            <Textarea
              {...p}
              rows={4}
              maxLength={TEXT_MAX}
              value={values.backgroundKnowledge}
              readOnly={!editable}
              onChange={(e) => setValues((v) => ({ ...v, backgroundKnowledge: e.target.value }))}
            />
          )}
        </Field>
        <AgentAvatar
          agentId={agent.id}
          robotSeed={robotSeed ?? agent.avatar_seed}
          fileId={values.avatarFileId}
          editable={editable}
          onChange={(avatarFileId) => setValues((v) => ({ ...v, avatarFileId }))}
          onRobot={onRobot ?? (() => undefined)}
          robotError={robotError}
        />
      </section>

      {agent.state === "published" && (shown.length > 0 || examples.length > 0) && (
        <section aria-labelledby={`${id}-frozen`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
          <h2 id={`${id}-frozen`} className="text-base font-semibold">
            {t("agents.profile.in_version", { version: version!.version })}
          </h2>
          {shown.length > 0 && (
            <dl className={DETAILS_CLASS}>
              {shown.map(([key, value]) => (
                <div key={key} className={DETAILS_ROW_CLASS}>
                  <dt className="text-fg-muted">{t(key)}</dt>
                  <dd className="whitespace-pre-wrap text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {examples.length > 0 && (
            <div className="grid gap-2">
              <h3 className="text-sm font-medium">{t("agents.profile.examples")}</h3>
              <ol className="grid gap-2" aria-label={t("agents.profile.examples")}>
                {examples.map((example, i) => (
                  <li key={i} className="grid gap-1 rounded-md border border-border p-3 text-sm">
                    <p>
                      <span className="text-fg-muted">{t("agents.profile.example_input")}: </span>
                      <span className="whitespace-pre-wrap">{example.input}</span>
                    </p>
                    <p>
                      <span className="text-fg-muted">{t("agents.profile.example_output")}: </span>
                      <span className="whitespace-pre-wrap">{example.output}</span>
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}

      <Suspense fallback={<RouteFallback />}>
        <InputAndOutput agent={agent} values={values} setValues={setValues} editable={editable} />
      </Suspense>

      {/* The `git` engine setting (oaf-ui#105). It renders itself only when the agent's engine
          declares `git`, so this is unconditional here. */}
      <EngineGitSetting
        agent={agent}
        engineId={values.engine?.engine_id ?? null}
        engineVersion={values.engine?.version ?? null}
        values={values}
        setValues={setValues}
        editable={editable}
        hasGitKey={Object.prototype.hasOwnProperty.call(agent.engine_settings ?? {}, "git")}
      />

      {knowledge}
    </div>
  );
}
