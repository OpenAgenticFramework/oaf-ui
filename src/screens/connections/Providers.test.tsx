// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Providers from "./Providers";

/** A provider's row in the list: the list item whose text names it. */
function rowOf(name: RegExp): HTMLElement {
  const row = screen.getAllByRole("listitem").find((li) => name.test(li.textContent ?? ""));
  if (!row) throw new Error(`no row for ${name}`);
  return row;
}

const KEY = "sk-pasted-secret-value";

/**
 * Records every response body the client receives, so "the key appears in no response" can be
 * measured here and not only in the browser. Reading `fake.requests` proves where the key went;
 * only the responses prove the service did not hand it back.
 */
function recordResponses(fake: FakeApi): string[] {
  const bodies: string[] = [];
  const inner = fake.fetch;
  const spy = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await inner(input, init);
    bodies.push(await response.clone().text());
    return response;
  };
  Object.defineProperty(fake, "fetch", { value: spy, configurable: true });
  return bodies;
}

test("lists the providers the workspace has, with what is known about each key", async () => {
  const fake = new FakeApi();
  fake.addProvider({ kind: "anthropic", name: "Anthropic prod", status: "ok", last_tested_at: new Date().toISOString() });
  fake.addProvider({ kind: "ollama", name: "Local Ollama", base_url: "http://localhost:11434" }, null);
  await renderSignedIn(fake, () => <Providers />);

  expect(await screen.findByRole("heading", { name: "AI providers" })).toBeVisible();
  const anthropic = rowOf(/Anthropic prod/);
  expect(within(anthropic).getByText("Key works")).toBeVisible();
  const ollama = rowOf(/Local Ollama/);
  expect(within(ollama).getByText("No key needed")).toBeVisible();
  // The address as people say it, after what it is (mockup V4): no scheme.
  expect(within(ollama).getByText("Ollama · localhost:11434")).toBeVisible();
  expect(within(anthropic).getByText(/^Tested /)).toBeVisible();
});

test("offers the assistant and an invitation to add one when there are none", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Providers />);

  expect(await screen.findByText("No AI providers yet")).toBeVisible();
  expect(screen.getByRole("button", { name: "Add a provider" })).toBeVisible();
  // Empty or not, the page is still headed as the page it is.
  expect(screen.getByRole("heading", { level: 1, name: "Connections" })).toBeVisible();
});

test("the page is named as its navigation entry is, with AI providers as a section of it", async () => {
  const fake = new FakeApi();
  fake.addProvider({ kind: "anthropic", name: "Anthropic prod", status: "ok", last_tested_at: new Date().toISOString() });
  await renderSignedIn(fake, () => <Providers />);

  expect(await screen.findByRole("heading", { level: 1, name: "Connections" })).toBeVisible();
  const section = screen.getByRole("heading", { level: 2, name: "AI providers" });
  // The section's name is in the page's outline for a screen reader but not drawn: the link that opened
  // it says it already (audit W24).
  expect(section).toHaveClass("sr-only");
  expect(screen.queryByRole("heading", { level: 1, name: "AI providers" })).toBeNull();
});

test("add_provider_key_tested_and_never_shown_again", async () => {
  const fake = new FakeApi();
  const responses = recordResponses(fake);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Add a provider" }));
  const dialog = await screen.findByRole("dialog");
  await user.clear(within(dialog).getByLabelText("Name"));
  await user.type(within(dialog).getByLabelText("Name"), "Anthropic prod");
  await user.type(within(dialog).getByLabelText("API key"), KEY);
  await user.click(within(dialog).getByRole("button", { name: "Add and test" }));

  // It was stored, and the test the service ran is reported.
  await waitFor(() => expect(fake.providers).toHaveLength(1));
  expect(fake.providerKeys.get(fake.providers[0].id)).toBe(KEY);
  expect(await screen.findByText(/Its key works and 3 models were found\./)).toBeVisible();

  // The key went out exactly once, in the body of the call that stored it.
  const carried = fake.requests.filter((r) => JSON.stringify(r.body ?? null).includes(KEY));
  expect(carried).toHaveLength(1);
  expect(`${carried[0].method} ${carried[0].path}`).toBe("POST /v1/providers");

  // And it came back in nothing: not in a response, and not on the screen.
  expect(responses.filter((b) => b.includes(KEY))).toEqual([]);
  expect(document.body.textContent).not.toContain(KEY);
  expect(screen.queryByDisplayValue(KEY)).toBeNull();
});

