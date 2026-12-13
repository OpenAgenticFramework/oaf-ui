// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi's definition export and import (oaf-api#98): `exportDefinitions`,
 * `previewDefinitionImport` and `importDefinitions`, held to the rules the contract states and in
 * the order it states them.
 *
 * **It round-trips for real, and that is the point.** The export walks each named agent and
 * workflow, takes what they depend on with them, and **replaces every id**: a model becomes a model
 * blank, a connection becomes a connection blank, and a node that calls an agent or a sub-workflow
 * names that item's **local name** in the place its id was. The import puts this install's own ids
 * back. So a screen test can export here, throw the workspace away, import the same bytes and find
 * drafts that point at the right things — which is the sentence oaf-ui#73 is done when, and not
 * something a fake answering a fixed document could show.
 *
 * What it models, because a screen draws it:
 *
 * - **`left_out`** per item: the knowledge, notes, tests and published versions this fake holds for
 *   it. An item with none of those leaves nothing behind and says nothing.
 * - **`may_hold_secrets`** per item: where a person typed free text — a workflow's variables, a tool
 *   step's argument fields, an agent's engine settings. Those values are copied as they are.
 * - **`missing`**: a tool version or step kind the file names and this install does not have. The
 *   preview reports every one; the import refuses while any remains.
 * - **the blanks**, with `used_by`, so three blanks on one screen can be told apart.
 *
 * **Who may call it.** The fake asks for `agent.edit` to take an agent and `workflow.edit` to take a
 * workflow, and for both to import — the same rule the screens gate their buttons on. The service
 * decides either way; this is here so a test of the gating has something to be refused by.
 */
import type { components } from "./schema";

type Schemas = components["schemas"];
type Bundle = Schemas["DefinitionBundle"];
type BundleAgent = Schemas["BundleAgent"];
type BundleWorkflow = Schemas["BundleWorkflow"];
type BundleTool = Schemas["BundleTool"];
type Preview = Schemas["DefinitionImportPreview"];
type Missing = Schemas["MissingDependency"];
type Node = Schemas["Node"];
type Graph = Schemas["WorkflowGraph"];

/** One agent as the rest of the fake holds it, cut to what an export reads. */
export interface ExportableAgent {
  id: string;
  name: string;
  prompt?: string | null;
  purpose?: string | null;
  role?: string | null;
  guidelines?: string | null;
  background_knowledge?: string | null;
  allowed_hosts?: string[];
  connections?: string[];
  child_agents?: string[];
  tools?: { tool_id: string; schema_version: number; approval_off?: boolean; safe_after_untrusted?: boolean }[];
  model?: { provider_id: string; model_name: string } | null;
  fallback?: { provider_id: string; model_name: string }[] | "use_tenant";
  memory?: Schemas["AgentMemory"];
  engine_settings?: Record<string, unknown>;
  specialisation?: string | null;
  summary_only?: boolean;
  long_lived?: boolean;
  runner_labels?: string[];
}

/** One workflow as the rest of the fake holds it, cut to what an export reads. */
export interface ExportableWorkflow {
  id: string;
  name: string;
  description?: string;
  graph: Graph;
  settings: Schemas["WorkflowSettings"];
}

export interface DefinitionsHost {
  may(action: string): boolean;
  json(body: unknown, status?: number): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
  clock(): string;
  agents(): ExportableAgent[];
  workflows(): ExportableWorkflow[];
  connections(): { id: string; name: string; kind: string }[];
  providers(): { id: string; kind: string }[];
  /** The tool versions this install has (`listTools`), for the missing-dependency check. */
  tools(): { tool_id: string; schema_version: number }[];
  /** The step kinds this install has (`listNodeKinds`). */
  nodeKinds(): { slug: string; version: number }[];
  /** The agent types this install lists (`listAgentSpecialisations`); one it lacks is dropped. */
  specialisations(): string[];
  /** What this fake knows an agent left behind: knowledge, notes, tests, published versions. */
  leftOutOfAgent(agentId: string): string[];
  leftOutOfWorkflow(workflowId: string): string[];
  /** Creates a draft agent and answers its id; the import writes the file's fields onto it. */
  createAgent(name: string): string;
  writeAgent(agentId: string, fields: Partial<ExportableAgent>): void;
  createWorkflow(name: string, description: string, graph: Graph, settings: Schemas["WorkflowSettings"]): string;
  /** Replaces a created workflow's graph or settings, for the ids only a finished import knows. */
  writeWorkflowDraft(workflowId: string, fields: { graph?: Graph; settings?: Schemas["WorkflowSettings"] }): void;
  deleteAgent(agentId: string): void;
  deleteWorkflow(workflowId: string): void;
}

