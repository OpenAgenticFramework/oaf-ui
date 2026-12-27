// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The assistant's model is named where it builds, and changed in one place, Settings → Models
 * (oaf-ui#109): "Change model" is a link there. That one place offers any provider's model, across
 * more models than one page of `listModels` holds. A workspace with OpenRouter (hundreds of models)
 * and a local Ollama had its Ollama models on no list anybody saw.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Home from "../home/Home";
import { BuilderModelLine } from "./BuilderModelLine";
import Settings from "../settings/Settings";

const TOOLS = { tools: true, embeddings: false, images: false, long_context: false, structured_output_native: false, reasoning_modes: [] };
const OLLAMA = ["gemma4-e2b-ctx32k:latest", "llama3.1-8b-ctx32k:latest", "qwen3-8b-ctx32k:latest"];

/** OpenRouter's 300 models, then Ollama's, served 200 to a page as the service pages them. */
function fakeWithManyModels(role: "owner" | "builder" = "owner") {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  // The fake's own catalogue decides the assistant's status; the list below is what the pickers read.
  fake.modelNames = ["anthropic/claude-haiku-5.5", ...OLLAMA];
  const openrouter = fake.addProvider({ kind: "openrouter", name: "OpenRouter", status: "ok", last_tested_at: new Date().toISOString() });
  const ollama = fake.addProvider({ kind: "openai_compatible", name: "Ollama", base_url: "http://192.168.68.98:11434/v1", status: "ok", last_tested_at: new Date().toISOString() });
  const names = ["anthropic/claude-haiku-5.5", ...Array.from({ length: 299 }, (_, i) => `maker-${i % 9}/model-${i}`)];
  const all = [
    ...names.map((model_name) => ({ provider_id: openrouter.id, model_name, capabilities: TOOLS })),
    ...OLLAMA.map((model_name) => ({ provider_id: ollama.id, model_name, capabilities: TOOLS })),
  ];
  const pages: (string | null)[] = [];
  fake.on(
    "GET",
    "/v1/models",
    (req) => {
      const limit = Number(req.query.get("limit") ?? 50);
      const cursor = req.query.get("cursor");
      pages.push(cursor);
      const start = cursor ? Number(cursor) : 0;
      const items = all.slice(start, start + limit);
      const next = start + limit < all.length ? String(start + limit) : null;
      return new Response(JSON.stringify({ items, next_cursor: next }), { headers: { "content-type": "application/json" } });
    },
    Infinity,
  );
  fake.modelDefaults = { ...fake.modelDefaults, assistant_model: { provider_id: openrouter.id, model_name: "anthropic/claude-haiku-5.5" } };
  // Past onboarding, so Home shows the build choice the line sits under.
  Object.assign(fake.onboardingProfile(), { completed: true });
  return { fake, ollama, pages };
}

test("Home names the assistant's model and links Change model to Settings, with no picker of its own", async () => {
  const { fake } = fakeWithManyModels();
  await renderSignedIn(fake, () => <Home />);

  const line = await screen.findByText("The assistant builds with anthropic/claude-haiku-5.5 (OpenRouter).");
  expect(line).toBeVisible();
  // On Home it is plain muted text, as the mockup draws it: the info hue is the Needs you teal, so no icon in it.
  expect(line.previousElementSibling).toBeNull();
  expect(line.closest("p")!.querySelector("svg")).toBeNull();
  expect(line.closest("p")).toHaveClass("text-fg-muted");
  // Under the build buttons, not above the page.
  for (const card of ["New agent", "New workflow"]) {
    expect(screen.getByRole("button", { name: card }).compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
  // The link looks like Home's others: underlined and a control's height (`.home-link`), with the 44 px hit region.
  const change = screen.getByRole("link", { name: "Change model" });
  expect(change).toHaveAttribute("href", "/settings/models");
  expect(change).toHaveClass("home-link", "hit-target");
  expect(screen.queryByRole("button", { name: "Change model" })).toBeNull();
  expect(screen.queryByRole("combobox", { name: "Model" })).toBeNull();
});

test("the builders keep the model line as it was: the info icon in the info tone and the link underlined on hover", async () => {
  const { fake } = fakeWithManyModels();
  await renderSignedIn(fake, () => <BuilderModelLine />);

  const line = await screen.findByText("The assistant builds with anthropic/claude-haiku-5.5 (OpenRouter).");
  const icon = line.previousElementSibling!;
  expect(icon.tagName.toLowerCase()).toBe("svg");
  expect(icon).toHaveClass("lucide-info", "text-info");
  expect(icon).toHaveAttribute("aria-hidden", "true");
  const change = screen.getByRole("link", { name: "Change model" });
  expect(change).toHaveClass("text-accent", "hover:underline");
  expect(change).not.toHaveClass("home-link", "min-h-target");
});

test("Settings → Models changes the assistant's model to an Ollama model listed past the first page", async () => {
  const { fake, ollama, pages } = fakeWithManyModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);

  const model = await screen.findByRole("combobox", { name: "The assistant's model" });
  // Every page was read: the Ollama models are on the second.
  await waitFor(() => expect(pages.filter((c) => c !== null).length).toBeGreaterThan(0));
  await user.click(model);
  const list = await screen.findByRole("listbox");
  expect(within(list).getByRole("group", { name: "Ollama · Other" })).toBeVisible();
  await user.type(within(list).getByRole("textbox", { name: "Search models" }), "llama3.1");
  await user.click(within(list).getByRole("option", { name: "llama3.1-8b-ctx32k:latest (Ollama)" }));

  // A small model is offered with the warning, not hidden, and is saved as it is chosen.
  expect(screen.getByRole("note")).toHaveTextContent(/may be too small/);
  await waitFor(() => expect(fake.modelDefaults.assistant_model).toEqual({ provider_id: ollama.id, model_name: "llama3.1-8b-ctx32k:latest" }));
}, 30_000);

test("without provider.manage the model is shown and there is no Change link", async () => {
  const { fake } = fakeWithManyModels("builder");
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("The assistant builds with anthropic/claude-haiku-5.5 (OpenRouter).")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Change model" })).toBeNull();
});
