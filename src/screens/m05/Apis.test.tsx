// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import type { FakeCatalogueEntry } from "../../api/fake.apis";
import { renderSignedIn } from "../harness";
import Connections from "./Connections";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const DIGEST = `sha256:${"a".repeat(64)}`;

const ENTRY = {
  slug: "github",
  title: "GitHub",
  description: "Repositories and their stars.",
  server_host: "api.github.com",
  keywords: [],
  enabled: true,
  settings_revision: 1,
  document_digest: DIGEST,
  imports: [],
  addable_public: ["repos/list-for-org"],
  addable_with_connection: ["repos/list-for-org", "repos/list-private"],
  connection_kinds: ["github_token"],
  operations: [
    { key: "repos/list-for-org", method: "GET", path: "/orgs/{org}/repos", summary: "List organization repositories", effect: "read", needs_connection: false },
    { key: "repos/list-private", method: "GET", path: "/user/repos", summary: "List your repositories", effect: "read", needs_connection: true },
  ],
};

function seed(fake: FakeApi) {
  fake.on("GET", "/v1/openapi-imports", () => json({ items: [], next_cursor: null }), 5);
  fake.on("GET", "/v1/api-catalogue", () => json({ items: [ENTRY], next_cursor: null }), 5);
  fake.on("GET", "/v1/api-catalogue/github", () => json(ENTRY), 5);
}

test("add_an_api_from_the_catalogue_sends_only_the_picked_public_operations", async () => {
  const fake = new FakeApi();
  seed(fake);
  fake.on("POST", "/v1/api-catalogue/github/import", () => json({ id: "opi_1" }));
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Add an API" }));
  const dialog = await screen.findByRole("dialog");
  const pub = await within(dialog).findByRole("checkbox", { name: /orgs\/\{org\}\/repos/ });
  // Needs a connection, and none is chosen: offered, not pickable.
  expect(within(dialog).getByRole("checkbox", { name: /\/user\/repos/ })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "Add as tools" })).toBeDisabled();
  await user.click(pub);
  await user.click(within(dialog).getByRole("button", { name: "Add as tools" }));

  await screen.findByText("Added 1 operation(s) of GitHub as tools.");
  const sent = fake.requests.filter((r) => r.method === "POST" && r.path === "/v1/api-catalogue/github/import");
  expect(sent.map((r) => r.body)).toEqual([{ operations: ["repos/list-for-org"], connection_id: null }]);
});

test("add_an_api_from_a_description_imports_what_was_previewed_with_its_digest", async () => {
  const fake = new FakeApi();
  seed(fake);
  const preview = {
    title: "Weather",
    server_host: "api.weather.example",
    document_digest: DIGEST,
    operations: [
      { key: "forecast", method: "GET", path: "/forecast", summary: "Forecast", effect: "read", importable: true },
      { key: "upload", method: "POST", path: "/upload", summary: null, effect: "write_act", importable: false },
    ],
  };
  fake.on("POST", "/v1/openapi-imports/preview", () => json(preview), 2);
  fake.on("POST", "/v1/openapi-imports", () => json({ id: "opi_2", name: "Weather" }, 201));
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Add an API" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("tab", { name: "From a description" }));
  const url = await within(dialog).findByLabelText("Address of the description");
  await user.clear(url);
  await user.type(url, "https://api.weather.example/openapi.json");
  await user.click(within(dialog).getByRole("button", { name: "Show the operations" }));
  const forecast = await within(dialog).findByRole("checkbox", { name: /\/forecast/ });
  expect(within(dialog).getByRole("checkbox", { name: /\/upload/ })).toBeDisabled();
  await user.click(forecast);

  // Editing the address drops the preview: nothing is imported that was not shown.
  await user.type(url, "x");
  expect(within(dialog).queryByRole("checkbox", { name: /\/forecast/ })).toBeNull();
  expect(within(dialog).getByRole("button", { name: "Show the operations" })).toBeEnabled();
  // Back to the address that was previewed: its preview, and the pick made on it, are back.
  await user.type(url, "{Backspace}");
  expect(await within(dialog).findByRole("checkbox", { name: /\/forecast/ })).toBeChecked();
  await user.click(within(dialog).getByRole("button", { name: "Add as tools" }));

  await screen.findByText("Added 1 operation(s) of Weather as tools.");
  await waitFor(() => expect(fake.requests.filter((r) => r.method === "POST" && r.path === "/v1/openapi-imports")).toHaveLength(1));
  const created = fake.requests.find((r) => r.method === "POST" && r.path === "/v1/openapi-imports")!;
  expect(created.body).toEqual({ document_url: "https://api.weather.example/openapi.json", operations: ["forecast"], expected_digest: DIGEST, name: "Weather" });
});