/** The format version this release writes and reads. */
export const FORMAT_VERSION = 1;

/** The limit `request.too_large` reports, in bytes of canonical JSON. */
export const SIZE_LIMIT = 512 * 1024;

/** How deep a file may be nested before `too_deep`. */
export const DEPTH_LIMIT = 40;

const MAX_ITEMS = 50;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * One item of a file, with every field a definition document carries at its default.
 *
 * For a test that is about one or two of those fields: writing the other thirty out each time is
 * how a fixture stops saying which field the test is about. The defaults are the service's own.
 */
export function bundleAgent(over: Partial<BundleAgent> & { name: string }): BundleAgent {
  return {
    prompt: "",
    engine_settings: {},
    fallback: "use_tenant",
    long_lived: false,
    memory: { conversation: false, notes: false, notes_scope: "agent" },
    summary_only: false,
    ...over,
  };
}

export function bundleWorkflow(over: Partial<BundleWorkflow> & { name: string }): BundleWorkflow {
  return {
    description: "",
    graph: { nodes: [], edges: [] },
    settings: { allowed_hosts: [], runner_labels: [], summary_only: false, vars: {} },
    ...over,
  };
}

/** A blank's local name: readable, stable, and never an id of the install it came from. */
function blankName(prefix: string, label: string, taken: Set<string>): string {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const base = slug === "" ? prefix : `${prefix}-${slug}`;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
  taken.add(name);
  return name;
}

function depthOf(value: unknown, at = 1): number {
  if (value === null || typeof value !== "object") return at;
  const children = Object.values(value as Record<string, unknown>);
  return children.length === 0 ? at : Math.max(...children.map((child) => depthOf(child, at + 1)));
}

/** Anything that looks like an id of the install a file came from: what `holds_an_identifier` is for. */
const ID_SHAPE = /^(agt|wf|conn|prv|usr|ten|mem|file)_[A-Za-z0-9]{1,}$/;

function carriesAnIdentifier(value: unknown): boolean {
  if (typeof value === "string") return ID_SHAPE.test(value);
  if (Array.isArray(value)) return value.some(carriesAnIdentifier);
  if (value !== null && typeof value === "object") return Object.values(value as Record<string, unknown>).some(carriesAnIdentifier);
  return false;
}

const toolRef = (tool: { tool_id: string; schema_version: number }) => `${tool.tool_id}@${tool.schema_version}`;
const kindRef = (kind: { slug: string; version: number }) => `${kind.slug}@${kind.version}`;

/** The settings of one node, as a readable record. */
const settingsOf = (node: Node): Record<string, unknown> => (node.settings ?? {}) as Record<string, unknown>;

export class FakeDefinitions {
  /** The next import (or its preview) is refused with these, whatever the file holds. */
  refuseNext: { status: number; code: string; details?: Record<string, unknown> } | null = null;
  /** Every body `exportDefinitions` was called with, for a test of what the screen asked for. */
  readonly exportCalls: { agent_ids: string[]; workflow_ids: string[] }[] = [];
  /** Every body `importDefinitions` was called with. */
  readonly importCalls: unknown[] = [];

  constructor(private readonly host: DefinitionsHost) {}

  route(req: { method: string; body: unknown }, path: string): Response | null {
    if (req.method !== "POST") return null;
    if (path === "/v1/definitions/export") return this.export(req.body);
    if (path === "/v1/definitions/import/preview") return this.preview(req.body);
    if (path === "/v1/definitions/import") return this.import(req.body);
    return null;
  }

  // ---- exportDefinitions -----------------------------------------------------------------------

