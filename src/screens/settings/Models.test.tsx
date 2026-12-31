// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace's model settings (OpenAgenticFramework#592) against `FakeApi`. Each of the issue's
 * "Done when" items has a test here, and the browser spec `e2e/settings-models.spec.ts` repeats
 * them through the real page. Each field saves when it is chosen (oaf-ui#135): there is no Save button.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { queryClientOf, renderSignedIn } from "../harness";
import { MODEL_DEFAULTS_KEY } from "../m04/modelOptions";
import Settings from "./Settings";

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
const status = () => within(section()).getByRole("status");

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
  // Saved as it was chosen, said at the head of the section; there is no Save button.
  await waitFor(() => expect(status()).toHaveTextContent("Saved"));
  // Saved in the success look, its check drawn (feedback states, saving A), not grey.
  expect(status()).toHaveClass("text-success");
  expect(status().querySelector("[data-draw-icon]")).not.toBeNull();
  expect(within(section()).queryByRole("button", { name: /save/i })).toBeNull();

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
  await user.click(await within(section()).findByRole("combobox", { name: "New agents use" }));
  expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["No default", `model-1 (${name})`, `model-2 (${name})`, `model-3 (${name})`]);
  await user.click(screen.getByRole("option", { name: `model-3 (${name})` }));
  await waitFor(() => expect(fake.modelDefaults.new_agent_model).toEqual(ref("model-3")));
  expect(fake.modelDefaults.assistant_model).toEqual(ref("model-1"));

  const conversation = await call(fake, "POST", "/v1/assistant/conversations", { mode: "build_agent" });
  await call(fake, "POST", `/v1/assistant/conversations/${conversation.id as string}/messages`, { text: "Answer questions about our refund policy." });
  const created = fake.agentAssistant.changes.find((c) => c.operation_id === "createAgent");
  expect(created).toBeDefined();
  expect(fake.agents.find((a) => a.id === created!.target_id)?.model).toEqual(ref("model-3"));
});

test("the fallback order is edited and sent whole, each change as it is made", async () => {
  const { fake, ref, name } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });

  // Add a fallback opens the list of models; the one chosen is added at the end and saved.
  await user.click(await within(section()).findByRole("button", { name: "Add a fallback" }));
  await user.click(await screen.findByRole("option", { name: `model-1 (${name})` }));
  await waitFor(() => expect(fake.modelDefaults.fallback_order).toEqual([ref("model-2"), ref("model-1")]));

  // The first has no Move up; moving the second up saves the new order.
  expect(within(section()).queryByRole("button", { name: `Move model-2 (${name}) up` })).toBeNull();
  await user.click(await within(section()).findByRole("button", { name: `Move model-1 (${name}) up` }));
  await waitFor(() => expect(fake.modelDefaults.fallback_order).toEqual([ref("model-1"), ref("model-2")]));

  await user.click(await within(section()).findByRole("button", { name: `Remove model-2 (${name}) from the fallbacks` }));
  await waitFor(() => expect(fake.modelDefaults.fallback_order).toEqual([ref("model-1")]));
  expect(within(section()).getByRole("list", { name: "Fallback order" })).toHaveTextContent(`1. model-1 (${name})`);
  // Neither save named the embedding model.
  for (const r of fake.requestsTo("/v1/model-defaults", "PUT")) expect(r.body).not.toHaveProperty("embedding_model");
});

test("the embedding model is named in the body only when it was changed", async () => {
  const { fake, ref, name } = fakeWithModels();
  fake.embeddingModels.add("model-3");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });

  await choose(user, "Model for knowledge", `model-3 (${name})`);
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
  expect(within(section()).queryByText("Model for knowledge")).toBeNull();
});

