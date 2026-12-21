// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The import screen over `FakeApi` (oaf-ui#73).
 *
 * **The file every test here reads is one the export wrote**, taken from `exportDefinitions` in a
 * workspace that is then emptied — not a fixture. A fixture written by hand agrees with whatever
 * this screen expects, which is the one thing a round trip is supposed to settle.
 */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { bundleAgent, bundleWorkflow } from "../../api/fake.definitions";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import ImportScreen from "./ImportScreen";
import type { DefinitionBundle } from "./portability";

const SLOW = { timeout: 5_000 };
const IMPORT = "/v1/definitions/import";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

/** A workspace with one key, one provider, one tool, and a workflow that uses an agent and the key. */
function sender() {
  const fake = new FakeApi();
  fake.addProvider({ kind: "openai", name: "OpenAI", status: "ok" });
  fake.tools.push({ tool_id: "http.get", name: "Fetch", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: "http_api_key", general: false });
  const key = fake.connections.plant({ name: "Billing API", kind: "http_api_key", status: "ok" });
  const reader = fake.draftAgent("Reader");
  reader.model = { provider_id: fake.providers[0].id, model_name: "model-1" };
  reader.allowed_hosts = ["billing.example.test", "docs.example.test"];
  const digest = fake.workflows.draft("Digest", {
    nodes: [
      { id: "ask", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: reader.id }, position: { x: 0, y: 0 }, mode: "per_item" },
      { id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { tool: { tool_id: "http.get", schema_version: 1 }, connection_id: key.id, args: { fields: { token: "'abc'" } } }, position: { x: 200, y: 0 }, mode: "per_item" },
    ],
    edges: [],
  });
  fake.workflows.row(digest.id)!.settings = { allowed_hosts: [], runner_labels: [], summary_only: false, vars: { api_key: "typed-by-hand" } };
  return { fake, digest };
}

/** What `exportDefinitions` wrote for `digest`, as the bytes a person would carry to another install. */
async function exportedFile(): Promise<string> {
  const { fake, digest } = sender();
  const response = await fake.fetch(`${fake.baseUrl}/v1/definitions/export`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json" },
    body: JSON.stringify({ agent_ids: [], workflow_ids: [digest.id] }),
  });
  expect(response.status).toBe(200);
  return JSON.stringify(await response.json());
}

/** A fresh install with the same tool, one key of the right kind and one provider — and nothing else. */
function receiver() {
  const fake = new FakeApi();
  fake.addProvider({ kind: "anthropic", name: "Anthropic here", status: "ok" });
  fake.tools.push({ tool_id: "http.get", name: "Fetch", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: "http_api_key", general: false });
  fake.connections.plant({ name: "Our billing key", kind: "http_api_key", status: "ok" });
  return fake;
}

const asFile = (text: string, name = "oaf-definitions.json") => new File([text], name, { type: "application/json" });

async function choose(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.upload(await screen.findByLabelText("The file", {}, SLOW), asFile(text));
  await user.click(screen.getByRole("button", { name: "Read the file" }));
}

test("a file exported elsewhere is read, shown, filled in and imported as drafts", async () => {
  const user = userEvent.setup();
  const file = await exportedFile();
  const fake = receiver();
  await renderSignedIn(fake, () => <ImportScreen area="workflows" />);
  await choose(user, file);

  // What it would make: both items, and the agent's allowed hosts, which the file carries.
  const willMake = (await screen.findByRole("heading", { name: "What this will make" }, SLOW)).closest("section")!;
  expect(within(willMake).getByText("Reader", { exact: false })).toBeVisible();
  expect(within(willMake).getByText("May reach: billing.example.test, docs.example.test")).toBeVisible();
  expect(within(willMake).getByText("Digest", { exact: false })).toBeVisible();
  // The service's password warning travels with the preview.
  expect(screen.getByRole("alert")).toHaveTextContent("Digest: settings.vars.api_key, fetch.args.token");

  // Nothing is created until both blanks are answered.
  expect(screen.getByRole("button", { name: "Create the drafts" })).toHaveAttribute("aria-disabled", "true");
  // Why, under it (the DisabledReason rule).
  expect(screen.getByRole("button", { name: "Create the drafts" })).toHaveAccessibleDescription("Choose an answer for every blank first.");
  await user.click(screen.getByRole("combobox", { name: "account-billing-api" }));
  await user.click(await screen.findByRole("option", { name: "Our billing key" }));
  await user.click(screen.getByRole("combobox", { name: "model-model-1" }));
  await user.click(await screen.findByRole("option", { name: "model-1 on Anthropic here" }));
  await user.click(screen.getByRole("button", { name: "Create the drafts" }));

  // The drafts, each a link, and that they still have to be published.
  const done = await screen.findByRole("status", {}, SLOW);
  expect(within(done).getByRole("heading", { name: "The drafts are ready to check" })).toBeVisible();
  expect(within(done).getByText(/still has to be published/)).toBeVisible();
  const madeAgent = fake.agents.find((a) => a.name === "Reader")!;
  const madeWorkflow = fake.workflows.rows.find((w) => w.name === "Digest")!;
  expect(within(done).getByRole("link", { name: "Open the agent Reader" })).toHaveAttribute("href", `/agents/${madeAgent.id}`);
  expect(within(done).getByRole("link", { name: "Open the workflow Digest" })).toHaveAttribute("href", `/workflows/${madeWorkflow.id}`);

  // And the drafts point at THIS install's things: the key chosen, the provider chosen, and the
  // agent this import made — which is the whole of what moving between workspaces has to get right.
  const ourKey = fake.connections.connections.find((c) => c.name === "Our billing key")!;
  expect(madeAgent.model).toEqual({ provider_id: fake.providers[0].id, model_name: "model-1" });
  expect(madeAgent.allowed_hosts).toEqual(["billing.example.test", "docs.example.test"]);
  expect(madeAgent.state).toBe("draft");
  const nodes = madeWorkflow.graph.nodes ?? [];
  expect((nodes.find((n) => n.id === "ask")!.settings as { agent_id: string }).agent_id).toBe(madeAgent.id);
  expect((nodes.find((n) => n.id === "fetch")!.settings as { connection_id: string }).connection_id).toBe(ourKey.id);
  // The variable a person typed came across exactly as it was, which is what the warning was about.
  expect(madeWorkflow.settings.vars).toEqual({ api_key: "typed-by-hand" });
});

