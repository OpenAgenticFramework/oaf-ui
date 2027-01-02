// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What the agent diagram shows** (proposal v1 section 4.7, slice C3a): the agent read left to right
 * as four stages — what starts it, the agent itself, what it can use, what it gives back — built from
 * the values the page already holds (the draft or the live version on screen, the triggers, the tool
 * catalogue, the knowledge read). Pure, so the stages are tested without a browser.
 *
 * Every node names the place in the Edit tab that changes it (`target`): a section of the form and,
 * where there is one, the label of its field. The diagram is the same anatomy as the form, never a
 * model of its own.
 */
import type { DirectoryEntry } from "../../ds/avatar";
import type { NodeRole } from "../../ds/canvas/shapes";
import type { Translate as TFunction } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import ioWords from "../../i18n/lazy/agentIo.json";
import knowledgeWords from "../../i18n/lazy/agentKnowledge.json";
import type { Agent } from "./agents";
import type { DraftValues } from "./draft";
import type { Trigger } from "./entryPoints";
import type { AgentKnowledge } from "./KnowledgeSection";
import type { ToolSummary } from "./catalogue";

addCatalogue(agentsScreenWords);
addCatalogue(ioWords);
addCatalogue(knowledgeWords);

/** The Edit tab's sections, by the ids of the profile's tabs they were. */
export type EditSection = "configuration" | "ai_tools" | "memory" | "triggers_api" | "tests";

export interface NodeTarget {
  section: EditSection;
  /** The text of the field's label, or of its section's heading, to focus inside that section. */
  find?: string;
}

export type NodeIcon =
  | "conversation"
  | "api"
  | "webhook"
  | "schedule"
  | "watcher"
  | "email"
  | "agent"
  | "instructions"
  | "model"
  | "memory"
  | "limits"
  | "tool"
  | "knowledge"
  | "child"
  | "hosts"
  | "output_text"
  | "output_structured"
  | "reply";

/** `off`: shown but not working (a draft's entry points, a switched-off trigger). `problem`: needs fixing. */
export type NodeStatus = "off" | "problem";

export interface DiagramNode {
  id: string;
  icon: NodeIcon;
  /**
   * The node's role, which draws its shape (the canvas's roles, src/ds/canvas/shapes.ts): every input a
   * `start`, a tool or the allowed hosts a `tool`, the knowledge `data`, a sub-agent an `agent`, every
   * output an `end`. The agent itself is always an `agent`.
   */
  role: NodeRole;
  /** The node's name: its button's text. */
  title: string;
  /** Whether the title is code (a tool id): drawn in the mono face. */
  code?: boolean;
  /** The kind line under the name ("Tool · read-only"). */
  kind: string;
  /** Short words below, each its own line ("Turns on when published"). */
  notes: string[];
  /** A badge for what must not be missed ("Needs approval"), icon and word. */
  badge?: string;
  status?: NodeStatus;
  target: NodeTarget;
  /** A sub-agent's own id, robot seed and uploaded picture: the node draws the agent's avatar in place of its kind's icon. */
  agent?: { id: string; robotSeed: string | null; pictureFileId: string | null };
}

export interface AgentFacet {
  id: "instructions" | "model" | "memory" | "limits";
  icon: NodeIcon;
  label: string;
  value: string;
  status?: NodeStatus;
  target: NodeTarget;
  /** A sub-agent's own id, robot seed and uploaded picture: the node draws the agent's avatar in place of its kind's icon. */
  agent?: { id: string; robotSeed: string | null; pictureFileId: string | null };
}

export interface AgentDiagramData {
  inputs: DiagramNode[];
  agent: {
    id: "agent";
    title: string;
    kind: string;
    facets: AgentFacet[];
    target: NodeTarget;
    /** The agent's own id, its robot seed and its picture as on the draft (`""` none): the node's avatar. */
    agentId: string;
    robotSeed: string;
    pictureFileId: string;
  };
  capabilities: DiagramNode[];
  outputs: DiagramNode[];
}

export interface DiagramInput {
  agent: Agent;
  values: DraftValues;
  /** The robot the page head draws (the one just chosen while its save is out, else the saved one). */
  robotSeed?: string;
  /** The agent's triggers, when this person may read them; `undefined` while unknown. */
  triggers?: readonly Trigger[];
  tools?: readonly ToolSummary[];
  knowledge?: AgentKnowledge;
  /**
   * Every agent the person may read, by id (the agent directory), for the names of the sub-agents;
   * `undefined` while it is being read. A sub-agent missing from a read list is one the person may not
   * read: it is named "An agent you can't see", never by its id; while the list is read, its name is empty.
   */
  agentNames?: ReadonlyMap<string, string>;
  /** The same agents' uploaded pictures (`avatar_file_id`) by id; an agent with none is absent. */
  agentPictures?: ReadonlyMap<string, string>;
  /** The same agents' robot seeds (`avatar_seed`) by id. */
  agentSeeds?: ReadonlyMap<string, string>;
}