test("a key the provider refuses is added as failing, and the notice says so", async () => {
  const fake = new FakeApi();
  fake.rejectedKeys.add(KEY);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Add a provider" }));
  const dialog = await screen.findByRole("dialog");
  await user.clear(within(dialog).getByLabelText("Name"));
  await user.type(within(dialog).getByLabelText("Name"), "Wrong key");
  await user.type(within(dialog).getByLabelText("API key"), KEY);
  await user.click(within(dialog).getByRole("button", { name: "Add and test" }));

  expect(await screen.findByText(/Wrong key is added, but the provider refused the key\./)).toBeVisible();
  // A warning, not a plain grey line (feedback states, F-059): the triangle in a polite status.
  expect(screen.getByText(/Wrong key is added, but the provider refused the key\./).closest("[data-result]")).toHaveAttribute("data-result", "warning");
  expect(screen.queryByText(/Its key works/)).toBeNull();
  expect(fake.providers).toHaveLength(1);
  expect(fake.providers[0].status).toBe("failing");
  await waitFor(() => expect(rowOf(/Wrong key/)).toHaveTextContent("Key refused"));
});

test("the form asks for an address only for the kinds that are addressed by one", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Add a provider" }));
  const dialog = await screen.findByRole("dialog");
  // Anthropic is the first kind and is reached at its own published address.
  expect(within(dialog).queryByLabelText("Address")).toBeNull();

  await user.click(within(dialog).getByRole("radio", { name: "Ollama" }));
  expect(within(dialog).getByLabelText("Address")).toBeVisible();
  // Ollama needs no key, so no key field is shown for it either.
  expect(within(dialog).queryByLabelText("API key")).toBeNull();
  expect(within(dialog).getByText("This provider needs no key.")).toBeVisible();
});

test("Bedrock is not offered, because no key can be stored for it yet", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Add a provider" }));
  const dialog = await screen.findByRole("dialog");
  // The service refuses `bedrock` with `provider.kind_unsupported` until M10 signs SigV4, so a
  // choice here could only ever end in that refusal.
  expect(within(dialog).queryByRole("radio", { name: "AWS Bedrock" })).toBeNull();
  expect(within(dialog).getByRole("radio", { name: "Anthropic" })).toBeChecked();
});

test("the sheet suggests the kind's name until somebody types one (mockup V4)", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Add a provider" }));
  const dialog = await screen.findByRole("dialog");
  const name = within(dialog).getByLabelText("Name");
  expect(name).toHaveValue("Anthropic");
  await user.click(within(dialog).getByRole("radio", { name: "OpenAI" }));
  expect(name).toHaveValue("OpenAI");
  // A server only its owner can name gets no suggestion.
  await user.click(within(dialog).getByRole("radio", { name: "Any OpenAI-compatible server" }));
  expect(name).toHaveValue("");
  await user.type(name, "Our vLLM");
  await user.click(within(dialog).getByRole("radio", { name: "Ollama" }));
  expect(name).toHaveValue("Our vLLM");
});

test("create_secret_value_write_only: the replace-key form never shows a stored key", async () => {
  const fake = new FakeApi();
  const provider = fake.addProvider({ kind: "openai", name: "OpenAI", status: "ok" }, KEY);
  const responses = recordResponses(fake);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Actions for OpenAI" }));
  await user.click(await screen.findByRole("menuitem", { name: "Replace the key" }));
  const dialog = await screen.findByRole("dialog");
  const field = within(dialog).getByLabelText("API key");
  // A value field is never filled from the server, and the read that opened this form carried none.
  expect(field).toHaveValue("");
  expect(responses.filter((b) => b.includes(KEY))).toEqual([]);

  await user.type(field, "sk-the-replacement");
  await user.click(within(dialog).getByRole("button", { name: "Replace the key" }));
  await waitFor(() => expect(fake.providerKeys.get(provider.id)).toBe("sk-the-replacement"));
  expect(document.body.textContent).not.toContain("sk-the-replacement");
});