  private export(body: unknown): Response {
    const h = this.host;
    const asked = (body ?? {}) as { agent_ids?: string[]; workflow_ids?: string[] };
    const agentIds = asked.agent_ids ?? [];
    const workflowIds = asked.workflow_ids ?? [];
    this.exportCalls.push({ agent_ids: [...agentIds], workflow_ids: [...workflowIds] });
    if (agentIds.length > MAX_ITEMS || workflowIds.length > MAX_ITEMS) return h.error(422, "request.validation", { reason: "too_many_items" });
    if (agentIds.length === 0 && workflowIds.length === 0) return h.error(422, "request.validation", { reason: "empty" });
    if (agentIds.length > 0 && !h.may("agent.edit")) return h.error(403, "auth.forbidden");
    if (workflowIds.length > 0 && !h.may("workflow.edit")) return h.error(403, "auth.forbidden");

    // What they depend on is taken too, so the walk keeps going until nothing new is named.
    const agents = new Map<string, ExportableAgent>();
    const workflows = new Map<string, ExportableWorkflow>();
    const pending = [
      ...agentIds.map((id) => ({ kind: "agent" as const, id })),
      ...workflowIds.map((id) => ({ kind: "workflow" as const, id })),
    ];
    for (let next = pending.shift(); next; next = pending.shift()) {
      if (next.kind === "agent") {
        if (agents.has(next.id)) continue;
        const agent = h.agents().find((a) => a.id === next.id);
        if (!agent) return h.error(404, "agent.not_found");
        agents.set(agent.id, agent);
        for (const child of agent.child_agents ?? []) pending.push({ kind: "agent", id: child });
      } else {
        if (workflows.has(next.id)) continue;
        const workflow = h.workflows().find((w) => w.id === next.id);
        if (!workflow) return h.error(404, "workflow.not_found");
        workflows.set(workflow.id, workflow);
        if (workflow.settings.error_workflow_id) pending.push({ kind: "workflow", id: workflow.settings.error_workflow_id });
        for (const node of workflow.graph.nodes ?? []) {
          const settings = settingsOf(node);
          if (node.kind.slug === "agent.published" && typeof settings.agent_id === "string") pending.push({ kind: "agent", id: settings.agent_id });
          if (node.kind.slug === "logic.subworkflow" && typeof settings.workflow_id === "string") pending.push({ kind: "workflow", id: settings.workflow_id });
        }
      }
    }

    // One blank per connection and per model used anywhere in the file, named once and pointed at
    // by local name from every place that used its id.
    const taken = new Set<string>();
    const connectionBlanks = new Map<string, Schemas["BundleConnectionBlank"]>();
    const modelBlanks = new Map<string, Schemas["BundleModelBlank"]>();
    const connectionBlankOf = (connectionId: string, usedBy: string): string => {
      const held = connectionBlanks.get(connectionId);
      if (held) {
        held.used_by = [...(held.used_by ?? []), usedBy];
        return held.name;
      }
      const connection = this.host.connections().find((c) => c.id === connectionId);
      const blank: Schemas["BundleConnectionBlank"] = {
        name: blankName("account", connection?.name ?? "account", taken),
        kind: connection?.kind ?? null,
        used_by: [usedBy],
      };
      connectionBlanks.set(connectionId, blank);
      return blank.name;
    };
    const modelBlankOf = (model: { provider_id: string; model_name: string }, usedBy: string): string => {
      const key = `${model.provider_id}/${model.model_name}`;
      const held = modelBlanks.get(key);
      if (held) {
        held.used_by = [...(held.used_by ?? []), usedBy];
        return held.name;
      }
      const provider = this.host.providers().find((p) => p.id === model.provider_id);
      const blank: Schemas["BundleModelBlank"] = {
        name: blankName("model", model.model_name, taken),
        model_name: model.model_name,
        provider_kind: provider?.kind ?? null,
        used_by: [usedBy],
      };
      modelBlanks.set(key, blank);
      return blank.name;
    };

    const nameOfAgent = new Map([...agents.values()].map((a) => [a.id, a.name]));
    const nameOfWorkflow = new Map([...workflows.values()].map((w) => [w.id, w.name]));
    const removedIds: string[] = [];

    const bundleAgents: BundleAgent[] = [...agents.values()].map((agent) => {
      const mayHold: string[] = [];
      for (const key of Object.keys(agent.engine_settings ?? {})) mayHold.push(`engine_settings.${key}`);
      const connections = (agent.connections ?? []).map((id) => {
        removedIds.push(`agents.${agent.name}.connections`);
        return connectionBlankOf(id, agent.name);
      });
      const engineSettings = clone(agent.engine_settings ?? {}) as Record<string, unknown>;
      // A connection inside the engine settings names a blank in the place its id was.
      for (const [key, value] of Object.entries(engineSettings))
        if (typeof value === "string" && this.host.connections().some((c) => c.id === value)) {
          engineSettings[key] = connectionBlankOf(value, agent.name);
          removedIds.push(`agents.${agent.name}.engine_settings.${key}`);
        }
      if (agent.model) removedIds.push(`agents.${agent.name}.model`);
      return {
        name: agent.name,
        prompt: agent.prompt ?? "",
        purpose: agent.purpose ?? null,
        role: agent.role ?? null,
        guidelines: agent.guidelines ?? null,
        background_knowledge: agent.background_knowledge ?? null,
        allowed_hosts: [...(agent.allowed_hosts ?? [])],
        connections,
        child_agents: (agent.child_agents ?? []).map((id) => nameOfAgent.get(id) ?? id),
        tools: (agent.tools ?? []).map(
          (tool): BundleTool => ({
            tool_id: tool.tool_id,
            schema_version: tool.schema_version,
            approval_off: tool.approval_off ?? false,
            safe_after_untrusted: tool.safe_after_untrusted ?? false,
          }),
        ),
        model: agent.model ? modelBlankOf(agent.model, agent.name) : null,
        // Each fallback model is a blank too, named from the same pool as the main one, so two
        // agents falling back to the same model share one blank and one answer fills both.
        fallback: Array.isArray(agent.fallback) ? agent.fallback.map((model) => modelBlankOf(model, agent.name)) : "use_tenant",
        memory: agent.memory ?? { conversation: false, notes: false, notes_scope: "agent" },
        engine_settings: engineSettings as Schemas["AgentEngineSettings"],
        specialisation: agent.specialisation ?? null,
        summary_only: agent.summary_only ?? false,
        long_lived: agent.long_lived ?? false,
        runner_labels: [...(agent.runner_labels ?? [])],
        left_out: this.host.leftOutOfAgent(agent.id),
        may_hold_secrets: mayHold,
      };
    });

    const bundleWorkflows: BundleWorkflow[] = [...workflows.values()].map((workflow) => {
      const mayHold: string[] = Object.keys(workflow.settings.vars ?? {}).map((key) => `settings.vars.${key}`);
      const graph = clone(workflow.graph);
      for (const node of graph.nodes ?? []) {
        const settings = settingsOf(node);
        if (node.kind.slug === "agent.published" && typeof settings.agent_id === "string") {
          settings.agent_id = nameOfAgent.get(settings.agent_id) ?? settings.agent_id;
          removedIds.push(`workflows.${workflow.name}.${node.id}.agent_id`);
        }
        if (node.kind.slug === "logic.subworkflow" && typeof settings.workflow_id === "string") {
          settings.workflow_id = nameOfWorkflow.get(settings.workflow_id) ?? settings.workflow_id;
          removedIds.push(`workflows.${workflow.name}.${node.id}.workflow_id`);
        }
        if (typeof settings.connection_id === "string") {
          settings.connection_id = connectionBlankOf(settings.connection_id, `${workflow.name} / ${node.id}`);
          removedIds.push(`workflows.${workflow.name}.${node.id}.connection_id`);
        }
        const args = settings.args as { fields?: Record<string, unknown> } | undefined;
        for (const field of Object.keys(args?.fields ?? {})) mayHold.push(`${node.id}.args.${field}`);
      }
      const settings = clone(workflow.settings);
      if (settings.error_workflow_id) {
        settings.error_workflow_id = nameOfWorkflow.get(settings.error_workflow_id) ?? settings.error_workflow_id;
        removedIds.push(`workflows.${workflow.name}.settings.error_workflow_id`);
      }
      return {
        name: workflow.name,
        description: workflow.description ?? "",
        graph,
        settings,
        left_out: this.host.leftOutOfWorkflow(workflow.id),
        may_hold_secrets: mayHold,
      };
    });

    const bundle: Bundle = {
      format_version: FORMAT_VERSION,
      exported_at: h.clock(),
      agents: bundleAgents,
      workflows: bundleWorkflows,
      connections: [...connectionBlanks.values()],
      models: [...modelBlanks.values()],
      removed_ids: [...new Set(removedIds)],
    };
    return h.json(bundle);
  }

