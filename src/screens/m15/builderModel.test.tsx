// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Home from "../home/Home";
import { isLikelySmallModel, isRecommendedBuilderModel, RECOMMENDED_BUILDER_MODELS } from "./builderModel";

test("names with a size marker or a small parameter count are likely small", () => {
  for (const name of ["gpt-4.1-mini", "openai/gpt-5.4-mini", "o4-mini", "gpt-4.1-nano", "mistral-small-latest", "gemini-2.0-flash-lite", "anthropic/claude-3.5-haiku", "llama-3.1-8b-instruct", "phi3:3.8b", "qwen2.5:7b"])
    expect(isLikelySmallModel(name), name).toBe(true);
});

test("large and recommended models are not small", () => {
  for (const name of [...RECOMMENDED_BUILDER_MODELS, "claude-sonnet-5-5", "gpt-4.1", "llama-3.3-70b-instruct", "minimax-m1", "mixtral-8x22b", "model-1"])
    expect(isLikelySmallModel(name), name).toBe(false);
  expect(isRecommendedBuilderModel("claude-sonnet-5-5")).toBe(true);
});

test("the Home picker suggests the recommended model and warns about a small one", async () => {
  const fake = new FakeApi();
  fake.modelNames = ["gpt-4.1-mini", "anthropic/claude-sonnet-5.5", "gpt-4.1"];
  fake.addProvider({ kind: "openrouter", name: "OpenRouter", status: "ok", last_tested_at: new Date().toISOString() });
  fake.modelDefaults = { assistant_model: null, new_agent_model: null, fallback_order: [], embedding_model: null };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByRole("heading", { name: "Choose the assistant's model" })).toBeVisible();
  // Suggested even though it is not first by name, and no warning for it.
  expect(screen.getByRole("combobox", { name: "Model" })).toHaveTextContent("anthropic/claude-sonnet-5.5");
  expect(screen.queryByText(/may be too small/)).toBeNull();
  expect(screen.getByText("Building workflows needs a larger model. Agents you build can use cheaper ones.")).toBeVisible();
  expect(screen.getByText(/New agents use the model for new agents in Settings/)).toBeVisible();

  // Only the recommended model is marked, and the list stays in name order.
  await user.click(screen.getByRole("combobox", { name: "Model" }));
  const shown = (await screen.findAllByRole("option")).map((o) => o.textContent);
  expect(shown).toEqual(["anthropic/claude-sonnet-5.5Recommended for building", "gpt-4.1", "gpt-4.1-mini"]);
  await user.keyboard("{Escape}");

  // A small one is warned about, and can still be chosen.
  await user.click(screen.getByRole("combobox", { name: "Model" }));
  await user.click(await screen.findByRole("option", { name: "gpt-4.1-mini" }));
  expect(screen.getByRole("note")).toHaveTextContent("This model may be too small to build workflows reliably. Pick one marked Recommended for building, such as anthropic/claude-sonnet-5.5.");
  expect(screen.getByRole("button", { name: "Use this model" })).toBeEnabled();
});