// ---- oaf-ui#62: an added API's operations, its removal, and which catalogue entries the workspace offers ----

const BILLING_URL = "https://billing.example.test/openapi.json";
const OTHER_DIGEST = `sha256:${"b".repeat(64)}`;

/** A description the fake reads at BILLING_URL, and an API added from it with `list` and `send`. */
function plantBilling(fake: FakeApi, connection_id: string | null = null) {
  fake.apis.documents.set(BILLING_URL, {
    title: "Billing",
    server_host: "billing.example.test",
    document_digest: DIGEST,
    operations: [
      { key: "list", method: "GET", path: "/invoices", summary: "List invoices", effect: "read", importable: true },
      { key: "send", method: "POST", path: "/invoices/{id}/send", summary: "Email an invoice", effect: "write_act", importable: true },
      { key: "payments", method: "GET", path: "/payments", summary: "List payments", effect: "read", importable: true },
      { key: "files", method: "GET", path: "/files/{path}", summary: null, effect: "read", importable: false },
    ],
  });
  return fake.apis.plantImport(BILLING_URL, ["list", "send"], { connection_id });
}

function plantGithubEntry(fake: FakeApi, enabled = true) {
  fake.apis.catalogue.push({ ...ENTRY, enabled } as FakeCatalogueEntry);
}

async function openMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  return screen.findByRole("menu");
}

test("choose_operations_reads_the_description_again_and_sends_the_whole_new_list_with_its_digest", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const billing = plantBilling(fake);
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(within(await openMenu(user, "Billing")).getByRole("menuitem", { name: "Choose operations…" }));
  const dialog = await screen.findByRole("dialog", { name: "Operations of Billing" });
  // What the API has today starts checked; what the description cannot give is offered, not pickable.
  expect(await within(dialog).findByRole("checkbox", { name: /^GET \/invoices(?!\/)/ })).toBeChecked();
  expect(within(dialog).getByRole("checkbox", { name: /\/send/ })).toBeChecked();
  expect(within(dialog).getByRole("checkbox", { name: /\/payments/ })).not.toBeChecked();
  expect(within(dialog).getByRole("checkbox", { name: /\/files/ })).toBeDisabled();
  // Nothing changed yet: nothing to save.
  expect(within(dialog).getByRole("button", { name: "Save operations" })).toBeDisabled();

  await user.click(within(dialog).getByRole("checkbox", { name: /\/send/ }));
  await user.click(within(dialog).getByRole("checkbox", { name: /\/payments/ }));
  // Each change in words, and the sum of them beside the buttons.
  expect(within(dialog).getByText("Will be removed")).toBeInTheDocument();
  expect(within(dialog).getByText("Will be added")).toBeInTheDocument();
  expect(within(dialog).getByText("1 to add, 1 to remove")).toHaveAttribute("role", "status");
  await user.click(within(dialog).getByRole("button", { name: "Save operations" }));

  await screen.findByText("Saved. Billing now has 2 operations as tools.");
  const previews = fake.requests.filter((r) => r.method === "POST" && r.path === "/v1/openapi-imports/preview");
  expect(previews.map((r) => r.body)).toEqual([{ document_url: BILLING_URL, document_file_id: null, connection_id: null }]);
  const sent = fake.requests.filter((r) => r.method === "PUT" && r.path === `/v1/openapi-imports/${billing.id}/operations`);
  expect(sent.map((r) => r.body)).toEqual([{ operations: ["list", "payments"], expected_digest: DIGEST }]);
  expect(fake.apis.imports[0].operations).toEqual(["list", "payments"]);
});

test("choose_operations_needs_at_least_one_and_says_how_to_stop_using_the_api", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  plantBilling(fake);
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(within(await openMenu(user, "Billing")).getByRole("menuitem", { name: "Choose operations…" }));
  const dialog = await screen.findByRole("dialog", { name: "Operations of Billing" });
  await user.click(await within(dialog).findByRole("checkbox", { name: /^GET \/invoices(?!\/)/ }));
  await user.click(within(dialog).getByRole("checkbox", { name: /\/send/ }));
  expect(within(dialog).getByText("Keep at least one. To stop using the API, remove it.")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Save operations" })).toBeDisabled();
});

