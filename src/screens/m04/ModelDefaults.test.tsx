// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace's model settings (OpenAgenticFramework#592) against `FakeApi`. Each of the issue's
 * "Done when" items has a test here, and the browser spec `e2e/settings-models.spec.ts` repeats
 * them through the real page.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { queryClientOf, renderSignedIn } from "../harness";
import { MODEL_DEFAULTS_KEY } from "./modelOptions";
import Settings from "../settings/Settings";

type Role = "owner" | "admin" | "builder" | "viewer";

/** An install whose assistant is ready: four models, `model-3` without tools, `model-4` embeddings. */
function fakeWithModels(role: Role = "owner", opts: { embedding?: boolean } = {}) {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  fake.modelsFound = 4;
  fake.modelsWithoutTools.add("model-3");
  fake.embeddingModels.add("model-4");
  const provider = fake.providers[0];
  const ref = (model_name: string) => ({ provider_id: provider.id, model_name });
  fake.modelDefaults = { ...fake.modelDefaults, new_agent_model: ref("model-1"), fallback_order: [ref("model-2")], embedding_model: opts.embedding === false ? null : ref("model-4") };
  return { fake, ref, name: provider.name };
}

/** A call as another client would make it, signed in as the fake's person. */
async function call(fake: FakeApi, method: string, path: string, body?: unknown) {
  const response = await fake.fetch(`${fake.baseUrl}${path}`, {
    method,
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (await response.json()) as Record<string, unknown>;
}

const section = () => screen.getByRole("region", { name: "Models" });

async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(await within(section()).findByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: option }));
}

test("an owner changes the assistant's model, and the next assistant run uses it", async () => {
  const { fake, ref, name } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });

  // Only models that can use tools are offered for the assistant: not model-3, not the embedding one.
  await user.click(await within(section()).findByRole("combobox", { name: "The assistant's model" }));
  const offered = (await screen.findAllByRole("option")).map((o) => o.textContent);
  expect(offered).toEqual([`model-1 (${name})`, `model-2 (${name})`]);
  await user.click(screen.getByRole("option", { name: `model-2 (${name})` }));
  await user.click(within(section()).getByRole("button", { name: "Save models" }));
  expect(await within(section()).findByText("Saved.")).toBeVisible();

  // The whole body is sent; `embedding_model` is left out, so the service keeps it.
  const put = fake.requestsTo("/v1/model-defaults", "PUT");
  expect(put).toHaveLength(1);
  expect(put[0].body).toEqual({ assistant_model: ref("model-2"), new_agent_model: ref("model-1"), fallback_order: [ref("model-2")] });
  expect(fake.modelDefaults.embedding_model).toEqual(ref("model-4"));

  // The next assistant run starts on it.
  const conversation = await call(fake, "POST", "/v1/assistant/conversations", { mode: "build_agent" });
  expect(fake.assistantRunModels.get(conversation.run_id as string)).toEqual(ref("model-2"));
});

test("an owner changes the new-agent model, and an agent the assistant creates carries it", async () => {
  const { fake, ref, name } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });

  // Every model except the embedding one: tool calling is not asked of an agent's model here.
  await user.click(await within(section()).findByRole("combobox", { name: "The model for new agents" }));
  expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["No default", `model-1 (${name})`, `model-2 (${name})`, `model-3 (${name})`]);
  await user.click(screen.getByRole("option", { name: `model-3 (${name})` }));
  await user.click(within(section()).getByRole("button", { name: "Save models" }));
  await waitFor(() => expect(fake.modelDefaults.new_agent_model).toEqual(ref("model-3")));
  expect(fake.modelDefaults.assistant_model).toEqual(ref("model-1"));

  const conversation = await call(fake, "POST", "/v1/assistant/conversations", { mode: "build_agent" });
  await call(fake, "POST", `/v1/assistant/conversations/${conversation.id as string}/messages`, { text: "Answer questions about our refund policy." });
  const created = fake.agentAssistant.changes.find((c) => c.operation_id === "createAgent");
  expect(created).toBeDefined();
  expect(fake.agents.find((a) => a.id === created!.target_id)?.model).toEqual(ref("model-3"));
});

test("the fallback order is edited and sent whole", async () => {
  const { fake, ref, name } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });

  await choose(user, "Add a fallback model", `model-1 (${name})`);
  await user.click(within(section()).getByRole("button", { name: "Add" }));
  await user.click(within(section()).getByRole("button", { name: `Move model-1 (${name}) up` }));
  await user.click(within(section()).getByRole("button", { name: "Save models" }));
  await waitFor(() => expect(fake.modelDefaults.fallback_order).toEqual([ref("model-1"), ref("model-2")]));

  await user.click(within(section()).getByRole("button", { name: `Remove model-2 (${name}) from the fallback order` }));
  await user.click(within(section()).getByRole("button", { name: "Save models" }));
  await waitFor(() => expect(fake.modelDefaults.fallback_order).toEqual([ref("model-1")]));
  // Neither save named the embedding model.
  for (const r of fake.requestsTo("/v1/model-defaults", "PUT")) expect(r.body).not.toHaveProperty("embedding_model");
});