test("testing a stored key reports what the provider answered", async () => {
  const fake = new FakeApi();
  fake.addProvider({ kind: "openai", name: "OpenAI" }, KEY);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Actions for OpenAI" }));
  await user.click(await screen.findByRole("menuitem", { name: "Test the key" }));

  expect(await screen.findByText("OpenAI answered, and 3 models were found.")).toBeVisible();
  expect(screen.getByText("OpenAI answered, and 3 models were found.").closest("[data-result]")).toHaveAttribute("data-result", "success");
  await waitFor(() => expect(rowOf(/OpenAI/)).toHaveTextContent("Key works"));
});

test("a stored key the provider refuses on a test is said as an alert, in the danger look (F-059)", async () => {
  const fake = new FakeApi();
  fake.rejectedKeys.add(KEY);
  fake.addProvider({ kind: "openai", name: "OpenAI" }, KEY);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Actions for OpenAI" }));
  await user.click(await screen.findByRole("menuitem", { name: "Test the key" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("OpenAI did not accept its stored key.");
  expect(alert).toHaveAttribute("data-result", "danger");
});

test("refreshing the models asks the provider again, and the row's count shows what it added since (oaf-ui#62)", async () => {
  const fake = new FakeApi();
  fake.modelNames = ["gpt-a", "gpt-b"];
  fake.addProvider({ kind: "openai", name: "OpenAI", status: "ok" }, KEY);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });
  await waitFor(() => expect(within(rowOf(/OpenAI/)).getByText(/2 models/)).toBeVisible());

  // The provider offers a third model; nothing on the screen knows until the list is refreshed.
  fake.modelNames = ["gpt-a", "gpt-b", "gpt-c"];
  await user.click(screen.getByRole("button", { name: "Actions for OpenAI" }));
  await user.click(await screen.findByRole("menuitem", { name: "Refresh the models" }));

  expect(await screen.findByText("The model list of OpenAI was refreshed.")).toBeVisible();
  expect(screen.getByText("The model list of OpenAI was refreshed.").closest("[data-result]")).toHaveAttribute("data-result", "success");
  await waitFor(() => expect(within(rowOf(/OpenAI/)).getByText(/3 models/)).toBeVisible());
  expect(fake.requestsTo(`/v1/providers/${fake.providers[0].id}/models/refresh`, "POST")).toHaveLength(1);
});

test("a refresh the provider refuses is shown by its message, and the row says the key is refused", async () => {
  const fake = new FakeApi();
  fake.rejectedKeys.add(KEY);
  fake.addProvider({ kind: "openai", name: "OpenAI", status: "ok" }, KEY);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Actions for OpenAI" }));
  await user.click(await screen.findByRole("menuitem", { name: "Refresh the models" }));

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByText("The model list of OpenAI was refreshed.")).toBeNull();
  await waitFor(() => expect(rowOf(/OpenAI/)).toHaveTextContent("Key refused"));
});

test("a provider that has no key can have its models refreshed too", async () => {
  const fake = new FakeApi();
  fake.addProvider({ kind: "ollama", name: "Local Ollama", base_url: "http://localhost:11434" }, null);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Actions for Local Ollama" }));
  await user.click(await screen.findByRole("menuitem", { name: "Refresh the models" }));

  expect(await screen.findByText("The model list of Local Ollama was refreshed.")).toBeVisible();
});

test("a provider that has no key is still offered a test, and not a key replacement", async () => {
  const fake = new FakeApi();
  fake.addProvider({ kind: "ollama", name: "Local Ollama", base_url: "http://localhost:11434" }, null);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Actions for Local Ollama" }));
  expect(await screen.findByRole("menuitem", { name: "Edit" })).toBeVisible();
  expect(screen.getByRole("menuitem", { name: "Test the connection" })).toBeVisible();
  expect(screen.queryByRole("menuitem", { name: "Replace the key" })).toBeNull();
});

