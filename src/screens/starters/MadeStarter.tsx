// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What a template made, and the one step that is left (oaf-ui#89). A workflow cannot run until
 * its agent is published, so one button does that and opens the workflow. An agent the person had
 * already is used again by the service, and is named as such here.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { Link, navigate } from "../../shell/router";
import { AGENT_PUBLISH } from "../m06/VersionsPanel";
import { local, type Starter, type UsedStarter } from "./starters";

const LINK = "text-accent underline underline-offset-4";

export function MadeStarter({ made, starter }: { made: UsedStarter; starter: Starter }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const mayPublish = useMyActions().has(AGENT_PUBLISH);
  const [published, setPublished] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const agents = made.agents.map((agent) => (published.includes(agent.id) ? { ...agent, state: "published" as const } : agent));
  const drafts = agents.filter((agent) => agent.state === "draft");
  const next = made.workflow_id ? `/workflows/${encodeURIComponent(made.workflow_id)}` : `/agents/${encodeURIComponent(made.agent_ids[0])}`;
  const toWorkflow = made.workflow_id !== null;
  // A template that asks for something first, such as files, is published from the agent's page.
  const publishHere = drafts.length > 0 && mayPublish && !starter.before_publish;

  const publish = async (id: string) => {
    const at = { params: { path: { agent_id: id } } };
    const lock = await client.POST("/v1/agents/{agent_id}/lock", at);
    if (!lock.data) throw lock.error;
    try {
      const draft = await client.GET("/v1/agents/{agent_id}", at);
      if (!draft.data) throw draft.error;
      const { data, error: refused } = await client.POST("/v1/agents/{agent_id}/publish", {
        params: { ...at.params, header: { "if-match": draft.response.headers.get("etag") ?? "" } },
      });
      if (!data) throw refused;
    } finally {
      await client.DELETE("/v1/agents/{agent_id}/lock", at).catch(() => undefined);
    }
  };

  const publishAndOpen = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const { id } of drafts) {
        await publish(id);
        setPublished((held) => [...held, id]);
      }
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      navigate(next);
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  return (
    <section role="status" className="grid max-w-2xl gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-base font-semibold text-fg">{t("starters.made_title")}</h2>
      {agents.length > 0 && (
        <ul className="grid gap-2 text-sm">
          {agents.map((agent) => (
            <li key={agent.id} className="grid gap-0.5">
              <span>
                {t("starters.agent")}{" "}
                <Link href={`/agents/${encodeURIComponent(agent.id)}`} className={LINK}>
                  {agent.name}
                </Link>
              </span>
              <span className="text-fg-muted">
                {agent.reused && `${t("starters.reused")} `}
                {t(agent.state === "published" ? "starters.is_published" : "starters.not_published")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {starter.before_publish && <p className="text-sm text-fg">{local(starter.before_publish, i18n.language)}</p>}
      <p className="text-sm text-fg-muted">
        {t(drafts.length > 0 && toWorkflow ? (mayPublish ? "starters.publish_first" : "starters.cannot_publish") : toWorkflow ? "starters.test_next" : "starters.agent_next")}
      </p>
      {error && <ApiErrorMessage error={error} />}
      <div className="flex flex-wrap items-center gap-3">
        {publishHere && (
          <Button className="w-fit" disabled={busy} onClick={() => void publishAndOpen()}>
            {t(toWorkflow ? "starters.publish_and_open" : "starters.publish_agent")}
          </Button>
        )}
        <Button variant={publishHere ? "secondary" : "primary"} className="w-fit" disabled={busy} onClick={() => navigate(next)}>
          {t(toWorkflow ? "starters.open_workflow" : "starters.open_agent")}
        </Button>
      </div>
    </section>
  );
}
