// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Configuration → Output (OpenAgenticFramework#601) on the agent profile, over `FakeApi`: a draft's
 * output format and examples are written by a person and saved with `updateAgentDraft`, by autosave
 * (slice C3b): no Save button, a value that fails its own check is not written and the head says so.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, allSaved, fillIn, savedChange, openSection } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const FAST = { pollMs: 5, lockRenewMs: 40, lockPollMs: 25, ...AUTOSAVE };

/** A free draft is open for writing at once (no Edit button since slice C3b): the first change takes the lock. */
async function startEditing() {
  await screen.findByTestId("save-state");
}

/** The head says the change is held back for a field that fails its own check. */
const notSaved = () => waitFor(() => expect(screen.getByTestId("save-state")).toHaveAttribute("data-state", "invalid"));
const patches = (fake: FakeApi, id: string) => fake.requestsTo(`/v1/agents/${id}`, "PATCH");

const output = () => screen.getByTestId("agent-output");
const lastPatch = (fake: FakeApi, id: string) => fake.requestsTo(`/v1/agents/${id}`, "PATCH").at(-1)!.body as Record<string, unknown>;

async function chooseType(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, type: string) {
  await user.click(within(field).getByRole("combobox", { name: "Type" }));
  await user.click(await screen.findByRole("option", { name: type }));
}

test("a draft's Output saves a two-field structured output as JSON Schema", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Stars counter");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await startEditing();
  await screen.findByTestId("agent-output");

  expect(within(output()).getByRole("radio", { name: /Free text/ })).toBeChecked();
  await user.click(within(output()).getByRole("radio", { name: /Structured/ }));
  // One empty field to start with: nothing is saved until it has a name. (No schema yet is no change
  // from Free text, so the head does not say "fix the marked field" here; it does once one is named.)
  expect(within(output()).getByText("Name this field.")).toBeVisible();
  await new Promise((r) => setTimeout(r, 60));
  expect(patches(fake, agent.id)).toHaveLength(0);
  // A list that is not a schema yet cannot be shown as one: the JSON would drop the unnamed field.
  expect(within(output()).getByRole("button", { name: "Edit as JSON" })).toBeDisabled();

  const list = within(output()).getByRole("list", { name: "Output fields" });
  await fillIn(user, within(list).getAllByLabelText("Field name")[0], "repo");
  await allSaved();
  await user.click(within(output()).getByRole("button", { name: "Add a field" }));
  // The new, unnamed field holds the change back.
  await notSaved();
  const before = patches(fake, agent.id).length;
  await fillIn(user, within(list).getAllByLabelText("Field name")[1], "stars");
  await chooseType(user, within(list).getAllByRole("listitem")[1], "Whole number");
  await user.click(within(list).getAllByRole("checkbox", { name: "Always there" })[1]);

  await allSaved();
  expect(patches(fake, agent.id).length).toBeGreaterThan(before);
  expect(lastPatch(fake, agent.id).output_schema).toEqual({
    type: "object",
    properties: { repo: { type: "string" }, stars: { type: "integer" } },
    required: ["repo"],
    additionalProperties: false,
  });
  // Only what changed is sent, in every write along the way.
  for (const write of patches(fake, agent.id)) expect(Object.keys(write.body as object)).toEqual(["output_schema"]);
  expect(fake.agents.find((a) => a.id === agent.id)!.output_schema).toEqual(lastPatch(fake, agent.id).output_schema);
});

test("a list of items is written with fields of its own, and back to Free text clears the schema", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Stars counter");
  agent.output_schema = { type: "object", properties: { total: { type: "integer" } }, required: ["total"], additionalProperties: false };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await startEditing();
  await screen.findByTestId("agent-output");
  expect(within(output()).getByRole("radio", { name: /Structured/ })).toBeChecked();
  expect(within(output()).getByLabelText("Field name")).toHaveValue("total");

  await user.click(within(output()).getByRole("button", { name: "Add a field" }));
  const list = within(output()).getByRole("list", { name: "Output fields" });
  await fillIn(user, within(list).getAllByLabelText("Field name")[1], "repos");
  await chooseType(user, within(list).getAllByRole("listitem")[1], "List of items");
  const items = within(output()).getByRole("list", { name: "repos" });
  await fillIn(user, within(items).getByLabelText("Field name"), "name");
  await allSaved();
  expect((lastPatch(fake, agent.id).output_schema as { properties: Record<string, unknown> }).properties.repos).toEqual({
    type: "array",
    items: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false },
  });

  await user.click(within(output()).getByRole("radio", { name: /Free text/ }));
  await waitFor(() => expect(lastPatch(fake, agent.id)).toEqual({ output_schema: null }));
  await allSaved();
  expect(fake.agents.find((a) => a.id === agent.id)!.output_schema).toBeNull();
});

