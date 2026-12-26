// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What a workflow would do outside its draft once published** (oaf-ui#120; proposal v1 §3.5 and decision 8):
 * the publish card lists it, one line each, as "Will be able to send messages through Acme mail".
 *
 * Read from the draft's steps, never guessed: a message step (`output.message`) sends through its connection,
 * a webhook step (`output.webhook`) through its connection (to its address's host when it was saved with a `url`,
 * which publish refuses), and a tool step (`tool.call`) uses a tool whose
 * catalogue entry says it acts (`effect: "write_act"`), through its connection when it names one. A read-only
 * tool and the steps that stay inside the run (logic, data, files kept as artefacts) are not effects. The same
 * line twice is said once.
 */
import type { WorkflowGraph } from "../../ds/canvas/graph";
import type { Translate } from "../../i18n";

export interface EffectNames {
  /** A connection's name by its id. */
  connections: ReadonlyMap<string, string>;
  /** A tool's name and effect by its id. */
  tools: ReadonlyMap<string, { name: string; effect: string }>;
}

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).host || null;
  } catch {
    return null;
  }
}

export function externalEffects(graph: WorkflowGraph, names: EffectNames, t: Translate): string[] {
  const lines: string[] = [];
  for (const node of graph.nodes) {
    const settings = (node.settings ?? {}) as Record<string, unknown>;
    const connectionId = text(settings.connection_id);
    const connection = connectionId ? (names.connections.get(connectionId) ?? null) : null;
    const slug = node.kind.slug;
    if (slug === "output.message") {
      lines.push(connection ? t("workflow_builder_canvas.effect_message_via", { connection }) : t("workflow_builder_canvas.effect_message"));
    } else if (slug === "output.webhook") {
      const host = hostOf(text(settings.url));
      lines.push(host ? t("workflow_builder_canvas.effect_webhook_to", { host }) : connection ? t("workflow_builder_canvas.effect_webhook_via", { connection }) : t("workflow_builder_canvas.effect_webhook"));
    } else if (slug === "tool.call") {
      const toolId = text(settings.tool);
      const tool = toolId ? names.tools.get(toolId) : undefined;
      // Only a tool the catalogue says acts; one it does not know is said too, since it may.
      if (tool?.effect === "read") continue;
      const name = tool?.name ?? toolId ?? t("workflow_builder_canvas.effect_a_tool");
      lines.push(connection ? t("workflow_builder_canvas.effect_tool_via", { tool: name, connection }) : t("workflow_builder_canvas.effect_tool", { tool: name }));
    }
  }
  return [...new Set(lines)];
}
