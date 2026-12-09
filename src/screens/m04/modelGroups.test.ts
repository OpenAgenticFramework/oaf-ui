// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians
import { expect, test } from "vitest";
import { groupModels, makerOf, matches, type ModelItem } from "./modelGroups";

const item = (name: string, context?: string): ModelItem => ({ value: `${context ?? ""}|${name}`, name, context });

test("models are grouped by maker, groups and models by name, no-maker last", () => {
  const groups = groupModels([item("openai/gpt-5.4"), item("llama3.1:8b"), item("anthropic/claude-sonnet-5.5"), item("openai/gpt-5"), item("anthropic/claude-haiku-5.5")]);
  expect(groups.map((g) => [g.kind, g.maker, g.items.map((i) => i.name)])).toEqual([
    ["maker", "anthropic", ["anthropic/claude-haiku-5.5", "anthropic/claude-sonnet-5.5"]],
    ["maker", "openai", ["openai/gpt-5", "openai/gpt-5.4"]],
    ["other", null, ["llama3.1:8b"]],
  ]);
});

test("recommended models get their own group on top and leave their maker's group", () => {
  const groups = groupModels([item("openai/gpt-5.4"), item("anthropic/claude-haiku-5.5"), item("anthropic/claude-opus-5.5")], (n) => n === "anthropic/claude-haiku-5.5");
  expect(groups[0]).toMatchObject({ kind: "recommended", items: [{ name: "anthropic/claude-haiku-5.5" }] });
  expect(groups[1]).toMatchObject({ maker: "anthropic", items: [{ name: "anthropic/claude-opus-5.5" }] });
});

test("models of several providers are grouped per provider first", () => {
  const groups = groupModels([item("openai/gpt-5", "OpenRouter"), item("claude-haiku-5-5", "Anthropic"), item("anthropic/claude-haiku-5.5", "OpenRouter")]);
  expect(groups.map((g) => [g.context, g.maker])).toEqual([
    ["Anthropic", null],
    ["OpenRouter", "anthropic"],
    ["OpenRouter", "openai"],
  ]);
});

test("search matches every word, any case, in name or provider", () => {
  expect(matches(item("anthropic/claude-haiku-5.5", "OpenRouter"), "HAIKU router")).toBe(true);
  expect(matches(item("anthropic/claude-haiku-5.5"), "haiku gpt")).toBe(false);
  expect(makerOf("/x")).toBeNull();
  expect(makerOf("google/gemini-3.5-flash")).toBe("google");
});