test("the JSON view saves a raw schema, and one the fields cannot show stays JSON", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Triage");
  agent.output_schema = { type: "object", properties: { level: { type: "string", enum: ["low", "high"] } } };
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await startEditing();
  await screen.findByTestId("agent-output");
  // Opened as JSON, with the reason, and no way back to fields that would drop the enum.
  expect(within(output()).getByText("Only JSON can show all of this schema.")).toBeVisible();
  expect(within(output()).getByRole("button", { name: "Edit as fields" })).toBeDisabled();

  const json = within(output()).getByLabelText("JSON Schema");
  await user.clear(json);
  await user.click(json);
  await user.paste("{ not json");
  expect(within(output()).getByText("This is not valid JSON.")).toBeVisible();
  await notSaved();
  expect(patches(fake, agent.id)).toHaveLength(0);

  await user.clear(json);
  await user.paste('{"type":"object","properties":{"level":{"type":"string","enum":["low","mid","high"]}}}');
  await allSaved();
  expect(lastPatch(fake, agent.id).output_schema).toEqual({ type: "object", properties: { level: { type: "string", enum: ["low", "mid", "high"] } } });
});

test("examples entered on the page are saved, and one with a side left empty is not", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Stars counter");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await startEditing();
  await screen.findByTestId("agent-output");

  await user.click(within(output()).getByRole("button", { name: "Add an example" }));
  await fillIn(user, within(output()).getByLabelText("Example 1: input"), "SemClone");
  await notSaved();
  expect(patches(fake, agent.id)).toHaveLength(0);
  await fillIn(user, within(output()).getByLabelText("Example 1: expected output"), "semclone-core: 120 stars");
  await allSaved();
  expect(lastPatch(fake, agent.id)).toEqual({ examples: [{ input: "SemClone", output: "semclone-core: 120 stars" }] });
  expect(savedChange(fake, agent.id)).toEqual({ examples: [{ input: "SemClone", output: "semclone-core: 120 stars" }] });
});

test("a structured example's output can be filled in by field, as the schema's JSON", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Stars counter");
  agent.output_schema = { type: "object", properties: { repo: { type: "string" }, stars: { type: "integer" } }, required: ["repo", "stars"], additionalProperties: false };
  agent.examples = [{ input: "SemClone", output: "" }];
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await startEditing();
  await screen.findByTestId("agent-output");

  await user.click(within(output()).getByRole("button", { name: "Fill in example 1 by field" }));
  await fillIn(user, within(output()).getByLabelText("repo (required)"), "semclone-core");
  // Half filled: the required `stars` is missing, so nothing is written yet.
  expect(within(output()).getByLabelText("Example 1: expected output")).toHaveValue("");
  await fillIn(user, within(output()).getByLabelText("stars (required)"), "120");
  expect(JSON.parse((within(output()).getByLabelText("Example 1: expected output") as HTMLTextAreaElement).value)).toEqual({ repo: "semclone-core", stars: 120 });
  // Made invalid again: the output is cleared rather than left at the last complete value.
  await user.clear(within(output()).getByLabelText("stars (required)"));
  await fillIn(user, within(output()).getByLabelText("stars (required)"), "many");
  expect(within(output()).getByLabelText("Example 1: expected output")).toHaveValue("");
  await notSaved();
});

test("a model without structured output or tool calling is warned about on the Output section", async () => {
  const fake = new FakeApi();
  const provider = fake.addProvider({ kind: "anthropic", name: "Anthropic", status: "ok" });
  fake.modelsWithoutTools.add("model-2");
  const agent = fake.draftAgent("Stars counter");
  agent.model = { provider_id: provider.id, model_name: "model-2" };
  agent.output_schema = { type: "object", properties: { total: { type: "integer" } }, required: ["total"], additionalProperties: false };
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  expect(await screen.findByTestId("output-model-warning")).toHaveTextContent("model-2 cannot give a structured answer");

  // A model that can call tools is not warned about.
  const other = new FakeApi();
  const p2 = other.addProvider({ kind: "anthropic", name: "Anthropic", status: "ok" });
  const fine = other.draftAgent("Stars counter");
  fine.model = { provider_id: p2.id, model_name: "model-1" };
  fine.output_schema = agent.output_schema;
  cleanup();
  await renderSignedIn(other, () => <AgentProfile agentId={fine.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByTestId("agent-output");
  await waitFor(() => expect(other.requestsTo("/v1/models", "GET").length).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.queryByTestId("output-model-warning")).toBeNull();
});
