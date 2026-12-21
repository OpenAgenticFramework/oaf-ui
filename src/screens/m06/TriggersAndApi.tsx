// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Triggers & API** (phase 3 Task 7a; design 6.9): every way this agent is started from outside.
 *
 * - **Webhooks**: the address with Copy and Test, the secret shown once at creation and on rotation.
 * - **Schedules**: cron, interval or time of day, always with a time zone.
 * - **From code**: the `startRun` request as it runs (`ApiExample`), with an API-key placeholder.
 * - **MCP**: the tool name, only once the installation reports an MCP server (`McpNameRow`).
 *
 * A trigger targets a **published** version (`trigger.target_not_published` otherwise), and publish
 * and stop turn the agent's triggers on and off (oaf-triggers#29); so a draft lists what it has, off,
 * and says to publish before adding one. Every control is gated by `useEntryPermissions`, and every
 * refusal is shown by its message key.
 *
 * Plugged into the profile through `extraTabs` by `TRIGGERS_TAB` (`./TriggersAndApiTab`), which loads
 * this behind `lazy()` so it stays out of the first load (`check:bundle-size`).
 */
import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import type { Agent } from "./agents";
import { ApiExample } from "./ApiExample";
import { DEFAULT_LIMITS, DEFAULT_WEBHOOK, useAgentTriggers, useLatestRequest, useEntryPermissions, useStoreTrigger } from "./entryPoints";
import { McpNameRow } from "./McpNameRow";
import { ScheduleEditor, ScheduleRow } from "./ScheduleEditor";
import { SecretOnce, WebhookCard } from "./WebhookCard";
import { addCatalogue } from "../../i18n/lazy";
import agentTriggersWords from "../../i18n/lazy/agentTriggers.json";

addCatalogue(agentTriggersWords);

export function TriggersAndApiTab({ agent, mcpServer = null }: { agent: Agent; mcpServer?: string | null }) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const permissions = useEntryPermissions();
  const triggers = useAgentTriggers(agent.id, permissions.read);
  const store = useStoreTrigger(agent.id);
  const published = agent.state === "published" && agent.current_version != null;
  const canAdd = permissions.create && published;
  const [secret, setSecret] = useState<string | null>(null);
  const [addingSchedule, setAddingSchedule] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const webhooks = (triggers.data ?? []).filter((tr) => tr.kind === "webhook");
  const schedules = (triggers.data ?? []).filter((tr) => tr.kind === "schedule");

  const adding = useLatestRequest();
  const addWebhook = async () => {
    setError(null);
    const answer = await adding.run(() =>
      client.POST("/v1/triggers", {
        body: { target: { kind: "agent", id: agent.id, version: agent.current_version! }, webhook: { ...DEFAULT_WEBHOOK }, ...DEFAULT_LIMITS },
      }),
    );
    // Not the latest request's answer (or one refused while another was pending): nothing to show.
    if (answer === null) return;
    const { data, error: refused } = answer;
    if (!data) {
      setError(asErrorBody(refused));
      return;
    }
    store(data.trigger);
    if (data.secret) setSecret(data.secret);
  };

  return (
    <div className="grid gap-6">
      {permissions.read && (
        <>
          {!published && <p className="text-sm text-fg-muted">{t("agents.entry.publish_first")}</p>}
          {triggers.isError && <ApiErrorMessage error={asErrorBody(triggers.error)} />}
          {error && <ApiErrorMessage error={error} />}

          <section aria-labelledby={`${id}-hooks`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
            <h2 id={`${id}-hooks`} className="text-base font-semibold">
              {t("agents.entry.webhooks")}
            </h2>
            <p className="text-sm text-fg-muted">{t("agents.entry.webhooks_body")}</p>
            {secret !== null && <SecretOnce secret={secret} onClose={() => setSecret(null)} />}
            {webhooks.length === 0 ? (
              <p className="text-sm text-fg-muted">{t("agents.entry.no_webhooks")}</p>
            ) : (
              <ul className="grid gap-2" aria-label={t("agents.entry.webhooks")}>
                {webhooks.map((tr) => (
                  <WebhookCard key={tr.id} trigger={tr} permissions={permissions} />
                ))}
              </ul>
            )}
            {canAdd && (
              <Button variant="secondary" className="w-fit" busy={adding.pending} busyLabel={t("ds.busy.creating")} onClick={() => void addWebhook()}>
                <Plus aria-hidden />
                {t("agents.entry.add_webhook")}
              </Button>
            )}
          </section>

          <section aria-labelledby={`${id}-schedules`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
            <h2 id={`${id}-schedules`} className="text-base font-semibold">
              {t("agents.entry.schedules")}
            </h2>
            {schedules.length === 0 ? (
              <p className="text-sm text-fg-muted">{t("agents.entry.no_schedules")}</p>
            ) : (
              <ul className="grid gap-2" aria-label={t("agents.entry.schedules")}>
                {schedules.map((tr) => (
                  <ScheduleRow key={tr.id} trigger={tr} permissions={permissions} />
                ))}
              </ul>
            )}
            {canAdd &&
              (addingSchedule ? (
                <ScheduleEditor agent={agent} onDone={() => setAddingSchedule(false)} />
              ) : (
                <Button variant="secondary" className="w-fit" onClick={() => setAddingSchedule(true)}>
                  <Plus aria-hidden />
                  {t("agents.entry.new_schedule")}
                </Button>
              ))}
          </section>
        </>
      )}

      <ApiExample agent={agent} />
      <McpNameRow agent={agent} mcpServer={mcpServer} />
    </div>
  );
}

/**
 * The installation's MCP server address, which decides whether the MCP tool name row is drawn.
 *
 * TODO(phase 5): no API reports it yet. M12's MCP server (`/v1/mcp`, glue contract M12 section 2b
 * and "MCP server (6.11)") is phase 5 work, and the contract names no operation that reports it;
 * when M12 adds one (an installation setting read through the public API), read it here. Until then
 * the row stays hidden, as M12 section 2b requires: a name shown before it works would mislead.
 */
export function useInstallationMcpServer(): string | null {
  return null;
}

/** The tab's body as the profile hands it over: the agent, and the installation's MCP server. */
export default function TriggersTabFromProfile({ agent }: { agent: Agent }) {
  const mcpServer = useInstallationMcpServer();
  return <TriggersAndApiTab agent={agent} mcpServer={mcpServer} />;
}
