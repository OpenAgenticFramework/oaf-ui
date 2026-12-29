// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What the Templates screens share: the shapes, the read, and the form's values. */
import { queryOptions } from "@tanstack/react-query";
import { Bot, Workflow, type LucideIcon } from "lucide-react";
import type { ApiErrorBody } from "../../api/errors";
import type { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import type { Trio } from "../../ds/patterns/flowTrioSlugs";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/starters.json";
import { useMyActions } from "../../api/react";
import { AGENT_EDIT } from "../m06/profile";
import { WORKFLOW_EDIT } from "../m08/workflows";

addCatalogue(words);

type Schemas = components["schemas"];
export type Starter = Schemas["Starter"];
export type StarterField = Schemas["StarterField"];
export type UsedStarter = Schemas["UsedStarter"];
/** What a control holds: a list is the text typed, one entry per line, until it is sent. */
export type Draft = Record<string, string | boolean>;

export const TEMPLATES_PATH = "/templates";

/**
 * The id an agent template's robot is drawn from: its slug, so the same template shows the same robot on every
 * template surface (`AgentRobotAvatar`, TOKENS.md "Agent avatars"). A slug never looks like an agent id (`agt_…`).
 * The agent made from it gets its own robot, from the id the service gives it (`UsedStarter.agents[].id`): that id
 * exists only once the agent is made, so its robot is shown after creation, never before.
 */
export function templateRobotId(starter: Pick<Starter, "slug">): string {
  return starter.slug;
}

/** What a template makes, drawn as the drawer draws Agents and Workflows. */
export const KIND_ICON: Record<Starter["kind"], LucideIcon> = { agent: Bot, workflow: Workflow };

/**
 * What each workflow template takes, does and gives, fixed per slug: `GET /v1/starters` sends no graph, so the card
 * reads it here (morph plan S2), by the rule the API will use for workflows (human approval first). Read from the
 * graph each template builds in oaf-api `src/oaf_api/starters/<module>.py`; a change there must change this line.
 * A template with `auto_send` on builds no approval step; it still shows "approval" here, and its card adds
 * "Can ask for approval" (plan answer 6). Agent templates (`seo-check`, `answers-from-documents`) and any slug not
 * listed get no header (plan answer 5).
 */
export const TEMPLATE_TRIOS: Readonly<Record<string, Trio>> = {
  newsletter: { input: "schedule", process: "approval", output: "notify" },
  "competitor-watch": { input: "schedule", process: "approval", output: "notify" },
  "market-research": { input: "manual", process: "approval", output: "notify" },
  "website-to-csv": { input: "manual", process: "agent", output: "document" },
  "lead-finder": { input: "manual", process: "agent", output: "document" },
  "lead-research": { input: "manual", process: "agent", output: "document" },
};

/**
 * The workflow templates that make at least one agent, read from oaf-api `src/oaf_api/starters/<module>.py` (the
 * `agents` each builds; `lead-finder` and `market-research` build none). `GET /v1/starters` does not say, so the
 * form's "gets its own robot" line reads it here; a slug not listed says nothing, rather than promise a robot.
 */
const WORKFLOWS_WITH_AGENTS: ReadonlySet<string> = new Set(["newsletter", "competitor-watch", "website-to-csv", "lead-research"]);

/** Whether using `starter` makes an agent: every agent template does; a workflow template only when listed above. */
export function makesAgents(starter: Pick<Starter, "slug" | "kind">): boolean {
  return starter.kind === "agent" || WORKFLOWS_WITH_AGENTS.has(starter.slug);
}

/** The trio of the template `slug`, or null when the table has none. */
export function trioOf(slug: string): Trio | null {
  return Object.hasOwn(TEMPLATE_TRIOS, slug) ? TEMPLATE_TRIOS[slug] : null;
}

export function startersQuery(client: ReturnType<typeof useApi>) {
  return queryOptions({
    queryKey: ["starters"],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/starters");
      if (!data) throw error;
      return data.items;
    },
  });
}

/** A template's own text in the reader's language; the API sends both. */
export function local(text: Schemas["LocalText"], language: string): string {
  return language.startsWith("es") ? text.es : text.en;
}

export const isList = (field: StarterField) => field.kind.endsWith("_list");

const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

export function firstDraft(starter: Starter, language: string): Draft {
  const first = (field: StarterField): string | boolean => {
    if (field.kind === "switch") return false;
    if (field.kind === "time") return "08:00";
    if (field.kind === "time_zone") return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    return field.name === "name" ? local(starter.title, language) : "";
  };
  return Object.fromEntries(starter.fields.map((field) => [field.name, first(field)]));
}

/** The `values` to send: a list as a list, and an optional blank left out. */
export function valuesOf(starter: Starter, draft: Draft): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const field of starter.fields) {
    const held = draft[field.name];
    const value = typeof held === "string" ? (isList(field) ? lines(held) : held.trim()) : held;
    if (value !== "" && !(Array.isArray(value) && value.length === 0)) values[field.name] = value;
  }
  return values;
}

export function isComplete(starter: Starter, draft: Draft): boolean {
  const values = valuesOf(starter, draft);
  return starter.fields.every((field) => !field.required || field.name in values);
}

const REASONS = ["required", "too_long", "characters", "url", "email", "too_many", "time", "time_zone", "connection_kind"] as const;
export type Reason = (typeof REASONS)[number] | "other";

/** The field a refusal is about, and why; `null` when it is not about one value of this request. */
export function refusalOf(error: ApiErrorBody): { field: string; reason: Reason } | null {
  if (error.error.code !== "request.validation") return null;
  const { field, reason } = (error.error.details ?? {}) as Record<string, unknown>;
  if (typeof field !== "string") return null;
  return { field, reason: REASONS.find((r) => r === reason) ?? "other" };
}

/** Whether the person may create both things a template makes. The service checks it again. */
export function useMayUse(): boolean {
  const actions = useMyActions();
  return actions.has(WORKFLOW_EDIT) && actions.has(AGENT_EDIT);
}
