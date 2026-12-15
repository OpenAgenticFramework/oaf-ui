// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { components } from "../../api/schema";
import { engineChoices, providerFits } from "./enginePicker";

type Engine = components["schemas"]["Engine"];

const engine = (engine_id: string, version: string, protocols: string[] = ["openai_chat"]): Engine => ({
  engine_id, version, can_resume: false, needs_git_checkout: false, needs_workspace: false,
  optional_events: [], supported_settings: [], supported_provider_protocols: protocols,
});

test("offers each engine once, at its newest version, minimal first", () => {
  const got = engineChoices([
    engine("engine_a.opencode", "0.1.0"), engine("minimal", "0.4.0"), engine("minimal", "0.10.0"), engine("minimal", "0.5.0"),
  ]);
  expect(got).toEqual([
    { engine_id: "minimal", version: "0.10.0" },
    { engine_id: "engine_a.opencode", version: "0.1.0" },
  ]);
});

test("a descriptor's protocols decide which providers fit", () => {
  const opencode = engine("engine_a.opencode", "0.1.0", ["openai_chat"]);
  expect(providerFits(opencode, "openai_chat")).toBe(true);
  expect(providerFits(opencode, "anthropic_messages")).toBe(false);
  // The same engine with a wider declaration: the answer follows the descriptor, not the id.
  expect(providerFits({ ...opencode, supported_provider_protocols: ["openai_chat", "anthropic_messages"] }, "anthropic_messages")).toBe(true);
});

test("no warning while the provider or the engine is not known yet", () => {
  expect(providerFits(engine("minimal", "0.4.0"), null)).toBe(true);
  expect(providerFits(undefined, "anthropic_messages")).toBe(true);
});
