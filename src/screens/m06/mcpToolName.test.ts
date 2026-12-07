// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { MCP_TOOL_NAME_PATTERN, MCP_TOOL_SLUG_MAX, mcpToolName } from "./mcpToolName";

// The kernel's own cases (oaf-kernel tests/test_naming.py), so this mirror cannot drift silently.
const ID = "agt_0190f6a1b2c3d4e5f60718293a4b5c6d";

test("mcp_tool_name_is_stable_slug_with_id_suffix", () => {
  expect(mcpToolName("Lead Scorer (ES)", "agt_0190f6a1b2c3d4e5")).toBe("lead_scorer_es_c3d4e5");
  expect(mcpToolName("Lead Scorer (ES)", ID)).toBe("lead_scorer_es_4b5c6d");
});

test.each([
  ["Clasificación de órdenes", "clasificacion_de_ordenes_4b5c6d"],
  ["  --Support__bot!!  ", "support_bot_4b5c6d"],
  ["42 answers", "agent_42_answers_4b5c6d"],
  ["", "agent_4b5c6d"],
  ["日本語", "agent_4b5c6d"],
  ["ÅNGSTRÖM", "angstrom_4b5c6d"],
])("mcp_tool_name_slug_rules %s", (name, expected) => {
  expect(mcpToolName(name, ID)).toBe(expected);
});

test("mcp_tool_name_caps_the_slug_at_48_and_never_ends_it_with_a_separator", () => {
  const result = mcpToolName("a".repeat(47) + " b" + "c".repeat(40), ID)!;
  expect(result.replace(/_4b5c6d$/, "")).toBe("a".repeat(47));
  expect(mcpToolName("x".repeat(200), ID)!.length).toBe(MCP_TOOL_SLUG_MAX + 7);
});

test.each(["Lead Scorer (ES)", "x".repeat(300), "9", "_", "Ünïcödé — tool", "a.b/c\\d", "\n\t"])("always matches the pattern: %s", (name) => {
  expect(mcpToolName(name, ID)).toMatch(MCP_TOOL_NAME_PATTERN);
});

test("lower-cases the id suffix and refuses an id without six hex", () => {
  expect(mcpToolName("x", "agt_ABCDEF")).toMatch(/_abcdef$/);
  for (const bad of ["", "agt_", "agt_12345", "0190f6a1b2c3", "agt_zzzzzz", "_abcdef"]) expect(mcpToolName("x", bad)).toBeNull();
});