test("a_description_that_changed_since_it_was_read_is_refused_and_read_again", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  plantBilling(fake);
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(within(await openMenu(user, "Billing")).getByRole("menuitem", { name: "Choose operations…" }));
  const dialog = await screen.findByRole("dialog", { name: "Operations of Billing" });
  await user.click(await within(dialog).findByRole("checkbox", { name: /\/payments/ }));
  // The description changes after it was shown.
  fake.apis.documents.get(BILLING_URL)!.document_digest = OTHER_DIGEST;
  await user.click(within(dialog).getByRole("button", { name: "Save operations" }));

  expect(await within(dialog).findByText(/changed since it was read/)).toBeInTheDocument();
  await waitFor(() => expect(fake.requests.filter((r) => r.path === "/v1/openapi-imports/preview")).toHaveLength(2));
  // Saved again against what was read again, the pick kept.
  await user.click(within(dialog).getByRole("button", { name: "Save operations" }));
  await screen.findByText("Saved. Billing now has 3 operations as tools.");
  const sent = fake.requests.filter((r) => r.method === "PUT");
  expect(sent.map((r) => (r.body as { expected_digest: string }).expected_digest)).toEqual([DIGEST, OTHER_DIGEST]);
});

test("a_description_that_cannot_be_read_says_so_and_offers_to_try_again", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  plantBilling(fake);
  fake.apis.documents.delete(BILLING_URL);
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(within(await openMenu(user, "Billing")).getByRole("menuitem", { name: "Choose operations…" }));
  const dialog = await screen.findByRole("dialog", { name: "Operations of Billing" });
  expect(await within(dialog).findByText(`It could not be read from ${BILLING_URL}. The tools stay as they are until it can.`)).toBeInTheDocument();
  expect(within(dialog).queryByRole("button", { name: "Save operations" })).toBeNull();
  // Nothing read, so nothing is said to go.
  expect(within(dialog).queryByText(/to remove/)).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(fake.requests.filter((r) => r.path === "/v1/openapi-imports/preview")).toHaveLength(2));
});

test("remove_asks_first_names_the_connection_whose_calls_stop_and_withdraws_the_api", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const connection = fake.connections.plant({ name: "Billing key", kind: "http_api_key", status: "ok" });
  const billing = plantBilling(fake, connection.id);
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(within(await openMenu(user, "Billing")).getByRole("menuitem", { name: "Remove…" }));
  const dialog = await screen.findByRole("dialog", { name: "Remove Billing?" });
  expect(dialog).toHaveTextContent("Its 2 tools leave the tool list");
  expect(dialog).toHaveTextContent("their calls through “Billing key” stop working");
  await user.click(within(dialog).getByRole("button", { name: "Remove" }));

  await screen.findByText("Billing was removed. Its tools are no longer offered.");
  expect(fake.requests.filter((r) => r.method === "DELETE").map((r) => r.path)).toEqual([`/v1/openapi-imports/${billing.id}`]);
  expect(fake.apis.imports).toEqual([]);
});

test("an_api_from_the_catalogue_is_added_to_not_cut_down", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  plantGithubEntry(fake);
  fake.apis.plantImport("catalogue:github", ["repos/list-for-org"], { name: "GitHub", document_url: null, catalogue_entry: "github" });
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  const menu = await openMenu(user, "GitHub");
  expect(within(menu).queryByRole("menuitem", { name: "Choose operations…" })).toBeNull();
  await user.click(within(menu).getByRole("menuitem", { name: "Add operations…" }));
  const dialog = await screen.findByRole("dialog", { name: "Add an API" });
  expect(await within(dialog).findByText("api.github.com")).toBeInTheDocument();
});