test("a file that is not JSON, or not an export, says which and sends no request", async () => {
  const user = userEvent.setup();
  const fake = receiver();
  await renderSignedIn(fake, () => <ImportScreen area="agents" />);

  await choose(user, "this is not a file we wrote");
  expect(await screen.findByRole("alert", {}, SLOW)).toHaveTextContent("That file is not something we can read.");

  await choose(user, JSON.stringify({ hello: "world" }));
  expect(await screen.findByRole("alert", {}, SLOW)).toHaveTextContent("That file is not an export of agents and workflows.");
  expect(fake.requestsTo("/v1/definitions/import/preview", "POST")).toHaveLength(0);
});

test("a file from a newer release is refused with the two ways out, not with a parse error", async () => {
  const user = userEvent.setup();
  const fake = receiver();
  await renderSignedIn(fake, () => <ImportScreen area="agents" />);
  await choose(user, JSON.stringify({ format_version: 99, agents: [bundleAgent({ name: "From the future" })] } satisfies DefinitionBundle));
  const alert = await screen.findByRole("alert", {}, SLOW);
  expect(alert).toHaveTextContent("newer release");
  expect(alert).toHaveTextContent(/upgrade/i);
});

test("everything this install lacks is listed at once, and nothing can be created", async () => {
  const user = userEvent.setup();
  const fake = receiver();
  // The receiver has `http.get@1`; the file asks for version 2 of it and for a step kind nobody has.
  const file: DefinitionBundle = {
    format_version: 1,
    agents: [bundleAgent({ name: "Reader", tools: [{ tool_id: "http.get", schema_version: 2, approval_off: false, safe_after_untrusted: false }] })],
    workflows: [
      bundleWorkflow({
        name: "Digest",
        graph: { nodes: [{ id: "odd", kind: { slug: "tool.invented", version: 3 }, settings: {}, position: { x: 0, y: 0 }, mode: "per_item", always_run: false, on_error: "stop", retry: { backoff: "fixed", count: 0, delay_s: 1, max_delay_s: 1 } }], edges: [] },
      }),
    ],
  };
  await renderSignedIn(fake, () => <ImportScreen area="agents" />);
  await choose(user, JSON.stringify(file));

  const missing = (await screen.findByRole("heading", { name: "This server does not have everything the file needs" }, SLOW)).closest("section")!;
  expect(within(missing).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "The tool http.get@2 — needed by Reader",
    "The step kind tool.invented@3 — needed by Digest / odd",
  ]);
  expect(screen.queryByRole("button", { name: "Create the drafts" })).toBeNull();
});

test("a blank whose kind nothing fits points at Connections instead of an empty box", async () => {
  const user = userEvent.setup();
  const fake = receiver();
  fake.connections.connections.length = 0;
  await renderSignedIn(fake, () => <ImportScreen area="agents" />);
  await choose(user, await exportedFile());
  expect(await screen.findByRole("link", { name: "Add one in Connections" }, SLOW)).toHaveAttribute("href", "/connections/services");
  expect(screen.getByRole("button", { name: "Create the drafts" })).toHaveAttribute("aria-disabled", "true");
});