  // ---- previewDefinitionImport ------------------------------------------------------------------

  /** The checks both import routes make on the file itself, in the order the contract states them. */
  private checkFile(body: unknown): { bundle: Bundle } | { refused: Response } {
    const h = this.host;
    const sent = (body ?? {}) as { bundle?: unknown };
    const bundle = sent.bundle as Bundle | undefined;
    if (bundle === null || typeof bundle !== "object" || typeof bundle.format_version !== "number") return { refused: h.error(422, "request.validation", { reason: "required" }) };
    if (bundle.format_version !== FORMAT_VERSION) return { refused: h.error(422, "request.validation", { reason: "unsupported", field: "format_version" }) };
    if (JSON.stringify(bundle).length > SIZE_LIMIT) return { refused: h.error(413, "request.too_large", { limit: SIZE_LIMIT }) };
    if (depthOf(bundle) > DEPTH_LIMIT) return { refused: h.error(422, "request.validation", { reason: "too_deep" }) };
    const agents = bundle.agents ?? [];
    const workflows = bundle.workflows ?? [];
    if (agents.length > MAX_ITEMS || workflows.length > MAX_ITEMS) return { refused: h.error(422, "request.validation", { reason: "too_many_items" }) };
    if (agents.length === 0 && workflows.length === 0) return { refused: h.error(422, "request.validation", { reason: "empty" }) };
    const names = [...agents.map((a) => `agent:${a.name}`), ...workflows.map((w) => `workflow:${w.name}`)];
    if (new Set(names).size !== names.length) return { refused: h.error(422, "request.validation", { reason: "duplicate_name" }) };
    // An id of the install the file came from must not be in it: the export replaced every one.
    const withoutRemoved = { ...bundle, removed_ids: [] };
    if (carriesAnIdentifier(withoutRemoved)) return { refused: h.error(422, "request.validation", { reason: "holds_an_identifier" }) };
    // Everything the file points at must be in the file.
    const blankNames = new Set([...(bundle.connections ?? []).map((c) => c.name), ...(bundle.models ?? []).map((m) => m.name)]);
    const agentNames = new Set(agents.map((a) => a.name));
    for (const agent of agents) {
      if (agent.model !== null && agent.model !== undefined && !blankNames.has(agent.model)) return { refused: h.error(422, "request.validation", { reason: "unknown_reference" }) };
      for (const used of agent.connections ?? []) if (!blankNames.has(used)) return { refused: h.error(422, "request.validation", { reason: "unknown_reference" }) };
      if (Array.isArray(agent.fallback)) for (const used of agent.fallback) if (!blankNames.has(used)) return { refused: h.error(422, "request.validation", { reason: "unknown_reference" }) };
      for (const child of agent.child_agents ?? []) if (!agentNames.has(child)) return { refused: h.error(422, "request.validation", { reason: "unknown_reference" }) };
    }
    return { bundle };
  }

