// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A card's title in the person's language** (OpenAgenticFramework#654). The platform writes a
 * request's subject in English ("Run a test of this agent: Digest"), and it reached a Spanish
 * reader as it was, on the card and in the chat's "You approved: …" line. The requests a builder
 * makes are known by the call they confirm (`confirms.operation_id`), so those titles are worded
 * here from that code and the agent's or workflow's name. Any other request keeps the platform's
 * subject, and so does a known one until its target's name has been read.
 */
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import builderWords from "../../i18n/lazy/builderWords.json";
import { useAgent } from "../m06/agents";
import type { PendingAction } from "../m09/PendingActions";
import { readChangeRisk } from "./changeRisk";

addCatalogue(builderWords);

/** The confirmed calls a builder asks about, by the words their title takes. */
const TITLE_KIND: Record<string, "test" | "publish" | "change"> = {
  startAgentTestRun: "test",
  startWorkflowTestRun: "test",
  publishAgent: "publish",
  publishWorkflow: "publish",
  updateAgentDraft: "change",
  updateWorkflowDraft: "change",
};

/** The name of the agent or workflow `target` names, or `undefined` until it is read (or when `null`). */
export function useTargetName(target: string | null): string | undefined {
  const client = useApi();
  const agent = useAgent(target?.startsWith("agt_") ? target : null);
  const workflow = useQuery({
    queryKey: ["workflow-name", target],
    enabled: target?.startsWith("wf_") ?? false,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/workflows/{workflow_id}", { params: { path: { workflow_id: target! } } });
      if (!data) throw error;
      return data.name;
    },
  });
  return agent.data?.name ?? workflow.data;
}

type Titled = Pick<PendingAction, "subject" | "description" | "confirms">;

/** Which title `action` takes and about what: `null` when it keeps the platform's subject. */
export function cardTitleOf(action: Titled): { kind: "test" | "publish" | "change" | "change_published"; target: string } | null {
  const risk = readChangeRisk(action.subject, action.description ?? "");
  if (risk) return { kind: "change_published", target: risk.target };
  const c = action.confirms;
  const kind = c ? TITLE_KIND[c.operation_id] : undefined;
  if (!c || !kind || (c.target_kind !== "agent" && c.target_kind !== "workflow")) return null;
  return { kind, target: c.target_id };
}

/** `action`'s title, worded from its code where it is known; its subject otherwise. */
export function useCardTitle(action: Titled | undefined): string | undefined {
  const t = useT();
  const known = action ? cardTitleOf(action) : null;
  const name = useTargetName(known?.target ?? null);
  if (!action) return undefined;
  if (!known || name === undefined) return action.subject;
  return known.kind === "change_published" ? t("builder_words.change_title", { name }) : t(`builder_words.card_title.${known.kind}`, { name });
}
