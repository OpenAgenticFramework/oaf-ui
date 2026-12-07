// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Which way a workflow starts by hand** (OpenAgenticFramework#612, #614): the entry node and what
 * "Run now" (a published workflow) or a test run (a draft) does with it.
 *
 * The entry node is the one M9's `entry_node` picks for a `startRun`, and M08's test run uses: the
 * first `trigger.api`, else the first `trigger.manual`, else the graph's first trigger node.
 *
 * - `form`: a start that takes an input (`trigger.manual`, `trigger.api`, `trigger.workflow`): a form
 *   from its `input_schema`, then `startRun`.
 * - `fire`: a schedule, or an RSS or HTTP-polling watcher: the trigger fires once with its own sample
 *   (`testTrigger` with no body).
 * - `payload`: a webhook: a payload the person writes, sent through `testTrigger` as `{input}`.
 * - `unavailable`: an email or connector watcher, which starts only when a message or event arrives.
 */
import type { WorkflowGraph, WorkflowNode } from "../../ds/canvas/graph";

export type StartMode = "form" | "fire" | "payload" | "unavailable";

const START_RUN_ENTRIES = ["trigger.api", "trigger.manual"];

export function entryTrigger(graph: WorkflowGraph): WorkflowNode | undefined {
  const triggers = graph.nodes.filter((n) => n.kind.slug.startsWith("trigger."));
  for (const slug of START_RUN_ENTRIES) {
    const found = triggers.find((n) => n.kind.slug === slug);
    if (found) return found;
  }
  return triggers[0];
}

export function startMode(node: WorkflowNode): StartMode {
  const settings = (node.settings ?? {}) as Record<string, unknown>;
  switch (node.kind.slug) {
    case "trigger.schedule":
      return "fire";
    case "trigger.watcher":
      return settings.source === "rss" || settings.source === "http_poll" ? "fire" : "unavailable";
    case "trigger.webhook":
      return "payload";
    case "trigger.email":
      return "unavailable";
    default:
      return "form";
  }
}

/** A JSON object typed by a person, or `null` when it is not one. */
export function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
