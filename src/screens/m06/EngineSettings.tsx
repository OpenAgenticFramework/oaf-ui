// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Engine** (design 6.6, M07): which engine runs the agent, its settings, and conversation memory,
 * which the engine must support (`memory.conversation` in its descriptor's `supported_settings`).
 *
 * oaf-api does not serve the installed engines or their descriptors yet (M07's `list_engines` has no
 * public route), so the engine is shown and not chosen here, and a setting only the descriptor can
 * vouch for (conversation memory) is not offered on a draft until it is. The engine's own settings are an open map; the technical view shows them as they are.
 */
import { useId } from "react";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { useT } from "../../i18n";
import type { ProfileTabProps } from "./profile";

export function EngineSettings({ agent, version, technicalLevel }: ProfileTabProps) {
  const t = useT();
  const id = useId();
  const frozen = agent.state === "published" ? version?.definition : undefined;
  const engine = frozen ? `${frozen.engine_id} ${frozen.engine_version}` : agent.engine ? `${agent.engine.engine_id} ${agent.engine.version}` : null;
  const settings = frozen ? frozen.engine_settings : agent.engine_settings;
  const hasSettings = settings !== undefined && Object.keys(settings).length > 0;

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
      {/* Conversation memory is offered only on an engine whose descriptor lists
          `memory.conversation`. Descriptors are not served yet, so a draft does not offer it; a
          version shows what publish accepted. */}
      {frozen && (
        <dl className={DETAILS_CLASS}>
          <div className={DETAILS_ROW_CLASS}>
            <dt className="text-fg-muted">{t("agents.profile.conversation_memory")}</dt>
            <dd>{frozen.memory.conversation ? t("agents.profile.yes") : t("agents.profile.no")}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