test("removing a provider asks first, and says what the key loss means", async () => {
  const fake = new FakeApi();
  fake.addProvider({ kind: "openai", name: "OpenAI" }, KEY);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Actions for OpenAI" }));
  await user.click(await screen.findByRole("menuitem", { name: "Remove…" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("Remove OpenAI?");
  expect(dialog).toHaveTextContent(/stored key is destroyed/);

  await user.click(within(dialog).getByRole("button", { name: "Remove this provider" }));
  await waitFor(() => expect(fake.providers).toEqual([]));
  expect(await screen.findByText("No AI providers yet")).toBeVisible();
  expect(fake.providerKeys.size).toBe(0);
});

test("a provider still in use is not removed, and the refusal says so", async () => {
  const fake = new FakeApi();
  const provider = fake.addProvider({ kind: "openai", name: "OpenAI" }, KEY);
  fake.providersInUse.add(provider.id);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Actions for OpenAI" }));
  await user.click(await screen.findByRole("menuitem", { name: "Remove…" }));
  await user.click(screen.getByRole("button", { name: "Remove this provider" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("This provider is still in use and cannot be removed.");
  expect(fake.providers).toHaveLength(1);
});

test("renaming a provider sends only the fields that changed", async () => {
  const fake = new FakeApi();
  fake.addProvider({ kind: "openai", name: "OpenAI" }, KEY);
  await renderSignedIn(fake, () => <Providers />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "AI providers" });

  await user.click(screen.getByRole("button", { name: "Actions for OpenAI" }));
  await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
  const dialog = await screen.findByRole("dialog");
  const name = within(dialog).getByLabelText("Name");
  await user.clear(name);
  await user.type(name, "OpenAI (billing)");
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  await waitFor(() => expect(fake.providers[0].name).toBe("OpenAI (billing)"));
  expect(fake.requestsTo(`/v1/providers/${fake.providers[0].id}`, "PATCH")[0].body).toEqual({ name: "OpenAI (billing)" });
  // Editing is not a door to the key: no key field here at all.
  expect(screen.queryByLabelText("API key")).toBeNull();
});

test("a role whose grant does not manage providers sees the list and no way to change it", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "viewer" };
  fake.addProvider({ kind: "openai", name: "OpenAI", status: "ok" }, KEY);
  await renderSignedIn(fake, () => <Providers />);

  await screen.findByRole("heading", { name: "AI providers" });
  expect(rowOf(/OpenAI/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Add a provider" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Actions for OpenAI" })).toBeNull();
});

test("each row says how many models its provider offers, counted across pages and read once per provider (oaf-ui#138)", async () => {
  const fake = new FakeApi();
  fake.modelsFound = 214;
  fake.addProvider({ kind: "openai", name: "Main provider", status: "ok" });
  fake.addProvider({ kind: "ollama", name: "Local models", base_url: "http://localhost:11434" }, null);
  await renderSignedIn(fake, () => <Providers />);
  await screen.findByRole("heading", { name: "AI providers" });
  await waitFor(() => expect(within(rowOf(/Main provider/)).getByText(/214 models/)).toBeVisible());
  expect(within(rowOf(/Local models/)).getByText(/214 models/)).toBeVisible();
  // 214 at 200 a page: two reads per provider, and none more.
  const reads = fake.requests.filter((r) => r.method === "GET" && /^\/v1\/providers\/[^/]+\/models$/.test(r.path));
  expect(reads).toHaveLength(4);
  expect(reads.every((r) => r.query.get("limit") === "200")).toBe(true);
});

test("a provider whose key was refused shows no model count", async () => {
  const fake = new FakeApi();
  fake.addProvider({ kind: "openai", name: "Main provider", status: "failing", last_test_error: "provider.key_rejected" });
  await renderSignedIn(fake, () => <Providers />);
  await screen.findByRole("heading", { name: "AI providers" });
  expect(screen.queryByTestId("provider-model-count")).toBeNull();
  expect(fake.requests.some((r) => /\/models$/.test(r.path))).toBe(false);
});

test.each([
  [["gpt-x"], "· 1 model"],
  [[], "· no models yet"],
])("a provider that offers %j says so in words: %s", async (names, said) => {
  const fake = new FakeApi();
  fake.modelNames = names;
  fake.addProvider({ kind: "openai", name: "Main provider", status: "ok" });
  await renderSignedIn(fake, () => <Providers />);
  await waitFor(() => expect(within(rowOf(/Main provider/)).getByTestId("provider-model-count")).toHaveTextContent(said));
});
