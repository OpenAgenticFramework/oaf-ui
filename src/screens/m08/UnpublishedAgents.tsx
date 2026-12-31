// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A workflow step's agent that is not published yet, said before the run** (oaf-ui#142, A3).
 *
 * A step that calls an agent (`settings.agent_id`) runs that agent's published version, so a draft run of
 * a workflow whose agent was never published starts and then fails at that step. The Run tab says so
 * first, above the form, and offers what fixes it: **Publish** the agent here (whoever may publish
 * agents), or its page to do it there. The run is still possible: the warning is a warning.
 *
 * **Before a publish** (oaf-ui#155, `publishing`) the same notice sits in the publish step: publish refuses such a
 * workflow (`workflow.reference_not_published`), so it says that instead of the run's words, and its body has
 * `bodyId` for the Publish it holds off to point at.
 *
 * Which agents are unpublished comes from the list of agents the person may read (`readable.ts`, one
 * cached read the runs list shares), so nothing is asked by id. An agent the person may not read is not
 * claimed either way.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Rocket, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { agentKey } from "../m06/agents";
import { AGENT_PUBLISH } from "../m06/VersionsPanel";
import { READABLE_KEY, readablePicture, readableSeed, useReadable } from "../m09/readable";

/** The agent ids a graph's steps call, in step order, each once. */
export function agentIdsOf(graph: WorkflowGraph): string[] {
  const out: string[] = [];
  for (const node of graph.nodes) {
    const id = (node.settings as { agent_id?: unknown } | undefined)?.agent_id;
    if (typeof id === "string" && id !== "" && !out.includes(id)) out.push(id);
  }
  return out;
}

/** What one press of Publish did: the names of the agents published and the refusals, each with its agent's name. */
interface Outcome {
  published: string[];
  refused: { id: string; name: string; error: ApiErrorBody }[];
}

/**
 * Who was published and who was refused. A refusal names its agent inside its own alert (`lead`), so a screen reader
 * hears whose it is with the reason; a single agent refused alone keeps the plain message, there is no one to tell apart.
 */
function PublishOutcome({ outcome }: { outcome: Outcome }) {
  const t = useT();
  if (outcome.refused.length === 0) return null;
  const named = outcome.published.length > 0 || outcome.refused.length > 1;
  return (
    <>
      {outcome.published.length > 0 && <p>{t("workflowCanvas.run.agent_publish_done", { count: outcome.published.length, names: outcome.published.join(", ") })}</p>}
      <ul className="grid gap-2">
        {outcome.refused.map(({ id, name, error }) => (
          <li key={id}>
            <ApiErrorMessage error={error} lead={named ? <span className="font-medium">{t("workflowCanvas.run.agent_publish_refused", { name })}</span> : undefined} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** The refusals alone, when the lists the notice is drawn from cannot be read. */
function RefusedOnly({ outcome }: { outcome: Outcome }) {
  const t = useT();
  return (
    <Banner tone="warning" icon={TriangleAlert} data-testid="run-agent-unpublished" title={t("workflowCanvas.run.agent_publish_failed")}>
      <PublishOutcome outcome={outcome} />
    </Banner>
  );
}

export function UnpublishedAgents({ graph, publishing = false, bodyId }: { graph: WorkflowGraph; publishing?: boolean; bodyId?: string }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const readable = useReadable();
  const mayPublish = useMyActions().has(AGENT_PUBLISH);
  const [busy, setBusy] = useState(false);
  // What the last Publish did: who went through and who was refused (with the service's reason), by the names the
  // person saw when they pressed it.
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // The lists cannot be read (the failure that refused an agent may be why): the refusals still say what happened.
  if (!readable) return outcome && outcome.refused.length > 0 ? <RefusedOnly outcome={outcome} /> : null;
  const drafts = agentIdsOf(graph).filter((id) => readable.unpublishedAgents.has(id));
  if (drafts.length === 0) return null;
  // A refusal for an agent that is published since (from its own page) or no longer a step is not shown.
  const shown = outcome && { ...outcome, refused: outcome.refused.filter((r) => drafts.includes(r.id)) };
  const name = readable.agents.get(drafts[0]) ?? "";

  // An agent's name for the person: never its id.
  const nameOf = (id: string) => readable.agents.get(id) ?? t("workflowCanvas.run.agent_fallback_name");

  // As the template page publishes an agent: hold its lock, publish what is saved, let go. One agent at a time; a
  // refusal is kept and the next agent still goes, so one draft the service refuses does not hold the rest back.
  const publishOne = async (id: string) => {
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
  const publish = async () => {
    setBusy(true);
    setOutcome(null);
    const done: string[] = [];
    const refused: Outcome["refused"] = [];
    try {
      for (const id of drafts) {
        try {
          await publishOne(id);
          done.push(nameOf(id));
        } catch (thrown) {
          refused.push({ id, name: nameOf(id), error: asErrorBody(thrown) });
        }
      }
      setOutcome({ published: done, refused });
    } finally {
      // Whatever happened, the lists say what is published now. Busy holds until they do: the agents just
      // published are still drafts in the old lists, and a second press would publish them again.
      try {
        await Promise.all([
          ...drafts.map((id) => queryClient.invalidateQueries({ queryKey: agentKey(id) })),
          queryClient.invalidateQueries({ queryKey: READABLE_KEY }),
          queryClient.invalidateQueries({ queryKey: ["agents"] }),
          queryClient.invalidateQueries({ queryKey: ["workflows"] }),
        ]);
      } finally {
        setBusy(false);
      }
    }
  };

  return (
    <Banner
      tone="warning"
      icon={TriangleAlert}
      data-testid="run-agent-unpublished"
      title={
        drafts.length === 1 ? (
          // One agent named: its avatar before the words (TOKENS.md "Agent avatars").
          <>
            <AgentRobotAvatar
              agentId={drafts[0]}
              robotSeed={readableSeed(readable, drafts[0])}
              pending={readable === undefined}
              pictureFileId={readablePicture(readable, drafts[0])}
              size={20}
              className="mr-inline-sm"
            />
            {t("workflowCanvas.run.agent_unpublished_one", { name })}
          </>
        ) : (
          t("workflowCanvas.run.agent_unpublished_many", { count: drafts.length })
        )
      }
      actions={
        mayPublish ? (
          <Button size="sm" variant="secondary" onClick={() => void publish()} busy={busy} busyLabel={t("ds.busy.publishing")}>
            <Rocket aria-hidden />
            {t(drafts.length === 1 ? "workflowCanvas.run.agent_publish_one" : "workflowCanvas.run.agent_publish_many")}
          </Button>
        ) : (
          <Link href={`/agents/${encodeURIComponent(drafts[0])}`} className="text-sm font-medium text-accent underline-offset-4 hover:underline">
            {t("workflowCanvas.run.agent_open")}
          </Link>
        )
      }
    >
      <p id={bodyId}>
        {publishing
          ? t(mayPublish ? "workflowPage.publish_step.agent_blocks" : "workflowPage.publish_step.agent_blocks_ask")
          : t(mayPublish ? "workflowCanvas.run.agent_unpublished_body" : "workflowCanvas.run.agent_unpublished_body_ask")}
      </p>
      {shown && <PublishOutcome outcome={shown} />}
    </Banner>
  );
}
