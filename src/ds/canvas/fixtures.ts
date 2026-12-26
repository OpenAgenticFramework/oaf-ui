// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Fixtures for the canvas while the workflow API (oaf-api#57) is not built: oaf-kernel's `CATALOGUE_V1`
 * (the thirty kinds of P4S-1, each version 1, with their ports, step and modes) and a sample draft.
 *
 * `settings_schema` here carries only each kind's `required` list, which is what the in-memory draft's
 * save check reads. The served catalogue carries the full JSON schema; nothing in the canvas reads more
 * than `required`, and the real save check is the API's.
 */
import type { WorkflowGraph } from "./graph";
import type { NodeKind, NodeKindGroup } from "./nodeKinds";

type Mode = NodeKind["default_mode"];

function kind(
  slug: string,
  step: NodeKind["step"],
  defaultMode: Mode,
  inputs: string[],
  outputs: string[],
  required: string[] = [],
  either = false,
): NodeKind {
  return {
    slug,
    version: 1,
    group: slug.split(".")[0] as NodeKindGroup,
    step,
    default_mode: defaultMode,
    modes: either ? ["per_item", "all_items"] : [defaultMode],
    inputs,
    outputs,
    settings_schema: { type: "object", required },
    label_key: `node_kind.${slug}`,
    deprecated: false,
  };
}

const M = ["main"];

/** The thirty kinds, in the contract's table order. */
export const CATALOGUE_V1: readonly NodeKind[] = [
  kind("trigger.manual", "platform", "all_items", [], M),
  kind("trigger.webhook", "platform", "all_items", [], M),
  kind("trigger.schedule", "platform", "all_items", [], M),
  kind("trigger.watcher", "platform", "all_items", [], M),
  kind("trigger.email", "platform", "all_items", [], M),
  kind("trigger.api", "platform", "all_items", [], M),
  kind("trigger.workflow", "platform", "all_items", [], M),
  kind("agent.published", "platform", "per_item", M, M, ["agent_id"], true),
  kind("agent.quick", "platform", "per_item", M, M, ["quick_agent"], true),
  kind("logic.if", "platform", "per_item", M, ["true", "false"], ["condition"]),
  kind("logic.switch", "platform", "per_item", M, ["case_<n>", "default"], ["cases"]),
  kind("logic.loop", "platform", "all_items", ["main", "loop_back"], ["body", "done"]),
  kind("logic.merge", "platform", "all_items", ["in_<n>"], M, ["inputs"]),
  kind("logic.wait", "platform", "all_items", M, M),
  kind("logic.subworkflow", "platform", "all_items", M, M, ["workflow_id"]),
  kind("logic.stop_error", "platform", "all_items", M, [], ["message"]),
  kind("data.set", "box", "per_item", M, M, ["fields"]),
  kind("data.map", "box", "per_item", M, M, ["fields"]),
  kind("data.filter", "box", "per_item", M, M, ["keep"]),
  kind("data.sort", "box", "all_items", M, M, ["key"]),
  kind("data.aggregate", "box", "all_items", M, M, ["op"]),
  kind("data.code", "box", "per_item", M, M, ["source"], true),
  kind("tool.call", "box", "per_item", M, M, ["tool", "args"], true),
  kind("human.approval", "platform", "all_items", M, ["approved", "rejected"], ["subject"], true),
  kind("human.form", "platform", "all_items", M, ["submitted", "rejected"], ["subject", "form_schema"], true),
  kind("output.respond_webhook", "platform", "all_items", M, M),
  kind("output.webhook", "box", "per_item", M, M, ["connection_id", "path"], true),
  kind("output.write_file", "box", "per_item", M, M, ["name", "content_type", "content"], true),
  kind("output.artifact", "box", "per_item", M, M, ["name", "content_type", "content"], true),
  kind("output.message", "box", "per_item", M, M, ["tool", "to", "subject", "body"], true),
];

/**
 * The phase 4 exit workflow's shape: webhook → agent → branch → approval → output. Settings hold
 * references only; no expression is evaluated anywhere in the UI.
 */
export function sampleDraft(): WorkflowGraph {
  return {
    nodes: [
      { id: "webhook", kind: { slug: "trigger.webhook", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "triage", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: "agt_1" }, position: { x: 280, y: 0 }, mode: "per_item" },
      { id: "urgent", kind: { slug: "logic.if", version: 1 }, settings: { condition: "item.data.urgent" }, position: { x: 560, y: 0 }, mode: "per_item" },
      { id: "approve", kind: { slug: "human.approval", version: 1 }, settings: { subject: "Send the reply" }, position: { x: 840, y: -80 }, mode: "all_items" },
      { id: "reply", kind: { slug: "output.respond_webhook", version: 1 }, settings: {}, position: { x: 1120, y: 0 }, mode: "all_items" },
    ],
    edges: [
      { from_node: "webhook", from_port: "main", to_node: "triage", to_port: "main" },
      { from_node: "triage", from_port: "main", to_node: "urgent", to_port: "main" },
      { from_node: "urgent", from_port: "true", to_node: "approve", to_port: "main" },
      { from_node: "approve", from_port: "approved", to_node: "reply", to_port: "main" },
      { from_node: "urgent", from_port: "false", to_node: "reply", to_port: "main" },
    ],
  };
}