  /** The tool versions and step kinds the file needs that this install does not have. */
  private missingOf(bundle: Bundle): Missing[] {
    const haveTools = new Set(this.host.tools().map(toolRef));
    const haveKinds = new Set(this.host.nodeKinds().map(kindRef));
    const found = new Map<string, Missing>();
    const note = (kind: "tool" | "node_kind", ref: string, neededBy: string) => {
      const held = found.get(`${kind}:${ref}`);
      if (held) held.needed_by = [...(held.needed_by ?? []), neededBy];
      else found.set(`${kind}:${ref}`, { kind, ref, needed_by: [neededBy] });
    };
    for (const agent of bundle.agents ?? [])
      for (const tool of agent.tools ?? []) if (!haveTools.has(toolRef(tool))) note("tool", toolRef(tool), agent.name);
    for (const workflow of bundle.workflows ?? [])
      for (const node of workflow.graph?.nodes ?? []) {
        if (!haveKinds.has(kindRef(node.kind))) note("node_kind", kindRef(node.kind), `${workflow.name} / ${node.id}`);
        const tool = settingsOf(node).tool as { tool_id?: string; schema_version?: number } | undefined;
        if (tool?.tool_id && typeof tool.schema_version === "number" && !haveTools.has(toolRef(tool as BundleTool)))
          note("tool", toolRef(tool as BundleTool), `${workflow.name} / ${node.id}`);
      }
    return [...found.values()];
  }