/** The diagram's sub-agent names, robots and pictures from the agent directory; all `undefined` while it is read. */
export function directoryNames(directory: ReadonlyMap<string, DirectoryEntry> | undefined): Pick<DiagramInput, "agentNames" | "agentPictures" | "agentSeeds"> {
  if (!directory) return {};
  const entries = [...directory];
  return {
    agentNames: new Map(entries.map(([id, entry]) => [id, entry.name])),
    agentPictures: new Map(entries.flatMap(([id, entry]) => (entry.pictureFileId ? [[id, entry.pictureFileId] as const] : []))),
    agentSeeds: new Map(entries.flatMap(([id, entry]) => (entry.robotSeed ? [[id, entry.robotSeed] as const] : []))),
  };
}

const firstLine = (text: string, max = 80): string => {
  const line = text.trim().split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

/** The rules an agent was given: the non-empty lines of its guidelines. */
export function ruleCount(guidelines: string): number {
  return guidelines.split("\n").filter((l) => l.trim() !== "").length;
}

/** The fields a structured output declares (its top-level properties). */
export function outputFieldCount(schema: DraftValues["outputSchema"]): number {
  const properties = (schema as { properties?: unknown } | null)?.properties;
  return properties && typeof properties === "object" ? Object.keys(properties).length : 0;
}

export function agentDiagram(input: DiagramInput, t: TFunction): AgentDiagramData {
  const { agent, values } = input;
  const published = agent.state === "published";
  const offNote = published ? [] : [t("agent_page.node.off_until_published")];
  const entry: NodeTarget = { section: "triggers_api" };

  const inputs: DiagramNode[] = [
    { id: "in-conversation", icon: "conversation", role: "start", title: t("agent_page.node.conversation"), kind: t("agent_page.node.conversation_kind"), notes: offNote, status: published ? undefined : "off", target: entry },
    { id: "in-api", icon: "api", role: "start", title: t("agent_page.node.api"), kind: t("agent_page.node.api_kind"), notes: offNote, status: published ? undefined : "off", target: entry },
  ];
  for (const trigger of input.triggers ?? []) {
    const working = published && trigger.enabled;
    inputs.push({
      id: `in-trigger-${trigger.id}`,
      icon: trigger.kind,
      role: "start",
      title: triggerTitle(trigger, t),
      kind: trigger.kind === "schedule" ? scheduleKind(trigger, t) : t(`agent_page.node.trigger_${trigger.kind}`),
      notes: !published ? offNote : trigger.enabled ? [] : [t("agent_page.node.trigger_off")],
      status: working ? undefined : "off",
      target: entry,
    });
  }

  const rules = ruleCount(values.guidelines);
  const summary = firstLine(values.prompt);
  const instructions = summary === "" ? t("agent_page.node.instructions_empty") : summary;
  const limits = [
    values.maxRunTimeMinutes.trim() && t("agent_page.node.limit_minutes", { count: Number(values.maxRunTimeMinutes) }),
    values.maxSteps.trim() && t("agent_page.node.limit_steps", { count: Number(values.maxSteps) }),
    values.maxSpend.trim() && t("agent_page.node.limit_spend", { amount: values.maxSpend.trim() }),
  ].filter(Boolean) as string[];
  const memory = [values.conversationMemory && t("agent_page.node.memory_conversation"), values.notesMemory && t("agent_page.node.memory_notes")].filter(Boolean) as string[];

  const facets: AgentFacet[] = [
    {
      id: "instructions",
      icon: "instructions",
      label: t("agent_page.node.instructions"),
      value: rules > 0 ? `${instructions} · ${t("agent_page.node.rules", { count: rules })}` : instructions,
      target: { section: "configuration", find: t("agents.profile.prompt") },
    },
    {
      id: "model",
      icon: "model",
      label: t("agent_page.node.model"),
      value: values.model ? values.model.model_name : t("agent_page.node.model_none"),
      status: values.model ? undefined : "problem",
      target: { section: "ai_tools", find: t("agents.profile.model") },
    },
    {
      id: "memory",
      icon: "memory",
      label: t("agent_page.node.memory"),
      value: memory.length > 0 ? memory.join(" · ") : t("agent_page.node.memory_none"),
      target: { section: "ai_tools", find: t("agents.profile.run_settings") },
    },
    {
      id: "limits",
      icon: "limits",
      label: t("agent_page.node.limits"),
      value: limits.length > 0 ? limits.join(" · ") : t("agent_page.node.limits_workspace"),
      target: { section: "ai_tools", find: t("agents.profile.limits") },
    },
  ];

  const toolIndex = new Map((input.tools ?? []).map((tool) => [tool.tool_id, tool]));
  const capabilities: DiagramNode[] = values.tools.map((choice) => {
    const known = toolIndex.get(choice.tool_id);
    const acts = known?.effect === "write_act";
    return {
      id: `cap-tool-${choice.tool_id}`,
      icon: "tool",
      role: "tool",
      title: choice.tool_id,
      code: true,
      kind: t(acts ? "agent_page.node.tool_kind_acts" : known ? "agent_page.node.tool_kind_read" : "agent_page.node.tool_kind"),
      notes: [],
      badge: acts && !choice.approval_off ? t("agent_page.node.needs_approval") : undefined,
      target: { section: "ai_tools", find: t("agents.profile.tools") },
    };
  });
  const sources = input.knowledge?.sources.length ?? 0;
  if (sources > 0) {
    capabilities.push({
      id: "cap-knowledge",
      icon: "knowledge",
      role: "data",
      title: t("agent_page.node.knowledge"),
      kind: t("agent_page.node.knowledge_kind", { count: sources }),
      notes: input.knowledge?.status === "failed" ? [t("agent_page.node.knowledge_failed")] : [],
      status: input.knowledge?.status === "failed" ? "problem" : undefined,
      target: { section: "configuration", find: t("agents.knowledge.title") },
    });
  }
  for (const child of values.childAgents) {
    capabilities.push({
      id: `cap-child-${child}`,
      icon: "child",
      role: "agent",
      title: input.agentNames ? (input.agentNames.get(child) ?? t("runs.trace.agent_unnamed")) : "",
      kind: t("agent_page.node.child_kind"),
      notes: [],
      target: { section: "ai_tools", find: t("agents.profile.child_agents") },
      agent: { id: child, robotSeed: input.agentSeeds?.get(child) ?? null, pictureFileId: input.agentPictures?.get(child) ?? null },
    });
  }
  if (values.allowedHosts.length > 0) {
    capabilities.push({
      id: "cap-hosts",
      icon: "hosts",
      role: "tool",
      title: t("agent_page.node.hosts"),
      kind: t("agent_page.node.hosts_kind", { count: values.allowedHosts.length }),
      notes: [],
      target: { section: "ai_tools" },
    });
  }

  const fields = outputFieldCount(values.outputSchema);
  const outputs: DiagramNode[] = [
    values.outputSchema
      ? { id: "out-format", icon: "output_structured", role: "end", title: t("agent_page.node.output_structured"), kind: t("agent_page.node.output_structured_kind", { count: fields }), notes: [], target: { section: "configuration", find: t("agents.output.title") } }
      : { id: "out-format", icon: "output_text", role: "end", title: t("agent_page.node.output_text"), kind: t("agent_page.node.output_text_kind"), notes: [], target: { section: "configuration", find: t("agents.output.title") } },
    { id: "out-reply", icon: "reply", role: "end", title: t("agent_page.node.output_reply"), kind: t("agent_page.node.output_reply_kind"), notes: [], target: { section: "configuration", find: t("agents.output.title") } },
  ];

  return {
    inputs,
    agent: {
      id: "agent",
      title: values.name.trim() || agent.name,
      kind: published && agent.current_version ? t("agent_page.node.agent_kind_version", { version: agent.current_version }) : t("agent_page.node.agent_kind_draft"),
      facets,
      target: { section: "configuration", find: t("agents.profile.name") },
      agentId: agent.id,
      robotSeed: input.robotSeed ?? agent.avatar_seed,
      pictureFileId: values.avatarFileId,
    },
    capabilities,
    outputs,
  };
}

function triggerTitle(trigger: Trigger, t: TFunction): string {
  if (trigger.kind === "schedule") {
    const spec = trigger.spec_view as { daily_at?: unknown; every_minutes?: unknown; cron?: unknown };
    if (typeof spec.daily_at === "string" && spec.daily_at) return t("agent_page.node.schedule_daily", { time: spec.daily_at });
    if (typeof spec.every_minutes === "number") return t("agent_page.node.schedule_every", { count: spec.every_minutes });
    if (typeof spec.cron === "string" && spec.cron) return spec.cron;
  }
  return t(`agent_page.node.trigger_${trigger.kind}`);
}

function scheduleKind(trigger: Trigger, t: TFunction): string {
  const zone = (trigger.spec_view as { time_zone?: unknown }).time_zone;
  return typeof zone === "string" && zone ? `${t("agent_page.node.trigger_schedule")} · ${zone}` : t("agent_page.node.trigger_schedule");
}

/** Every node of the diagram, in reading order (the list view, focus return). */
export function allNodeIds(data: AgentDiagramData): string[] {
  return [...data.inputs.map((n) => n.id), data.agent.id, ...data.agent.facets.map((f) => `facet-${f.id}`), ...data.capabilities.map((n) => n.id), ...data.outputs.map((n) => n.id)];
}

/** Where a line's direction chevron sits: a point and the angle (degrees) the line runs at there. */
export interface MidChevron {
  x: number;
  y: number;
  angle: number;
}

/** Straight runs shorter than this get no chevron: it would sit on the bends or the arrowhead. */
const CHEVRON_MIN_RUN = 24;

/**
 * The middle of a diagram line's longest straight run, and its direction, for the chevron that points the
 * data's way under reduced motion (approved: static dashes with a mid-edge chevron). Reads the `M`, `H`, `V`
 * and `L` commands the diagram draws (`Q` bends move the pen but count as no run). `null` when no run is
 * long enough.
 */
export function midChevron(d: string): MidChevron | null {
  const tokens = d.match(/[MHVLQ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  let x = 0;
  let y = 0;
  let best: { length: number; from: [number, number]; to: [number, number] } | null = null;
  const run = (nx: number, ny: number) => {
    const length = Math.hypot(nx - x, ny - y);
    if (best === null || length > best.length) best = { length, from: [x, y], to: [nx, ny] };
    x = nx;
    y = ny;
  };
  for (let i = 0; i < tokens.length; ) {
    const command = tokens[i++].toUpperCase();
    const n = () => Number(tokens[i++]);
    if (command === "M") {
      x = n();
      y = n();
    } else if (command === "H") run(n(), y);
    else if (command === "V") run(x, n());
    else if (command === "L") {
      const nx = n();
      run(nx, n());
    } else if (command === "Q") {
      i += 2;
      x = n();
      y = n();
    } else return null;
  }
  const found = best as { length: number; from: [number, number]; to: [number, number] } | null;
  if (found === null || found.length < CHEVRON_MIN_RUN) return null;
  const [[x1, y1], [x2, y2]] = [found.from, found.to];
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2, angle: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI };
}

/**
 * A node the agent calls and that answers: a tool, Knowledge (its searches) or a sub-agent. Each has a pair of
 * lines on the diagram, the call out and the result back (`pairPaths`); the allowed hosts are a rule, not a call,
 * and keep one line.
 */
export function returnsResult(id: string): boolean {
  return id.startsWith("cap-tool-") || id.startsWith("cap-child-") || id === "cap-knowledge";
}

/** How far each line of a pair sits from where one line would run: 12 px between them, room for an arrowhead. */
export const PAIR_OFFSET = 6;

/** An elbow from (x1, y1) to (x2, y2) turning at `vx`, its corners rounded; either way along x. */
function elbow(x1: number, y1: number, x2: number, y2: number, vx: number): string {
  const r = Math.min(6, Math.abs(y2 - y1) / 2, Math.abs(vx - x1), Math.abs(x2 - vx));
  if (r < 1) return `M${x1},${y1} H${x2}`;
  const out = Math.sign(vx - x1) || 1;
  const back = Math.sign(x2 - vx) || 1;
  const v = Math.sign(y2 - y1);
  return `M${x1},${y1} H${vx - out * r} Q${vx},${y1} ${vx},${y1 + v * r} V${y2 - v * r} Q${vx},${y2} ${vx + back * r},${y2} H${x2}`;
}

/**
 * **The two lines between the agent and a node it calls**, parallel and never on top of each other: the call
 * from the agent's right side (`agentX`, at `agentY`) to the node's left side (`nodeX`, at `nodeY`) runs
 * `PAIR_OFFSET` above where one line would, the result back runs as far below it, ending at the agent. Each turns
 * at `mx` moved by the same offset the way that keeps the two apart (outside the bend for the call when the node
 * is lower, inside when it is higher), so the two lines of one pair never cross. Lines of different pairs share
 * the trunks near the agent, so a result line can cross the call trunk of a node below it. In a narrow gap the
 * turns come closer together.
 */
export function pairPaths(agentX: number, agentY: number, nodeX: number, nodeY: number, mx: number): { call: string; result: string } {
  const o = PAIR_OFFSET;
  const lane = Math.min(o, Math.abs(nodeX - agentX) / 6);
  const down = Math.sign(nodeY - agentY);
  return {
    call: elbow(agentX, agentY - o, nodeX - 1, nodeY - o, mx + lane * down),
    result: elbow(nodeX, nodeY + o, agentX + 1, agentY + o, mx - lane * down),
  };
}