test("a refused save is said under its field, which shows the saved value again", async () => {
  const { fake, ref } = fakeWithModels();
  const name = fake.providers[0].name;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });
  // Open the list, then the model stops being tool-capable before it is chosen.
  await user.click(await within(section()).findByRole("combobox", { name: "The assistant's model" }));
  fake.modelsWithoutTools.add("model-2");
  await user.click(await screen.findByRole("option", { name: `model-2 (${name})` }));
  const alert = await within(section()).findByRole("alert");
  expect(alert).toHaveTextContent("Not saved: the last saved value still applies.");
  expect(fake.modelDefaults.assistant_model).toEqual(ref("model-1"));
  expect(status()).toHaveClass("text-danger");
  expect(status()).toHaveTextContent("Couldn't save");
  const field = within(section()).getByRole("combobox", { name: "The assistant's model" });
  expect(field).toHaveTextContent(`model-1 (${name})`);
  // In place: the alert follows the assistant's field, before the next field.
  const next = within(section()).getByRole("combobox", { name: "New agents use" });
  expect(field.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(alert.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

/** Holds the next save in flight; `finish` answers it as the service would. */
function holdNextSave(fake: FakeApi) {
  let answer: (r: Response) => void = () => {};
  let held: Parameters<FakeApi["answerUnheld"]>[0] | undefined;
  fake.on("PUT", "/v1/model-defaults", (req) => {
    held = req;
    return new Promise<Response>((resolve) => (answer = resolve));
  });
  return { finish: async () => answer(await fake.answerUnheld(held!)) };
}

test("the section is held, not disabled, while a save runs: the control keeps its focus (oaf-ui#158)", async () => {
  const { fake, ref, name } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });
  const save = holdNextSave(fake);

  await choose(user, "The assistant's model", `model-2 (${name})`);
  await waitFor(() => expect(status()).toHaveAttribute("data-state", "saving"));
  // Radix hands focus back to the trigger when its list closes; it is still there, and still enabled.
  const assistant = within(section()).getByRole("combobox", { name: "The assistant's model" });
  await waitFor(() => expect(assistant).toHaveFocus());
  expect(assistant).toHaveAttribute("aria-disabled", "true");
  expect(assistant).not.toBeDisabled();
  // Every other control is held the same way, and is still in the keyboard path.
  const newAgent = within(section()).getByRole("combobox", { name: "New agents use" });
  expect(newAgent).toHaveAttribute("aria-disabled", "true");
  expect(newAgent).not.toBeDisabled();
  for (const button of within(section()).getAllByRole("button", { name: /^(Remove|Add a fallback)/ })) {
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
  }
  // Tab moves on to the next field while the save runs, and the focus is where the person put it.
  await user.tab();
  expect(newAgent).toHaveFocus();

  await save.finish();
  await waitFor(() => expect(status()).toHaveAttribute("data-state", "saved"));
  expect(newAgent).toHaveFocus();
  expect(assistant).not.toHaveAttribute("aria-disabled");
  expect(newAgent).not.toHaveAttribute("aria-disabled");
  expect(fake.modelDefaults.assistant_model).toEqual(ref("model-2"));
});

test("a held field opens no list and takes no choice, so nothing is dropped without a word (oaf-ui#158)", async () => {
  const { fake, ref, name } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });
  const save = holdNextSave(fake);

  await choose(user, "The assistant's model", `model-2 (${name})`);
  await waitFor(() => expect(status()).toHaveAttribute("data-state", "saving"));
  const newAgent = within(section()).getByRole("combobox", { name: "New agents use" });
  await user.click(newAgent);
  expect(screen.queryByRole("option")).toBeNull();
  newAgent.focus();
  await user.keyboard("{Enter}");
  expect(screen.queryByRole("option")).toBeNull();
  expect(newAgent).toHaveFocus();
  // The icon buttons press nothing either, and Add a fallback opens no list.
  await user.click(within(section()).getByRole("button", { name: `Remove model-2 (${name}) from the fallbacks` }));
  await user.click(within(section()).getByRole("button", { name: "Add a fallback" }));
  expect(screen.queryByRole("option")).toBeNull();

  await save.finish();
  await waitFor(() => expect(status()).toHaveAttribute("data-state", "saved"));
  // One save went out: the assistant's. The fallback is as it was.
  expect(fake.requestsTo("/v1/model-defaults", "PUT")).toHaveLength(1);
  expect(fake.modelDefaults.fallback_order).toEqual([ref("model-2")]);
});

/** The fallback list set to `names` before the page opens; the buttons by their accessible names. */
async function openWithFallback(...names: string[]) {
  const { fake, ref, name } = fakeWithModels();
  fake.modelDefaults = { ...fake.modelDefaults, fallback_order: names.map(ref) };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await within(await screen.findByRole("region", { name: "Models" })).findByRole("combobox", { name: "The assistant's model" });
  const button = (label: string) => within(section()).getByRole("button", { name: label });
  const remove = (model: string) => button(`Remove ${model} (${name}) from the fallbacks`);
  const up = (model: string) => button(`Move ${model} (${name}) up`);
  const saved = () => waitFor(() => expect(status()).toHaveAttribute("data-state", "saved"));
  return { fake, ref, name, user, button, remove, up, saved };
}

