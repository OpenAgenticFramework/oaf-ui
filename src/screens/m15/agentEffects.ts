// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What an agent would do outside its draft once published** (oaf-ui#128; proposal v1 §3.5 and decision 8):
 * the agent builder's publish card lists it, one line each, as the workflow builder's does (`externalEffects`).
 *
 * Read from the draft's tools and the catalogue, never guessed: a tool whose catalogue entry acts
 * (`effect: "write_act"`) is a line, "Will be able to use Send email", and one the agent runs unattended
 * (`approval_off`) says so, "… without asking first". A read-only tool is not an effect; a tool the catalogue
 * does not know is said, by its id, since it may act. The same line twice is said once.
 */
import type { Translate } from "../../i18n";

export interface AgentEffectTool {
  tool_id: string;
  approval_off?: boolean;
}

export function agentEffects(tools: readonly AgentEffectTool[], catalogue: ReadonlyMap<string, { name: string; effect: string }>, t: Translate): string[] {
  const lines: string[] = [];
  for (const choice of tools) {
    const known = catalogue.get(choice.tool_id);
    if (known?.effect === "read") continue;
    const tool = known?.name ?? choice.tool_id;
    lines.push(choice.approval_off ? t("builder_words.effect_tool_unattended", { tool }) : t("builder_words.effect_tool", { tool }));
  }
  return [...new Set(lines)];
}