test("add_operations_on_an_api_whose_entry_an_admin_turned_off_says_why_and_opens_nothing", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  plantGithubEntry(fake, false);
  fake.apis.plantImport("catalogue:github", ["repos/list-for-org"], { name: "GitHub", document_url: null, catalogue_entry: "github" });
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  const menu = await openMenu(user, "GitHub");
  const item = await within(menu).findByRole("menuitem", { name: "Add operations…" });
  await waitFor(() => expect(item).toHaveAttribute("aria-disabled", "true"));
  expect(item).toHaveAccessibleDescription("An admin has turned this API off for the workspace.");
  await user.click(item);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("an_admin_turns_a_catalogue_entry_off", async () => {
  const fake = new FakeApi();
  fake.me.role = "admin";
  plantGithubEntry(fake);
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  const offer = await screen.findByRole("switch", { name: "Offer GitHub in this workspace" });
  expect(offer).toBeChecked();
  expect(screen.getByRole("heading", { name: "API catalogue" })).toBeInTheDocument();
  await user.click(offer);

  await screen.findByText("GitHub is off. No one can add it; what was already added keeps working.");
  expect(fake.requests.filter((r) => r.method === "PUT").map((r) => [r.path, r.body])).toEqual([["/v1/api-catalogue/github/settings", { enabled: false }]]);
  expect(screen.getByRole("switch", { name: "Offer GitHub in this workspace" })).not.toBeChecked();
  expect(screen.getByText(/Hidden from Add an API for everyone but admins/)).toBeInTheDocument();
});

test("a_refused_switch_goes_back_and_says_why", async () => {
  const fake = new FakeApi();
  fake.me.role = "admin";
  plantGithubEntry(fake);
  fake.on("PUT", "/v1/api-catalogue/github/settings", () => json({ error: { code: "auth.forbidden", message: "You do not have permission to do this.", message_key: "errors.auth.forbidden", details: {}, request_id: "req_1" } }, 403));
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("switch", { name: "Offer GitHub in this workspace" }));
  expect(await screen.findByText(/You do not have permission to do this/)).toBeInTheDocument();
  expect(screen.getByRole("switch", { name: "Offer GitHub in this workspace" })).toBeChecked();
});

test("a_builder_sees_no_catalogue_switches", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  plantGithubEntry(fake);
  plantBilling(fake);
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  await screen.findByRole("button", { name: "Actions for Billing" });
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByRole("heading", { name: "API catalogue" })).toBeNull();
});

test("choose_operations_stops_at_256_the_most_the_service_takes", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const many = Array.from({ length: 257 }, (_, n) => ({ key: `op${n}`, method: "GET", path: `/things/${n}`, summary: null, effect: "read" as const, importable: true }));
  fake.apis.documents.set(BILLING_URL, { title: "Billing", server_host: "billing.example.test", document_digest: DIGEST, operations: many });
  fake.apis.plantImport(BILLING_URL, many.slice(0, 256).map((o) => o.key));
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(within(await openMenu(user, "Billing")).getByRole("menuitem", { name: "Choose operations…" }));
  const dialog = await screen.findByRole("dialog", { name: "Operations of Billing" });
  await user.click(await within(dialog).findByRole("checkbox", { name: /^GET \/things\/256/ }));
  expect(within(dialog).getByText("Pick up to 256 operations.")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Save operations" })).toBeDisabled();
});

test("a_description_uploaded_as_a_file_is_read_again_without_an_address", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  plantBilling(fake);
  fake.apis.imports[0].document_file_id = "file_1";
  fake.on("POST", "/v1/openapi-imports/preview", () => json(fake.apis.documents.get(BILLING_URL)));
  fake.apis.imports[0].document_url = null;
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(within(await openMenu(user, "Billing")).getByRole("menuitem", { name: "Choose operations…" }));
  const dialog = await screen.findByRole("dialog", { name: "Operations of Billing" });
  expect(await within(dialog).findByText("Read again just now. Each checked operation is a tool.")).toBeInTheDocument();
  const sent = fake.requests.find((r) => r.path === "/v1/openapi-imports/preview")!;
  expect(sent.body).toEqual({ document_url: null, document_file_id: "file_1", connection_id: null });
});

test("add_operations_says_when_the_rows_connection_is_not_available_and_a_separate_api_would_be_made", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  plantGithubEntry(fake);
  fake.apis.plantImport("catalogue:github", ["repos/list-for-org"], { name: "GitHub", document_url: null, catalogue_entry: "github", connection_id: "conn_gone" });
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(within(await openMenu(user, "GitHub")).getByRole("menuitem", { name: "Add operations…" }));
  const dialog = await screen.findByRole("dialog", { name: "Add an API" });
  expect(await within(dialog).findByText(/would be added as a separate API/)).toBeInTheDocument();
});
