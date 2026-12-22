// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A card's title in the person's language** (OpenAgenticFramework#654). The platform writes a
 * request's subject in English ("Run a test of this agent: Digest"), and it reached a Spanish
 * reader as it was, on the card and in the chat's "You approved: …" line. The requests a builder
 * makes are known by the call they confirm (`confirms.operation_id`), so those titles are worded
 * here from that code and the agent's or workflow's name. Any other request keeps the platform's
 * subject, and so does a known one until its target's name has been read.
 *
 * **A tool approval worded by its tool id** (the platform's "Approve agents.create") is titled by the
 * step in words ("Create the agent", `toolStep`): a person never reads the id there. The id stays in
 * the platform's text, which the card keeps behind its technical details.
 */
import { useQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { i18n, useT } from "../../i18n";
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

type Titled = Pick<PendingAction, "subject" | "description" | "confirms"> & Partial<Pick<PendingAction, "kind" | "tool_id">>;

/** The platform's subject for a tool approval (M09's ledger): `Approve <tool id>`. */
const TOOL_SUBJECT = /^Approve ([A-Za-z0-9_.-]+)$/;

/**
 * The tool a tool approval asks about when its subject is the platform's `Approve <tool id>`, or
 * `null`: a subject in words, or any other kind of request, keeps its own words.
 */
export function toolAskOf(action: Titled): string | null {
  if (action.kind !== "tool_approval") return null;
  const named = TOOL_SUBJECT.exec(action.subject.trim())?.[1];
  if (!named || (action.tool_id && action.tool_id !== named)) return null;
  return named;
}

/**
 * Whether `action`'s text is the platform's own for a tool approval (`The run wants to call <tool id>,
 * which writes or acts. …`), or empty: the card words it, and keeps the platform's behind details.
 */
export function isPlatformToolText(action: Titled, tool: string): boolean {
  const text = (action.description ?? "").trim();
  return text === "" || text === `The run wants to call ${tool}, which writes or acts. Approve to let the call happen; reject to refuse it.`;
}

/**
 * A tool's step in the person's language, as something to approve ("Create the agent"). The
 * assistant's tools have their words; any other tool reads as its name with the dots and underscores
 * dropped ("Use “email send”"), never as its id.
 */
export function toolStep(tool: string, t: (key: string, values?: Record<string, unknown>) => string): string {
  const key = `builder_words.tool_step.${tool.replace(/\./g, "_")}`;
  if (i18n.exists(key)) return t(key);
  const words = tool.split(/[._-]+/).filter(Boolean).join(" ");
  return t("builder_words.tool_step_other", { tool: words });
}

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
  const tool = toolAskOf(action);
  if (tool) return toolStep(tool, t);
  if (!known || name === undefined) return action.subject;
  return known.kind === "change_published" ? t("builder_words.change_title", { name }) : t(`builder_words.card_title.${known.kind}`, { name });
}
