// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What a template made, and the one step that is left (oaf-ui#89; mockup `templates.html?state=made`,
 * oaf-ui#136): a line that it is ready, "What was made" as a list (the workflow, then its agents, each
 * with its state), and the way in. Open is the primary. A workflow cannot run until its agent is
 * published, so a second button does that and opens the workflow. An agent the person had already is
 * used again by the service, and is named as such here.
 *
 * Every agent row shows that agent's own robot (the seed the service stored for it; a reused agent keeps its own).
 * When the template made one new agent, its robot is presented once under the ready line, with the note when it is
 * not the one the form showed (another agent took that robot just before; `sentSeed`).
 *
 * Focus moves to the ready line when it appears: the form it replaces had it.
 */
import { useQueryClient } from "@tanstack/react-query";
import { CircleCheck, CircleDashed, Info } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Badge } from "../../ds/patterns/Badge";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { Link, navigate } from "../../shell/router";
import { robotWasTaken } from "../m06/robotSeeds";
import { AGENT_PUBLISH } from "../m06/VersionsPanel";
import { KIND_ICON, local, type Starter, type UsedStarter } from "./starters";

/** How long the arrival ring stays where motion is reduced (a static ring), as the banner's does. */
const RING_STAYS_MS = 4000;

const TITLE = "font-medium text-fg underline-offset-4 hover:underline";

