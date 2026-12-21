// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The export screen over `FakeApi` (oaf-ui#73): what it asks for, what it shows, what it writes. */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import ExportScreen from "./ExportScreen";
import ListActions from "./ListActions";
import type { DefinitionBundle } from "./portability";

const SLOW = { timeout: 5_000 };
const EXPORT = "/v1/definitions/export";

/** The file the Download button handed the browser, as the bytes it would have written. */
let saved: Blob[] = [];

beforeEach(() => {
  saved = [];
  // jsdom implements neither of these; the download is a real browser's to prove (`e2e/portability`).
  // Holding the blob is what makes "the file is the bundle" assertable at all here.
  URL.createObjectURL = vi.fn((blob: Blob) => {
    saved.push(blob);
    return "blob:held";
  }) as unknown as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
  HTMLAnchorElement.prototype.click = vi.fn();
});

afterEach(async () => {
  await i18n.changeLanguage("en");
  vi.restoreAllMocks();
});

/**
 * A workspace with a workflow that uses an agent, a key and a variable: the shape the review has
 * something to say about. "Lonely bot" uses nothing and is there so the dependency split has a
 * negative side.
 */
function workspace() {
  const fake = new FakeApi();
  fake.addProvider({ kind: "anthropic", name: "Anthropic", status: "ok" });
  fake.tools.push({ tool_id: "http.get", name: "Fetch", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: "http_api_key", general: false });
  const key = fake.connections.plant({ name: "Billing API", kind: "http_api_key", status: "ok" });
  const reader = fake.draftAgent("Reader");
  reader.model = { provider_id: fake.providers[0].id, model_name: "model-1" };
  fake.draftAgent("Lonely bot");
  // What an agent leaves behind: its knowledge, and its notes.
  fake.plantKnowledge(reader.id, { name: "Handbook", tokens: 100 });
  fake.plantNote(reader.id, "Remember the policy.");
  const digest = fake.workflows.draft("Digest", {
    nodes: [
      { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "ask", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: reader.id }, position: { x: 200, y: 0 }, mode: "per_item" },
      { id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { tool: { tool_id: "http.get", schema_version: 1 }, connection_id: key.id, args: { fields: { token: "'abc'" } } }, position: { x: 400, y: 0 }, mode: "per_item" },
    ],
    edges: [],
  });
  fake.workflows.row(digest.id)!.settings = { allowed_hosts: [], runner_labels: [], summary_only: false, vars: { api_key: "typed-by-hand" } };
  return { fake, reader, digest, key };
}

test("picking a workflow takes its agent too, and the review says which came along", async () => {
  const user = userEvent.setup();
  const { fake, digest, reader } = workspace();
  await renderSignedIn(fake, () => <ExportScreen area="workflows" />);

  await user.click(await screen.findByRole("checkbox", { name: /Digest/ }, SLOW));
  await user.click(screen.getByRole("button", { name: "See what goes in the file" }));

  // What was asked for is what was ticked; the agent is the service's to add.
  expect(await screen.findByRole("heading", { name: "What goes in the file" }, SLOW)).toBeVisible();
  expect(fake.requestsTo(EXPORT, "POST")).toHaveLength(1);
  expect(fake.requestsTo(EXPORT, "POST")[0].body).toEqual({ agent_ids: [], workflow_ids: [digest.id] });

  const inFile = screen.getByRole("heading", { name: "What goes in the file" }).closest("section")!;
  const lines = within(inFile).getAllByRole("listitem").map((li) => li.textContent);
  expect(lines).toEqual(["Reader — with it, because it is used", "Digest"]);
  // And "Lonely bot", which nothing uses, is not in the file at all.
  expect(within(inFile).queryByText(/Lonely bot/)).toBeNull();
  expect(reader.id).toBeTruthy();
});

test("the review says what is left out, what is left blank, and where a password may be", async () => {
  const user = userEvent.setup();
  const { fake } = workspace();
  await renderSignedIn(fake, () => <ExportScreen area="workflows" />);
  await user.click(await screen.findByRole("checkbox", { name: /Digest/ }, SLOW));
  await user.click(screen.getByRole("button", { name: "See what goes in the file" }));

  const leftOut = (await screen.findByRole("heading", { name: "What is left out" }, SLOW)).closest("section")!;
  // The service's own words for what an export does not carry, said in plain words.
  expect(within(leftOut).getByText("Reader: its knowledge files, its notes, conversation memory, its run history, its tests, its published versions")).toBeVisible();
  // One account and one model were emptied, and the screen counts them.
  expect(within(leftOut).getByText(/1 accounts and 1 models/)).toBeVisible();

  // The warning is an alert, above the download, and names where to look.
  const warning = screen.getByRole("alert");
  expect(within(warning).getByRole("heading", { name: "Look at these before you share the file" })).toBeVisible();
  expect(within(warning).getByText("Digest: settings.vars.api_key, fetch.args.token")).toBeVisible();
});

test("Download writes the file the service answered with, and says where it goes next", async () => {
  const user = userEvent.setup();
  const { fake } = workspace();
  await renderSignedIn(fake, () => <ExportScreen area="agents" />);
  await user.click(await screen.findByRole("checkbox", { name: /Reader/ }, SLOW));
  await user.click(screen.getByRole("button", { name: "See what goes in the file" }));
  await user.click(await screen.findByRole("button", { name: "Download the file" }, SLOW));

  expect(saved).toHaveLength(1);
  const written = JSON.parse(await saved[0].text()) as DefinitionBundle;
  expect(written.format_version).toBe(1);
  expect((written.agents ?? []).map((a) => a.name)).toEqual(["Reader"]);
  // The bytes carry no id of this install: every one became a blank or a local name.
  expect(JSON.stringify({ ...written, removed_ids: [] })).not.toMatch(/\b(agt|wf|conn|prv|usr)_/);
  expect((written.models ?? [])[0].model_name).toBe("model-1");
  expect(await screen.findByRole("status")).toHaveTextContent(/Open it in the other workspace with Import/);
  expect(fake.requestsTo(EXPORT, "POST")[0].body).toEqual({ agent_ids: [fake.agents[0].id], workflow_ids: [] });
});

