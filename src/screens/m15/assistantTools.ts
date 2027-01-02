// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The assistant's tools, in words** (OpenAgenticFramework#600). The builder showed some steps by
 * their tool id ("Took a step: connections.list.kinds"); a person should never read one.
 *
 * `ASSISTANT_TOOL_IDS` is every tool and tool step the assistant's definition holds: the keys of
 * `ASSISTANT_TOOLS` in oaf-kernel's M15 contract (`contracts/m15_assistant.py`, section 3's phase 3
 * tools, their steps, and phase 4's workflow tools; read at oaf-kernel `037ee31`). The published API
 * document does not serve that list, so it is copied here, and `assistantTools.test.ts` fails when
 * any of them has no label in either language. A tool added to the contract and not here still
 * reads as a generic phrase, never as its id.
 */
import { i18n } from "../../i18n";

addCatalogue(agentsScreenWords);
addCatalogue(assistantScreenWords);
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";

export const ASSISTANT_TOOL_IDS = [
  // Section 3, phase 3 tools and their steps.
  "agents.list",
  "agents.get",
  "agents.get.version",
  "agents.create",
  "agents.update_draft",
  "agents.add_tool",
  "agents.remove_tool",
  "agents.lock",
  "agents.lock.renew",
  "agents.lock.release",
  "tools.find",
  "tools.describe",
  "tools.describe.version",
  "connections.list",
  "connections.list.kinds",
  "connections.request_setup",
  "connections.request_setup.status",
  "agents.request_test_run",
  "agents.request_test_run.status",
  "agents.request_test_run.confirmed",
  "agents.request_publish",
  "agents.request_publish.status",
  "agents.request_publish.confirmed",
  "runs.get",
  "runs.get.list",
  "runs.events",
  "onboarding.ask",
  "onboarding.save_profile",
  "assistant.record_change",
  // Phase 4 workflow tools and their steps.
  "workflows.create",
  "workflows.get",
  "workflows.add_node",
  "workflows.remove_node",
  "workflows.connect_nodes",
  "workflows.disconnect",
  "workflows.set_mapping",
  "workflows.check_expression",
  "workflows.check_expression.check",
  "node_kinds.list",
  "workflows.lock",
  "workflows.lock.renew",
  "workflows.lock.release",
  "workflows.request_test_run",
  "workflows.request_test_run.status",
  "workflows.request_test_run.confirmed",
  "workflows.request_publish",
  "workflows.request_publish.status",
  "workflows.request_publish.confirmed",
] as const;

/** The catalogue key of a tool's words. */
export const toolLabelKey = (tool: string) => `assistant.workflow_builder.tool.${tool.replace(/\./g, "_")}`;

/** A tool's words in the current language, or the generic phrase: never the id itself. */
export function toolLabel(tool: string, t: (key: string) => string): string {
  const key = toolLabelKey(tool);
  return tool !== "" && i18n.exists(key) ? t(key) : t("assistant.workflow_builder.tool_generic");
}