export function MadeStarter({ made, starter, name, sentSeed }: { made: UsedStarter; starter: Starter; name: string; sentSeed?: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const heading = useId();
  const ready = useRef<HTMLParagraphElement>(null);
  const mayPublish = useMyActions().has(AGENT_PUBLISH);
  const [published, setPublished] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  useEffect(() => ready.current?.focus(), []);
  // The ring around the check plays once; under reduced motion it is a static ring for as long as the
  // class is on, so it comes off after RING_STAYS_MS.
  const [ring, setRing] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setRing(false), RING_STAYS_MS);
    return () => clearTimeout(id);
  }, []);
  const agents = made.agents.map((agent) => (published.includes(agent.id) ? { ...agent, state: "published" as const } : agent));
  const drafts = agents.filter((agent) => agent.state === "draft");
  const workflowPath = made.workflow_id ? `/workflows/${encodeURIComponent(made.workflow_id)}` : null;
  const next = workflowPath ?? `/agents/${encodeURIComponent(made.agent_ids[0])}`;
  const toWorkflow = workflowPath !== null;
  // A template that asks for something first, such as files, is published from the agent's page.
  const publishHere = drafts.length > 0 && mayPublish && !starter.before_publish;
  // What the line names: the workflow (always a new draft), else the one agent it made.
  const lead = toWorkflow ? { name, draft: true } : { name: agents[0]?.name ?? name, draft: agents[0]?.state !== "published" };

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

  const WorkflowIcon = KIND_ICON.workflow;
  // The one new agent an agent template made: its robot is presented under the ready line.
  const newAgent = !toWorkflow && agents.length === 1 && !agents[0].reused ? agents[0] : null;
  // Another agent took the robot sent just before: the stored one is another, free one.
  const replaced = newAgent !== null && robotWasTaken(sentSeed, newAgent.avatar_seed);
  const robotsLine = toWorkflow && agents.some((agent) => !agent.reused);
  const keptLine = toWorkflow && agents.some((agent) => agent.reused);
  return (
    <section aria-labelledby={heading} className="grid gap-4">
      {/* Done (success B, F-040): the success tone and stripe, the check drawn once and a ring around it. */}
      <p
        ref={ready}
        tabIndex={-1}
        role="status"
        data-tone="success"
        className="oaf-notice flex items-center gap-2 rounded-lg border border-transparent bg-success-bg p-inset-md text-sm text-fg outline-none"
      >
        <span className={cn("inline-flex shrink-0 rounded-pill text-success", ring && "fb-ring-once")}>
          <DrawIcon icon={CircleCheck} className="size-4" />
        </span>
        {t(lead.draft ? "starters.ready_draft" : "starters.ready", { name: lead.name })}
        {/* The ready line takes focus and is read first: it says the replacement too (shown in words below). */}
        {replaced && <span className="sr-only"> {t("agents.avatar.taken")}</span>}
      </p>
      {newAgent && (
        <div data-testid="new-agent-robot" className="flex items-center gap-4 rounded-lg border border-border bg-surface p-inset-md">
          {/* Once, with a small overshoot; under reduced motion it is simply there (feedback.css). */}
          <AgentRobotAvatar agentId={newAgent.id} robotSeed={newAgent.avatar_seed} size={48} className="fb-pop" />
          <div className="grid min-w-0 gap-stack-xs">
            <p className="font-semibold wrap-anywhere text-fg">{t("starters.robot_title", { name: newAgent.name })}</p>
            <p className="text-sm text-fg-muted">{t("starters.robot_body")}</p>
            {replaced && (
              <p data-testid="robot-taken" className="flex items-start gap-inline-xs text-sm text-fg">
                <Info aria-hidden className="mt-0.5 size-icon-sm shrink-0" />
                {t("agents.avatar.taken")}
              </p>
            )}
          </div>
        </div>
      )}
      <h2 id={heading} className="text-lg font-semibold text-fg">
        {t("starters.made_title")}
      </h2>
      {(toWorkflow || agents.length > 0) && (
        <ul aria-labelledby={heading} className="grid divide-y divide-border rounded-lg border border-border bg-surface">
          {workflowPath && (
            <MadeRow href={workflowPath} name={name} meta={t("starters.kind_workflow")} icon={
                // In the agents' 24 px avatar slot, so the names line up.
                <span className="inline-flex size-6 shrink-0 items-center justify-center">
                  <WorkflowIcon aria-hidden className="size-4 text-fg-muted" />
                </span>
              } published={false} />
          )}
          {agents.map((agent) => (
            <MadeRow
              key={agent.id}
              href={`/agents/${encodeURIComponent(agent.id)}`}
              name={agent.name}
              meta={agent.reused ? `${t("starters.kind_agent")} · ${t("starters.reused")}` : t("starters.kind_agent")}
              icon={<AgentRobotAvatar agentId={agent.id} robotSeed={agent.avatar_seed} size={24} />}
              published={agent.state === "published"}
            />
          ))}
        </ul>
      )}
      {(robotsLine || keptLine) && (
        <p className="text-sm text-fg-muted">{[robotsLine && t("starters.robots_made"), keptLine && t("starters.robot_kept")].filter(Boolean).join(" ")}</p>
      )}
      {starter.before_publish && <p className="text-sm text-fg">{local(starter.before_publish, i18n.language)}</p>}
      <p className="text-sm text-fg-muted">
        {t(drafts.length > 0 && toWorkflow ? (mayPublish ? "starters.publish_first" : "starters.cannot_publish") : toWorkflow ? "starters.test_next" : "starters.agent_next")}
      </p>
      {error && <ApiErrorMessage error={error} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabledReason={busy ? t("ds.disabled.busy") : undefined} onClick={() => navigate(next)}>
          {toWorkflow ? <WorkflowIcon aria-hidden /> : agents[0] ? <AgentRobotAvatar agentId={agents[0].id} robotSeed={agents[0].avatar_seed} size={16} /> : null}
          {t(toWorkflow ? "starters.open_workflow" : "starters.open_agent")}
        </Button>
        {publishHere && (
          <Button variant="secondary" busy={busy} busyLabel={t("ds.busy.publishing")} onClick={() => void publishAndOpen()}>
            {t(toWorkflow ? "starters.publish_and_open" : "starters.publish_agent")}
          </Button>
        )}
      </div>
    </section>
  );
}

function MadeRow({ href, name, meta, icon, published }: { href: string; name: string; meta: string; icon: ReactNode; published: boolean }) {
  const t = useT();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="grid min-w-0 flex-1 basis-48 gap-stack-xs">
        <span className="flex min-w-0 items-center gap-2">
          {icon}
          <Link href={href} className={`${TITLE} wrap-anywhere`}>
            {name}
          </Link>
        </span>
        <span className="text-sm text-fg-muted">{meta}</span>
      </div>
      {published ? (
        <Badge tone="ok" icon={CircleCheck}>
          {t("starters.state_published")}
        </Badge>
      ) : (
        <Badge icon={CircleDashed}>{t("starters.state_draft")}</Badge>
      )}
    </li>
  );
}