// A fallback change can remove the control that had the focus: the list that was open, the row, or the
// Move up button of the row that reached first place. The focus goes to a neighbour, not to the page.
describe("focus after a fallback change takes away the focused control", () => {
  test("adding a fallback: the focus is on Add a fallback", async () => {
    const { user, name, button, saved } = await openWithFallback("model-2");
    await user.click(button("Add a fallback"));
    await user.click(await screen.findByRole("option", { name: `model-1 (${name})` }));
    await waitFor(() => expect(button("Add a fallback")).toHaveFocus());
    await saved();
    expect(button("Add a fallback")).toHaveFocus();
  });

  test("leaving the add row with Cancel: the focus is on Add a fallback", async () => {
    const { user, button } = await openWithFallback("model-2");
    await user.click(button("Add a fallback"));
    // The open list is closed first (Escape), then the row is left.
    await user.keyboard("{Escape}");
    await user.click(await within(section()).findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(button("Add a fallback")).toHaveFocus());
  });

  test("adding the last model that can be added: the focus is on the new row's Remove", async () => {
    // Three models can be a fallback (the fourth is an embedding model), so the third is the one left to add.
    const { user, name, button, remove, saved } = await openWithFallback("model-1", "model-2");
    await user.click(button("Add a fallback"));
    await user.click(await screen.findByRole("option", { name: `model-3 (${name})` }));
    await waitFor(() => expect(remove("model-3")).toHaveFocus());
    await saved();
    expect(within(section()).queryByRole("button", { name: "Add a fallback" })).toBeNull();
  });

  test("removing a row: the focus is on the next row's Remove", async () => {
    const { user, remove, saved } = await openWithFallback("model-1", "model-2", "model-3");
    await user.click(remove("model-2"));
    await waitFor(() => expect(remove("model-3")).toHaveFocus());
    await saved();
    expect(remove("model-3")).toHaveFocus();
  });

  test("removing the last row: the focus is on the previous row's Remove", async () => {
    const { user, remove, saved } = await openWithFallback("model-1", "model-2");
    await user.click(remove("model-2"));
    await waitFor(() => expect(remove("model-1")).toHaveFocus());
    await saved();
  });

  test("removing the only row: the focus is on Add a fallback", async () => {
    const { user, button, remove, saved } = await openWithFallback("model-2");
    await user.click(remove("model-2"));
    await waitFor(() => expect(button("Add a fallback")).toHaveFocus());
    await saved();
  });

  test("moving a row up into first place: the focus is on that row's Remove", async () => {
    const { user, remove, up, saved } = await openWithFallback("model-1", "model-2");
    await user.click(up("model-2"));
    await waitFor(() => expect(remove("model-2")).toHaveFocus());
    await saved();
    expect(remove("model-2")).toHaveFocus();
  });

  test("moving a row up and staying below first place: the focus stays on its Move up", async () => {
    const { user, up, saved } = await openWithFallback("model-1", "model-2", "model-3");
    await user.click(up("model-3"));
    await waitFor(() => expect(up("model-3")).toHaveFocus());
    await saved();
    expect(up("model-3")).toHaveFocus();
  });
});

test("a held control says why: the section's status, which reads Saving… (oaf-ui#158)", async () => {
  const { fake, name } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await within(await screen.findByRole("region", { name: "Models" })).findByRole("combobox", { name: "The assistant's model" });
  const save = holdNextSave(fake);
  const assistant = within(section()).getByRole("combobox", { name: "The assistant's model" });
  expect(assistant.getAttribute("aria-describedby")).not.toContain(status().id);

  await choose(user, "The assistant's model", `model-2 (${name})`);
  await waitFor(() => expect(status()).toHaveAttribute("data-state", "saving"));
  const held = [assistant, within(section()).getByRole("combobox", { name: "New agents use" }), ...within(section()).getAllByRole("button", { name: /^(Remove|Add a fallback)/ })];
  for (const control of held) expect(control.getAttribute("aria-describedby")?.split(" ")).toContain(status().id);
  expect(status()).toHaveTextContent("Saving");

  await save.finish();
  await waitFor(() => expect(status()).toHaveAttribute("data-state", "saved"));
  for (const control of held) expect(control.getAttribute("aria-describedby") ?? "").not.toContain(status().id);
});

test("a held select ignores Space, the arrows and a letter too, and none of them is saved (oaf-ui#158)", async () => {
  const { fake, ref, name } = fakeWithModels();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/models" />);
  await screen.findByRole("region", { name: "Models" });
  const save = holdNextSave(fake);

  await choose(user, "The assistant's model", `model-2 (${name})`);
  await waitFor(() => expect(status()).toHaveAttribute("data-state", "saving"));
  const newAgent = within(section()).getByRole("combobox", { name: "New agents use" });
  newAgent.focus();
  const before = newAgent.textContent;
  await user.keyboard(" ");
  await user.keyboard("{ArrowDown}");
  await user.keyboard("{ArrowUp}");
  await user.keyboard("m");
  expect(screen.queryByRole("option")).toBeNull();
  expect(newAgent.textContent).toBe(before);
  expect(newAgent).toHaveFocus();

  await save.finish();
  await waitFor(() => expect(status()).toHaveAttribute("data-state", "saved"));
  expect(fake.requestsTo("/v1/model-defaults", "PUT")).toHaveLength(1);
  expect(fake.modelDefaults.new_agent_model).toEqual(ref("model-1"));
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
  await waitFor(() => expect(status()).toHaveTextContent("Saved"));
  await choose(user, "New agents use", `model-3 (${name})`);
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
  await choose(user, "New agents use", `model-3 (${name})`);
  await waitFor(() => expect(fake.modelDefaults.new_agent_model).toEqual(ref("model-3")));
  expect(fake.modelDefaults.assistant_model).toEqual(ref("model-2"));
});
