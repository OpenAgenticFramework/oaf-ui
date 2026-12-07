// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Configuration** (design 6.6): what a person writes about the agent.
 *
 * Name, prompt and guidelines are the draft fields oaf-api's `updateAgentDraft` takes today, edited
 * here while this person holds the lock and read-only otherwise. The rest of section 1's
 * configuration (specialisation, role, purpose, background knowledge) is frozen into every published
 * version, so a published agent shows it from there. The output format and the input/output examples
 * are the draft's own `output_schema` and `examples`, edited in the Output section (#601).
 *
 * `knowledge` is the slot the knowledge section fills (oaf-ui#15).
 */
import { Suspense, useId, type ReactNode } from "react";
import { Field } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { EngineGitSetting } from "./EngineGitSetting";
import type { ProfileTabProps } from "./profile";
import { lazyRoute } from "../../lazyRoute";

// The input and output editors are only needed once an agent page is open, so it stays out of the first load.
const InputAndOutput = lazyRoute(() => import("./OutputSection"));

export function ConfigurationTab({ agent, version, values, setValues, editable, knowledge }: ProfileTabProps & { knowledge?: ReactNode }) {
  const t = useT();
  const id = useId();
  const configuration = version?.definition.configuration;
  const examples = version?.definition.examples ?? [];
  const nameMissing = editable && values.name.trim() === "";
  const frozen: [string, string | null | undefined][] = configuration
    ? [
        ["agents.profile.specialisation", configuration.specialisation],
        ["agents.profile.role", configuration.role],
        ["agents.profile.purpose", configuration.purpose],
        ["agents.profile.background_knowledge", configuration.background_knowledge],
      ]
    : [];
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

      <Suspense fallback={<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}>
        <InputAndOutput agent={agent} values={values} setValues={setValues} editable={editable} />
      </Suspense>

      {/* The `git` engine setting (oaf-ui#105). It renders itself only when the agent's engine
          declares `git`, so this is unconditional here. */}
      <EngineGitSetting
        agent={agent}
        engineId={agent.engine?.engine_id ?? null}
        engineVersion={agent.engine?.version ?? null}
        values={values}
        setValues={setValues}
        editable={editable}
        hasGitKey={Object.prototype.hasOwnProperty.call(agent.engine_settings ?? {}, "git")}
      />

      {knowledge}
    </div>
  );
}