test("the embedding model is named in the body only when it was changed", async () => {
  const { fake, ref, name } = fakeWithModels();
  fake.embeddingModels.add("model-3");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });

  await choose(user, "The embedding model", `model-3 (${name})`);
  await user.click(within(section()).getByRole("button", { name: "Save models" }));
  await waitFor(() => expect(fake.modelDefaults.embedding_model).toEqual(ref("model-3")));
  expect(fake.requestsTo("/v1/model-defaults", "PUT")[0].body).toEqual({
    assistant_model: ref("model-1"),
    new_agent_model: ref("model-1"),
    fallback_order: [ref("model-2")],
    embedding_model: ref("model-3"),
  });
});

test("no embedding model is offered when the workspace has none", async () => {
  const { fake } = fakeWithModels("owner", { embedding: false });
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await within(await screen.findByRole("region", { name: "Models" })).findByRole("combobox", { name: "The assistant's model" });
  expect(within(section()).queryByText("The embedding model")).toBeNull();
});

test("a refused save is shown by its catalogue text and nothing is stored", async () => {
  const { fake, ref } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });
  // The model disappears from the tool-capable list between the read and the save.
  await choose(user, "The assistant's model", `model-2 (${fake.providers[0].name})`);
  fake.modelsWithoutTools.add("model-2");
  await user.click(within(section()).getByRole("button", { name: "Save models" }));
  expect(await within(section()).findByRole("alert")).toBeVisible();
  expect(fake.modelDefaults.assistant_model).toEqual(ref("model-1"));
  expect(within(section()).queryByText("Saved.")).toBeNull();
});

for (const role of ["builder", "viewer"] as const) {
  test(`a ${role} without provider.manage sees the values and no controls`, async () => {
    const { fake, name } = fakeWithModels(role);
    await renderSignedIn(fake, () => <Settings path="/settings/models" />);
    const models = await screen.findByRole("region", { name: "Models" });

    expect(await within(models).findByText("The assistant's model")).toBeVisible();
    expect(within(models).getAllByText(`model-1 (${name})`)).toHaveLength(2); // assistant and new agents
    expect(within(models).getByText(`model-2 (${name})`)).toBeVisible(); // the fallback order
    expect(within(models).getByText(`model-4 (${name})`)).toBeVisible(); // the embedding model
    expect(within(models).queryByRole("combobox")).toBeNull();
    expect(within(models).queryByRole("button")).toBeNull();
    expect(within(models).getByText("Only an admin or the owner can change these.")).toBeVisible();
    expect(fake.requestsTo("/v1/model-defaults", "PUT")).toHaveLength(0);
  });
}

test("an agent's own model is unchanged by any of this", async () => {
  const { fake, ref, name } = fakeWithModels();
  const pinned = fake.publishAgent({ name: "Pinned bot", model: ref("model-2") });
  const draft = fake.draftAgent("Draft bot"); // created before the change: starts on model-1
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });

  await choose(user, "The assistant's model", `model-2 (${name})`);
  await choose(user, "The model for new agents", `model-3 (${name})`);
  await user.click(within(section()).getByRole("button", { name: "Save models" }));
  await waitFor(() => expect(fake.modelDefaults.new_agent_model).toEqual(ref("model-3")));

  expect(fake.agents.find((a) => a.id === pinned.id)?.model).toEqual(ref("model-2"));
  expect(fake.agents.find((a) => a.id === draft.id)?.model).toEqual(ref("model-1"));
  // Nothing on an agent was written: only the defaults.
  expect(fake.requests.filter((r) => r.method !== "GET" && r.path.startsWith("/v1/agents"))).toHaveLength(0);
});

test("a field not touched here is sent as last read, not as it was when the form opened", async () => {
  const { fake, ref, name } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await within(await screen.findByRole("region", { name: "Models" })).findByRole("combobox", { name: "The assistant's model" });

  // Another admin changes the assistant's model while this page is open, and the page reads it again.
  fake.modelDefaults = { ...fake.modelDefaults, assistant_model: ref("model-2") };
  await queryClientOf(fake).invalidateQueries({ queryKey: MODEL_DEFAULTS_KEY });
  await waitFor(() => expect(within(section()).getByRole("combobox", { name: "The assistant's model" })).toHaveTextContent(`model-2 (${name})`));

  // Changing only the new-agent model keeps their change.
  await choose(user, "The model for new agents", `model-3 (${name})`);
  await user.click(within(section()).getByRole("button", { name: "Save models" }));
  await waitFor(() => expect(fake.modelDefaults.new_agent_model).toEqual(ref("model-3")));
  expect(fake.modelDefaults.assistant_model).toEqual(ref("model-2"));
});