test("one agent's own Export action arrives with that agent already ticked", async () => {
  const { fake, reader } = workspace();
  await renderSignedIn(fake, () => <ExportScreen area="agents" preselect={reader.id} />);
  expect(await screen.findByRole("checkbox", { name: /Reader/ }, SLOW)).toBeChecked();
  expect(screen.getByRole("checkbox", { name: /Lonely bot/ })).not.toBeChecked();
  expect(screen.getByText("Picked: 1 agents, 0 workflows.")).toBeVisible();
});

test("agents and workflows share the one limit of a file", async () => {
  const user = userEvent.setup();
  const { fake } = workspace();
  for (let n = 0; n < 60; n++) fake.draftAgent(`Bulk ${n}`);
  await renderSignedIn(fake, () => <ExportScreen area="workflows" />);
  await user.click(await screen.findByRole("checkbox", { name: /Digest/ }, SLOW));
  const agents = screen.getByRole("heading", { name: "Agents" }).closest("section")!;
  await user.click(within(agents).getByRole("button", { name: "Pick every one listed here" }));
  expect(screen.getByText("Picked: 49 agents, 1 workflows.")).toBeVisible();
  expect(within(agents).getByText("That is 50, as many as one file takes. Clear one to pick another.")).toBeVisible();
}, 20_000);

test("nothing ticked offers no export, and the filter narrows the lists", async () => {
  const user = userEvent.setup();
  const { fake } = workspace();
  await renderSignedIn(fake, () => <ExportScreen area="agents" />);
  const review = await screen.findByRole("button", { name: "See what goes in the file" }, SLOW);
  expect(review).toHaveAttribute("aria-disabled", "true");
  expect(review).toHaveAccessibleDescription("Pick at least one agent or workflow first.");
  await user.click(screen.getByLabelText("Narrow this list by name"));
  await user.paste("lonely");
  expect(screen.getByRole("checkbox", { name: /Lonely bot/ })).toBeVisible();
  expect(screen.queryByRole("checkbox", { name: /Reader/ })).toBeNull();
  // The workflows section has no match for that word, and says so rather than looking empty.
  expect(screen.getByText("No name here matches that.")).toBeVisible();
});

test("a refusal is said in plain words, with the reference one click away", async () => {
  const user = userEvent.setup();
  const { fake } = workspace();
  await renderSignedIn(fake, () => <ExportScreen area="agents" />);
  await user.click(await screen.findByRole("checkbox", { name: /Reader/ }, SLOW));
  fake.on("POST", EXPORT, () => new Response(JSON.stringify({ error: { code: "request.validation", message: "no", message_key: "request.validation", details: { reason: "too_many_items" }, request_id: "req_7" } }), { status: 422, headers: { "content-type": "application/json" } }));
  await user.click(screen.getByRole("button", { name: "See what goes in the file" }));

  const alert = await screen.findByRole("alert", {}, SLOW);
  expect(alert).toHaveTextContent("The file holds more agents or workflows than one import takes.");
  expect(alert).not.toHaveTextContent("The request is not valid");
  await user.click(within(alert).getByRole("button", { name: "Show reference" }));
  expect(alert).toHaveTextContent("req_7");
});

test("a viewer is offered neither button, and a builder is offered both", async () => {
  const viewer = new FakeApi();
  viewer.me.role = "viewer";
  const { unmount } = await renderSignedIn(viewer, () => <ListActions area="agents" />);
  expect(screen.queryByRole("link", { name: "Export" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Import" })).toBeNull();
  unmount();

  await renderSignedIn(new FakeApi(), () => <ListActions area="workflows" />);
  expect(await screen.findByRole("link", { name: "Export" }, SLOW)).toHaveAttribute("href", "/workflows/export");
  expect(screen.getByRole("link", { name: "Import" })).toHaveAttribute("href", "/workflows/import");
});

test("the screen is in Spanish for somebody reading in Spanish", async () => {
  const user = userEvent.setup();
  const { fake } = workspace();
  await i18n.changeLanguage("es");
  await renderSignedIn(fake, () => <ExportScreen area="agents" />);
  expect(await screen.findByRole("heading", { name: "Exportar agentes y flujos de trabajo" }, SLOW)).toBeVisible();
  await user.click(await screen.findByRole("checkbox", { name: /Reader/ }, SLOW));
  await user.click(screen.getByRole("button", { name: "Ver qué va en el archivo" }));
  expect(await screen.findByRole("heading", { name: "Qué va en el archivo" }, SLOW)).toBeVisible();
  expect(screen.getByRole("button", { name: "Descargar el archivo" })).toBeVisible();
});

test("with nothing to export the page says so in the empty look", async () => {
  const fake = new FakeApi();
  fake.agents.length = 0;
  fake.workflows.rows.length = 0;
  await renderSignedIn(fake, () => <ExportScreen area="agents" />);
  expect(await screen.findByRole("heading", { level: 2, name: "There is no agent and no workflow here to export yet." }, SLOW)).toBeVisible();
  expect(screen.getByText("Make an agent or a workflow first; then it can be exported from here.")).toBeVisible();
});