  private preview(body: unknown): Response {
    const h = this.host;
    if (this.refuseNext) {
      const { status, code, details } = this.refuseNext;
      this.refuseNext = null;
      return h.error(status, code, details);
    }
    const checked = this.checkFile(body);
    if ("refused" in checked) return checked.refused;
    const { bundle } = checked;
    const secrets = [...(bundle.agents ?? []), ...(bundle.workflows ?? [])]
      .filter((item) => (item.may_hold_secrets ?? []).length > 0)
      .map((item) => ({ item: item.name, where: [...(item.may_hold_secrets ?? [])] }));
    const preview: Preview = {
      format_version: bundle.format_version,
      agents: (bundle.agents ?? []).map((a) => a.name),
      workflows: (bundle.workflows ?? []).map((w) => w.name),
      connections: clone(bundle.connections ?? []),
      models: clone(bundle.models ?? []),
      may_hold_secrets: secrets,
      missing: this.missingOf(bundle),
    };
    return h.json(preview);
  }

  // ---- importDefinitions ------------------------------------------------------------------------

  private import(body: unknown): Response {
    const h = this.host;
    this.importCalls.push(body);
    if (this.refuseNext) {
      const { status, code, details } = this.refuseNext;
      this.refuseNext = null;
      return h.error(status, code, details);
    }
    if (!h.may("agent.edit") || !h.may("workflow.edit")) return h.error(403, "auth.forbidden");
    const checked = this.checkFile(body);
    if ("refused" in checked) return checked.refused;
    const { bundle } = checked;
    const missing = this.missingOf(bundle);
    if (missing.length > 0) {
      const tools = missing.filter((m) => m.kind === "tool");
      return tools.length > 0
        ? h.error(422, "tool.version_not_found", { missing: tools.map((m) => m.ref) })
        : h.error(422, "workflow.node_kind_not_found", { missing: missing.map((m) => m.ref) });
    }

    const sent = (body ?? {}) as { connections?: Record<string, string>; models?: Record<string, { provider_id: string; model_name: string }> };
    const answeredConnections = sent.connections ?? {};
    const answeredModels = sent.models ?? {};
    // Every blank the file lists must be answered, and nothing else may be.
    for (const blank of bundle.connections ?? []) if (!answeredConnections[blank.name]) return h.error(422, "request.validation", { reason: "missing", field: blank.name });
    for (const blank of bundle.models ?? []) if (!answeredModels[blank.name]) return h.error(422, "request.validation", { reason: "missing", field: blank.name });
    const blankNames = new Set([...(bundle.connections ?? []).map((c) => c.name), ...(bundle.models ?? []).map((m) => m.name)]);
    for (const name of [...Object.keys(answeredConnections), ...Object.keys(answeredModels)])
      if (!blankNames.has(name)) return h.error(422, "request.validation", { reason: "unknown", field: name });

    // The connection each blank became, and the kind it has to be.
    const connectionOf = new Map<string, string>();
    for (const blank of bundle.connections ?? []) {
      const chosen = h.connections().find((c) => c.id === answeredConnections[blank.name]);
      if (!chosen) return h.error(404, "connection.not_found");
      if (blank.kind && chosen.kind !== blank.kind) return h.error(422, "request.validation", { reason: "connection_kind", field: blank.name, expected: blank.kind });
      connectionOf.set(blank.name, chosen.id);
    }
    // A model's provider kind need not match; it must be this workspace's provider.
    const modelOf = new Map<string, { provider_id: string; model_name: string }>();
    for (const blank of bundle.models ?? []) {
      const chosen = answeredModels[blank.name];
      if (!h.providers().some((p) => p.id === chosen.provider_id)) return h.error(404, "provider.not_found");
      modelOf.set(blank.name, chosen);
    }

    // Nothing is published and nothing already here is changed: every item is a new draft. Agents
    // first, so a workflow's node can name the id of the agent this import just made.
    const madeAgents: { name: string; agent_id: string }[] = [];
    const madeWorkflows: { name: string; workflow_id: string }[] = [];
    const undo = () => {
      for (const made of madeWorkflows) h.deleteWorkflow(made.workflow_id);
      for (const made of madeAgents) h.deleteAgent(made.agent_id);
    };
    const specialisations = new Set(h.specialisations());
    for (const agent of bundle.agents ?? []) madeAgents.push({ name: agent.name, agent_id: h.createAgent(agent.name) });
    const idOfAgent = new Map(madeAgents.map((m) => [m.name, m.agent_id]));
    for (const agent of bundle.agents ?? []) {
      const engineSettings = clone((agent.engine_settings ?? {}) as Record<string, unknown>);
      for (const [key, value] of Object.entries(engineSettings)) if (typeof value === "string" && connectionOf.has(value)) engineSettings[key] = connectionOf.get(value)!;
      h.writeAgent(idOfAgent.get(agent.name)!, {
        prompt: agent.prompt ?? "",
        purpose: agent.purpose ?? null,
        role: agent.role ?? null,
        guidelines: agent.guidelines ?? null,
        background_knowledge: agent.background_knowledge ?? null,
        allowed_hosts: [...(agent.allowed_hosts ?? [])],
        connections: (agent.connections ?? []).map((name) => connectionOf.get(name)!),
        child_agents: (agent.child_agents ?? []).map((name) => idOfAgent.get(name)!),
        tools: (agent.tools ?? []).map((t) => ({ ...t })),
        model: agent.model ? (modelOf.get(agent.model) ?? null) : null,
        fallback: Array.isArray(agent.fallback) ? agent.fallback.map((name) => modelOf.get(name)!).filter(Boolean) : "use_tenant",
        memory: agent.memory ?? { conversation: false, notes: false, notes_scope: "agent" },
        engine_settings: engineSettings,
        // An agent type this install does not list is dropped rather than refused: it only seeds
        // the prompt and the guidelines, which the file's own draft has already replaced.
        specialisation: agent.specialisation && specialisations.has(agent.specialisation) ? agent.specialisation : null,
        summary_only: agent.summary_only ?? false,
        long_lived: agent.long_lived ?? false,
        runner_labels: [...(agent.runner_labels ?? [])],
      });
    }
    // A workflow is created with every id this import already knows, and the names of other
    // workflows of the file are left for the second pass: an error workflow or a sub-workflow can
    // name a workflow this import has not created yet, and two of them may name each other.
    const drafts = new Map<string, { graph: Graph; settings: Schemas["WorkflowSettings"] }>();
    for (const workflow of bundle.workflows ?? []) {
      const graph = clone(workflow.graph ?? { nodes: [], edges: [] });
      for (const node of graph.nodes ?? []) {
        const settings = settingsOf(node);
        if (node.kind.slug === "agent.published" && typeof settings.agent_id === "string") {
          const made = idOfAgent.get(settings.agent_id);
          if (!made) {
            undo();
            return h.error(422, "request.validation", { reason: "unknown_reference" });
          }
          settings.agent_id = made;
        }
        if (typeof settings.connection_id === "string" && connectionOf.has(settings.connection_id)) settings.connection_id = connectionOf.get(settings.connection_id)!;
      }
      const settings = clone(workflow.settings ?? { allowed_hosts: [], runner_labels: [], summary_only: false, vars: {} });
      const errorWorkflow = settings.error_workflow_id;
      const id = h.createWorkflow(workflow.name, workflow.description ?? "", graph, { ...settings, error_workflow_id: null });
      madeWorkflows.push({ name: workflow.name, workflow_id: id });
      drafts.set(id, { graph, settings: { ...settings, error_workflow_id: errorWorkflow ?? null } });
    }
    const idOfWorkflow = new Map(madeWorkflows.map((m) => [m.name, m.workflow_id]));
    for (const made of madeWorkflows) {
      const draft = drafts.get(made.workflow_id)!;
      const fields: { graph?: Graph; settings?: Schemas["WorkflowSettings"] } = {};
      for (const node of draft.graph.nodes ?? []) {
        const settings = settingsOf(node);
        if (node.kind.slug !== "logic.subworkflow" || typeof settings.workflow_id !== "string") continue;
        const target = idOfWorkflow.get(settings.workflow_id);
        if (!target) {
          undo();
          return h.error(422, "request.validation", { reason: "unknown_reference" });
        }
        settings.workflow_id = target;
        fields.graph = draft.graph;
      }
      if (draft.settings.error_workflow_id) {
        const target = idOfWorkflow.get(draft.settings.error_workflow_id);
        if (!target) {
          undo();
          return h.error(422, "request.validation", { reason: "unknown_reference" });
        }
        fields.settings = { ...draft.settings, error_workflow_id: target };
      }
      if (fields.graph || fields.settings) h.writeWorkflowDraft(made.workflow_id, fields);
    }
    return h.json({ agents: madeAgents, workflows: madeWorkflows }, 201);
  }
}
