// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What the Templates screens share: the shapes, the read, and the form's values. */
import { queryOptions } from "@tanstack/react-query";
import { Bot, Workflow, type LucideIcon } from "lucide-react";
import type { ApiErrorBody } from "../../api/errors";
import type { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { ANSWER, type Flow } from "../../ds/illustration";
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
 * The agent made from it gets a robot of its own, a free one of the workspace (`avatar_seed`): an agent template's
 * form shows it and lets the person change it before the agent is made (`useNewRobot`).
 */
export function templateRobotId(starter: Pick<Starter, "slug">): string {
  return starter.slug;
}

/** What a template makes, drawn as the drawer draws Agents and Workflows. */
export const KIND_ICON: Record<Starter["kind"], LucideIcon> = { agent: Bot, workflow: Workflow };

/**
 * What each template takes, does and gives, for its card's flow drawing (`FlowStrip`; user, 2026-12-29): `GET
 * /v1/starters` sends no graph, so the card reads it here (a UI table, user 2026-12-30: no API change). Read from the
 * graph each template builds in oaf-api `src/oaf_api/starters/<module>.py`; a change there must change its line.
 *
 * - The steps are its main path in data-flow order. Data steps (`data.code`) and memory (`memory.read`,
 *   `memory.save`) are left out; sending the email is the output (`notify`), not a step.
 * - `each`: an agent that runs once per item (`per_item`). `around`: the memory read also feeds the merge, past the
 *   readers (newsletter, competitor-watch).
 * - A template with `auto_send` on builds no approval step; its approval is drawn all the same (it is there by
 *   default) and its card adds "can ask for approval".
 * - An agent template is its chat input, its own robot (seeded by its slug, as its avatar) and what it gives back:
 *   SEO check saves a report (`files.save_artifact`), Answers from my documents answers in the chat.
 *
 * A workflow slug not listed gets no drawing; an agent slug not listed still gets its robot (`flowOf`).
 */
export const TEMPLATE_FLOWS: Readonly<Record<string, Flow>> = {
  // newsletter.py: daily -> read (agent.published, per_item) -> together (merge, also fed by recall) -> write
  // (agent.quick) -> approve -> send
  newsletter: workflowFlow("schedule", [{ kind: "agent", each: true, around: true }, { kind: "agent" }, { kind: "approval" }], "notify"),
  // competitor_watch.py: daily -> look (agent.published, per_item) -> together (merge, also fed by recall) -> approve -> send
  "competitor-watch": workflowFlow("schedule", [{ kind: "agent", each: true, around: true }, { kind: "approval" }], "notify"),
  // market_research.py: start -> plan (agent.quick) -> search (serpapi.search) -> write (agent.quick) -> approve -> send
  "market-research": workflowFlow("manual", [{ kind: "agent" }, { kind: "tool" }, { kind: "agent" }, { kind: "approval" }], "notify"),
  // lead_finder.py: start -> choose (agent.quick) -> find, search (http.get) -> save (output.write_file)
  "lead-finder": workflowFlow("manual", [{ kind: "agent" }, { kind: "tool" }, { kind: "tool" }], "document"),
  // table.py (both): start -> read (agent.published, per_item) -> save (output.write_file)
  "lead-research": workflowFlow("manual", [{ kind: "agent", each: true }], "document"),
  "website-to-csv": workflowFlow("manual", [{ kind: "agent", each: true }], "document"),
  // seo_check.py: used by chat; saves its report (files.save_artifact) and replies in the chat
  "seo-check": { tint: "blue", input: "chat", steps: [{ kind: "robot", robotSeed: templateRobotId({ slug: "seo-check" }) }], output: "document" },
  // documents.py: questions by chat; a short answer in the chat that names its document
  "answers-from-documents": {
    tint: "blue",
    input: "chat",
    steps: [{ kind: "robot", robotSeed: templateRobotId({ slug: "answers-from-documents" }) }],
    output: ANSWER,
  },
};

function workflowFlow(input: Flow["input"], steps: Flow["steps"], output: Flow["output"]): Flow {
  return { tint: "line", input, steps, output };
}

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

/**
 * The flow of a template: its line in the table. An agent template the table does not list yet (the service shipped
 * it before this build) still shows its own robot, never none (robots are never lost): what every agent does, a chat
 * message in, its robot (seeded by its slug, as its avatar), an answer in the chat. A workflow template not listed has
 * no drawing (its steps are unknown).
 */
export function flowOf(starter: Pick<Starter, "slug" | "kind">): Flow | null {
  if (Object.hasOwn(TEMPLATE_FLOWS, starter.slug)) return TEMPLATE_FLOWS[starter.slug];
  if (starter.kind !== "agent") return null;
  return { tint: "blue", input: "chat", steps: [{ kind: "robot", robotSeed: templateRobotId(starter) }], output: ANSWER };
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
