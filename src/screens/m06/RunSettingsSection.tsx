// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Where and how it runs** (design 6.10): the run settings a version freezes, and the three of
 * them a draft can now set (oaf-ui#58).
 *
 * - `summary_only` — a run keeps only its summary, not its input and answer.
 * - `long_lived` with `idle_pause` — the box stays up between messages, and is paused after this
 *   many idle seconds. **The pause is shown whether or not the agent is long-lived**: only a
 *   long-lived run reads it (M09 passes it to M10 as `BoxSpec.idle_pause_s`), but a field that
 *   disappeared with the switch would leave a stored value with nothing to clear it in.
 *
 * - `allowed_hosts` — the sites its tools may reach (oaf-ui#11), edited on a draft by `AllowedHosts`
 *   and **read from the draft**: the row used to be rendered off the frozen version alone, so the
 *   one copy a person could still change was the one copy never shown.
 *
 * - Beside them, the sites a person allowed from a run with **Always for this agent** (`HostGrants`,
 *   oaf-ui#222), on a draft and a published agent alike: a grant is the agent's, not a version's.
 *
 * Runner labels (oaf-ui#25) have a ticket of their own and stay read-only here: a published version
 * shows what it froze.
 */
import { useId, type ReactNode } from "react";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { AllowedHosts } from "./AllowedHosts";
import { HostGrants } from "./HostGrants";
import { wholeCountValid } from "./draft";
import type { ProfileTabProps } from "./profile";
import { SettingSwitch } from "./SettingSwitch";

addCatalogue(agentsScreenWords);

export function RunSettingsSection({ agent, version, values, setValues, editable, technicalLevel }: ProfileTabProps) {
  const t = useT();
  const id = useId();
  const frozen = agent.state === "published" ? version?.definition : undefined;
  const none = t("agents.profile.none");

  return (
    <section aria-labelledby={`${id}-run`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 id={`${id}-run`} className="text-base font-semibold">
        {t("agents.profile.run_settings")}
      </h2>
      {frozen ? (
        <>
          <dl className={DETAILS_CLASS}>
            <Row label={t("agents.profile.allowed_hosts")}>{frozen.allowed_hosts.length ? frozen.allowed_hosts.join(", ") : none}</Row>
            <Row label={t("agents.profile.runner_labels")}>{frozen.runner_labels.length ? frozen.runner_labels.join(", ") : none}</Row>
            <Row label={t("agents.profile.summary_only")}>{frozen.summary_only ? t("agents.profile.yes") : t("agents.profile.no")}</Row>
            <Row label={t("agents.profile.long_lived")}>{frozen.long_lived ? t("agents.profile.yes") : t("agents.profile.no")}</Row>
            <Row label={t("agents.profile.idle_pause")}>{frozen.limits.idle_pause_s}</Row>
            <Row label={t("agents.profile.output_schema")}>{frozen.output_schema ? t("agents.profile.output_schema_set") : none}</Row>
          </dl>
          <HostGrants agentId={agent.id} allowedActions={agent.allowed_actions} />
          {technicalLevel === "technical" && frozen.output_schema && (
            <DetailOnDemand summary={<p className="text-sm text-fg-muted">{t("agents.profile.output_schema")}</p>} raw={frozen.output_schema} />
          )}
        </>
      ) : (
        <div className="grid gap-3">
          {/* Keyed by the edit: a host typed and never added does not wait for the next one. */}
          <AllowedHosts key={editable ? "edit" : "read"} hosts={values.allowedHosts} editable={editable} onChange={(allowedHosts) => setValues((v) => ({ ...v, allowedHosts }))} />
          {/* The sites allowed from a run sit beside the listed ones; they are the agent's, not the draft's. */}
          <HostGrants agentId={agent.id} allowedActions={agent.allowed_actions} />
          <SettingSwitch
            label={t("agents.profile.summary_only")}
            hint={t("agents.profile.summary_only_hint")}
            checked={values.summaryOnly}
            disabled={!editable}
            onChange={(summaryOnly) => setValues((v) => ({ ...v, summaryOnly }))}
          />
          <SettingSwitch
            label={t("agents.profile.long_lived")}
            hint={t("agents.profile.long_lived_hint")}
            checked={values.longLived}
            disabled={!editable}
            onChange={(longLived) => setValues((v) => ({ ...v, longLived }))}
          />
          <Field
            label={t("agents.profile.idle_pause")}
            description={t("agents.profile.idle_pause_hint")}
            error={editable && !wholeCountValid(values.idlePauseSeconds) ? t("agents.profile.steps_invalid") : undefined}
            className="sm:max-w-xs"
          >
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                value={values.idlePauseSeconds}
                readOnly={!editable}
                // Not "no limit": left empty the pause is the installation's own period, not absent.
                placeholder={t("agents.profile.idle_pause_default")}
                onChange={(e) => setValues((v) => ({ ...v, idlePauseSeconds: e.target.value }))}
              />
            )}
          </Field>
        </div>
      )}
    </section>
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