test("a blank says who used it and the kind it needs, so three of them can be told apart", async () => {
  const user = userEvent.setup();
  await renderSignedIn(receiver(), () => <ImportScreen area="agents" />);
  await choose(user, await exportedFile());
  const account = await screen.findByRole("combobox", { name: "account-billing-api" }, SLOW);
  expect(account).toHaveAccessibleDescription(/Used by Digest \/ fetch/);
  expect(account).toHaveAccessibleDescription(/needs a http_api_key account/);
  const model = screen.getByRole("combobox", { name: "model-model-1" });
  expect(model).toHaveAccessibleDescription(/The file asked for model-1/);
  expect(model).toHaveAccessibleDescription(/openai provider there; here it can run on any of yours/);
});

test("a refusal from the create is said in plain words and nothing is left behind", async () => {
  const user = userEvent.setup();
  const file = await exportedFile();
  const fake = receiver();
  await renderSignedIn(fake, () => <ImportScreen area="workflows" />);
  await choose(user, file);
  await user.click(await screen.findByRole("combobox", { name: "account-billing-api" }, SLOW));
  await user.click(await screen.findByRole("option", { name: "Our billing key" }));
  await user.click(screen.getByRole("combobox", { name: "model-model-1" }));
  await user.click(await screen.findByRole("option", { name: "model-1 on Anthropic here" }));

  fake.definitions.refuseNext = { status: 403, code: "auth.forbidden" };
  await user.click(screen.getByRole("button", { name: "Create the drafts" }));
  // `auth.forbidden` has words of its own in the catalogue, so the general message says it. Found
  // by its text and not by its role: the password warning is an alert too, and `findByRole` waits
  // out its whole timeout on "found multiple elements" rather than saying so.
  expect(await screen.findByText("You do not have permission to do this.", {}, SLOW)).toBeVisible();
  expect(fake.agents.filter((a) => a.name === "Reader")).toHaveLength(0);
  expect(fake.requestsTo(IMPORT, "POST")).toHaveLength(1);
});

test("the import is in Spanish for somebody reading in Spanish", async () => {
  const user = userEvent.setup();
  const file = await exportedFile();
  await i18n.changeLanguage("es");
  await renderSignedIn(receiver(), () => <ImportScreen area="agents" />);
  await user.upload(await screen.findByLabelText("El archivo", {}, SLOW), asFile(file));
  await user.click(screen.getByRole("button", { name: "Leer el archivo" }));
  expect(await screen.findByRole("heading", { name: "Qué va a crear esto" }, SLOW)).toBeVisible();
  expect(screen.getByRole("button", { name: "Crear los borradores" })).toHaveAttribute("aria-disabled", "true");
});

test("choosing another file clears what the last one would make", async () => {
  const user = userEvent.setup();
  const file = await exportedFile();
  await renderSignedIn(receiver(), () => <ImportScreen area="workflows" />);
  await choose(user, file);
  expect(await screen.findByRole("button", { name: "Create the drafts" }, SLOW)).toBeVisible();

  await user.upload(screen.getByLabelText("The file"), asFile("{}", "another.json"));
  expect(screen.queryByRole("button", { name: "Create the drafts" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "What this will make" })).toBeNull();
});

test("Read the file with no file chosen says so under the field, as an alert, and reads nothing", async () => {
  const user = userEvent.setup();
  const fake = receiver();
  await renderSignedIn(fake, () => <ImportScreen area="agents" />);
  await user.click(await screen.findByRole("button", { name: "Read the file" }, SLOW));
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose the file to read first.");
  expect(screen.getByLabelText("The file")).toHaveAttribute("aria-invalid", "true");
  expect(fake.requestsTo("/v1/definitions/import/preview", "POST")).toHaveLength(0);
  // Choosing a file clears it.
  await user.upload(screen.getByLabelText("The file"), asFile(await exportedFile()));
  expect(screen.queryByText("Choose the file to read first.")).toBeNull();
});

test("while the file is read the button is busy, keeps its focus, and says so", async () => {
  const user = userEvent.setup();
  const fake = receiver();
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const fetch = fake.fetch;
  Object.assign(fake, {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      if (input instanceof Request && input.url.endsWith("/v1/definitions/import/preview")) await held;
      return fetch(input, init);
    },
  });
  await renderSignedIn(fake, () => <ImportScreen area="agents" />);
  await user.upload(await screen.findByLabelText("The file", {}, SLOW), asFile(await exportedFile()));
  await user.click(screen.getByRole("button", { name: "Read the file" }));
  const button = await screen.findByRole("button", { name: /Reading the file/ });
  expect(button).toHaveAttribute("aria-busy", "true");
  expect(button).not.toBeDisabled();
  release();
  expect(await screen.findByRole("heading", { name: "What this will make" }, SLOW)).toBeVisible();
});
