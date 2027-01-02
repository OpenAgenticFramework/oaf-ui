// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Limits** (M06 *Run limits on the agent*, P3S-10): what stops a runaway run.
 *
 * All three are the draft's own: the most steps a run may take, how long it may run (seconds in the
 * API, typed here in minutes) and the most it may spend. The last two arrived with oaf-ui#58 — this
 * section's own header used to say run time was the only limit `updateAgentDraft` took, which had
 * stopped being true. A published version carries all three and shows them as frozen.
 *
 * Empty is "no limit of the agent's own": the installation's and the workspace's caps still apply.
 * **"0" is not empty** — `max_spend` is `exclusiveMinimum: 0` and the counts are `minimum: 1`, so
 * zero is a limit the API refuses rather than a field left blank, and the validators say so here
 * instead of letting the save be refused.
 */
import { useId } from "react";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { minutesValid, spendValid, wholeCountValid } from "./draft";
import type { ProfileTabProps } from "./profile";

addCatalogue(agentsScreenWords);

export function LimitsSection({ agent, version, values, setValues, editable }: ProfileTabProps) {
  const t = useT();
  const id = useId();
  const limits = agent.state === "published" ? version?.definition.limits : undefined;
  const none = t("agents.profile.no_limit");

  return (
    <section aria-labelledby={`${id}-limits`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 id={`${id}-limits`} className="text-base font-semibold">
        {t("agents.profile.limits")}
      </h2>
      {limits ? (
        <dl className={DETAILS_CLASS}>
          <div className={DETAILS_ROW_CLASS}>
            <dt className="text-fg-muted">{t("agents.profile.max_steps")}</dt>
            <dd>{limits.max_steps ?? none}</dd>
          </div>
          <div className={DETAILS_ROW_CLASS}>
            <dt className="text-fg-muted">{t("agents.profile.max_run_time")}</dt>
            <dd>{limits.max_run_time_s ? t("agents.profile.minutes", { count: Math.round(limits.max_run_time_s / 60) }) : none}</dd>
          </div>
          <div className={DETAILS_ROW_CLASS}>
            <dt className="text-fg-muted">{t("agents.profile.max_spend")}</dt>
            <dd>{limits.max_spend ?? none}</dd>
          </div>
        </dl>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t("agents.profile.max_steps")}
            description={t("agents.profile.max_steps_hint")}
            error={editable && !wholeCountValid(values.maxSteps) ? t("agents.profile.steps_invalid") : undefined}
          >
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                value={values.maxSteps}
                readOnly={!editable}
                placeholder={none}
                onChange={(e) => setValues((v) => ({ ...v, maxSteps: e.target.value }))}
              />
            )}
          </Field>
          <Field
            label={t("agents.profile.max_run_time_minutes")}
            description={t("agents.profile.max_run_time_hint")}
            error={editable && !minutesValid(values.maxRunTimeMinutes) ? t("agents.profile.minutes_invalid") : undefined}
          >
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                value={values.maxRunTimeMinutes}
                readOnly={!editable}
                placeholder={none}
                onChange={(e) => setValues((v) => ({ ...v, maxRunTimeMinutes: e.target.value }))}
              />
            )}
          </Field>
          <Field
            label={t("agents.profile.max_spend")}
            description={t("agents.profile.max_spend_hint")}
            error={editable && !spendValid(values.maxSpend) ? t("agents.profile.spend_invalid") : undefined}
          >
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={values.maxSpend}
                readOnly={!editable}
                placeholder={none}
                onChange={(e) => setValues((v) => ({ ...v, maxSpend: e.target.value }))}
              />
            )}
          </Field>
        </div>
      )}
    </section>
  );
}
