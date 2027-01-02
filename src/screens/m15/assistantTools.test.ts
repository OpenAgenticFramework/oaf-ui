// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { ASSISTANT_TOOL_IDS } from "./assistantTools";

const labels = (catalogue: typeof assistantScreenWords.en) => catalogue.assistant.workflow_builder.tool as Record<string, string>;

test("every tool and tool step of the assistant has a label, in en and in es", () => {
  // The list is oaf-kernel's ASSISTANT_TOOLS (48 names at 037ee31): a short list here would let this pass.
  expect(ASSISTANT_TOOL_IDS.length).toBe(48);
  expect(new Set(ASSISTANT_TOOL_IDS).size).toBe(ASSISTANT_TOOL_IDS.length);
  for (const catalogue of [assistantScreenWords.en, assistantScreenWords.es]) {
    const missing = ASSISTANT_TOOL_IDS.filter((id) => !(labels(catalogue)[id.replace(/\./g, "_")] ?? "").trim());
    expect(missing).toEqual([]);
  }
});

test("no label is a tool id dressed up", () => {
  for (const catalogue of [assistantScreenWords.en, assistantScreenWords.es])
    for (const id of ASSISTANT_TOOL_IDS) expect(labels(catalogue)[id.replace(/\./g, "_")]).not.toMatch(/[a-z_]+\.[a-z_]+/);
});
