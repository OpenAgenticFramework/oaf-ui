// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Limits** (M06 *Run limits on the agent*, P3S-10): what stops a runaway run.
 *
 * The draft's `max_run_time` (seconds; typed here in minutes) is the one limit `updateAgentDraft`
 * takes today. A published version carries all of them — steps, run time, spend — and shows them as
 * frozen. Empty is "no limit of the agent's own": the installation's own caps still apply.
 */
import { useId } from "react";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { minutesValid } from "./draft";
import type { ProfileTabProps } from "./profile";

export function LimitsSection({ agent, version, values, setValues, editable }: ProfileTabProps) {
  const t = useT();
  const id = useId();
  const limits = agent.state === "published" ? version?.definition.limits : undefined;
  const invalid = editable && !minutesValid(values.maxRunTimeMinutes);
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
        <Field
          label={t("agents.profile.max_run_time_minutes")}
          description={t("agents.profile.max_run_time_hint")}
          error={invalid ? t("agents.profile.minutes_invalid") : undefined}
          className="sm:max-w-xs"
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
      )}
    </section>
  );
}
