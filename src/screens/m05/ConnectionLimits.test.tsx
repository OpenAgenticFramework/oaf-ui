// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What a connection may be used for (OpenAgenticFramework#671): its page, its set-up, and the list. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import words from "../../i18n/lazy/connectionLimits.json";
import { renderSignedIn } from "../harness";
import ConnectionPage from "./ConnectionPage";
import { ConnectionSetup } from "./ConnectionSetup";
import Connections from "./Connections";
import { findRow, getRow, openSettings as followSettings, renderConnections } from "./connectionsTesting";
import { pathProblem, queryKeysOf, queryKeysProblem, waitsForRequests } from "./requestRules";
import type { Connection } from "./data";

const KEY = "conn-limits-secret-77ad";
const EMPTY = "No workflow step or agent can use this key yet: add the requests it may make.";
const ITEMS = { method: "GET", path: "/v1/items", query_keys: ["limit", "page"] };

const patches = (fake: FakeApi) => fake.requests.filter((r) => r.method === "PATCH").map((r) => r.body);

async function openSettings(fake: FakeApi, name: string) {
  await renderConnections(fake);
  const user = userEvent.setup();
  const page = await followSettings(user, name);
  await page.findByRole("heading", { name: "Where its key may be sent" });
  return { user, dialog: page };
}

afterEach(async () => {
  vi.restoreAllMocks();
  await i18n.changeLanguage("en");
});

test("the creator adds and removes requests, and Save sends the whole list and nothing else", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  fake.connections.plant({ name: "Billing API", kind: "http_api_key", limits: [ITEMS, { method: "POST", path: "/v1/old", query_keys: [] }] });
  const { user, dialog } = await openSettings(fake, "Billing API");
  expect(dialog.getByText("GET /v1/items")).toBeVisible();
  expect(dialog.getByText("May carry: limit, page")).toBeVisible();
  expect(dialog.queryByText(EMPTY)).toBeNull();

  await user.click(dialog.getByRole("button", { name: "Remove POST /v1/old" }));
  await user.type(dialog.getByLabelText("Path"), "/v1/users");
  await user.type(dialog.getByLabelText("Query names (optional)"), "q, page q");
  await user.click(dialog.getByRole("button", { name: "Add this request" }));
  expect(dialog.getByText("Not saved yet.")).toBeVisible();
  expect(patches(fake)).toEqual([]);
  await user.click(dialog.getByRole("button", { name: "Save the requests" }));
  await dialog.findByText("The requests Billing API may make are saved.");
  // Said in the success look: its check beside the words.
  expect(dialog.getByText("The requests Billing API may make are saved.").closest("[data-result]")).toHaveAttribute("data-result", "success");
  expect(patches(fake)).toEqual([{ limits: [ITEMS, { method: "GET", path: "/v1/users", query_keys: ["page", "q"] }] }]);
  expect(fake.connections.connections[0].limits).toHaveLength(2);
  // Saved as it is shown: nothing left to save.
  expect(dialog.getByRole("button", { name: "Save the requests" })).toBeDisabled();
  expect(dialog.queryByText("Not saved yet.")).toBeNull();
});

test("a request typed and not added is saved with the rest; one that breaks a rule is not sent", async () => {
  const fake = new FakeApi();
  fake.connections.plant({ name: "Billing API", kind: "http_bearer" });
  const { user, dialog } = await openSettings(fake, "Billing API");
  expect(dialog.getByText(EMPTY)).toBeVisible();
  await user.type(dialog.getByLabelText("Path"), "v1/items");
  await user.click(dialog.getByRole("button", { name: "Save the requests" }));
  expect(dialog.getByLabelText("Path")).toHaveAccessibleDescription(/Start the path with/);
  expect(patches(fake)).toEqual([]);

  await user.clear(dialog.getByLabelText("Path"));
  await user.type(dialog.getByLabelText("Path"), "/v1/items?page=1");
  expect(dialog.getByLabelText("Path")).toHaveAccessibleDescription(/no “\?”/);
  await user.clear(dialog.getByLabelText("Path"));
  await user.type(dialog.getByLabelText("Path"), "/v1/items");
  await user.click(dialog.getByRole("button", { name: "Save the requests" }));
  await dialog.findByText("The requests Billing API may make are saved.");
  // Said in the success look: its check beside the words.
  expect(dialog.getByText("The requests Billing API may make are saved.").closest("[data-result]")).toHaveAttribute("data-result", "success");
  expect(patches(fake)).toEqual([{ limits: [{ method: "GET", path: "/v1/items", query_keys: [] }] }]);

  // The same request twice is refused here, not sent.
  await user.type(dialog.getByLabelText("Path"), "/v1/items");
  await user.click(dialog.getByRole("button", { name: "Add this request" }));
  expect(dialog.getByLabelText("Path")).toHaveAccessibleDescription(/already in the list/);
});

test("a refusal of the service is shown, and the list on screen stays unsaved", async () => {
  const fake = new FakeApi();
  const { id } = fake.connections.plant({ name: "Billing API", kind: "http_api_key" });
  fake.on("PATCH", `/v1/connections/${id}`, () =>
    new Response(JSON.stringify({ error: { code: "connection.hosts_admin_only", message: "m", message_key: "errors.connection.hosts_admin_only", details: {}, request_id: "req_1" } }), {
      status: 403,
      headers: { "content-type": "application/json" },
    }),
  );
  const { user, dialog } = await openSettings(fake, "Billing API");
  await user.type(dialog.getByLabelText("Path"), "/get");
  await user.click(dialog.getByRole("button", { name: "Save the requests" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Only the connection's creator or a workspace admin can change");
  expect(dialog.getByText("GET /get")).toBeVisible();
  expect(dialog.getByText("Not saved yet.")).toBeVisible();
});

/** Holds the PATCH until `release`, then answers as the service would. */
function holdSave(fake: FakeApi, id: string) {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("PATCH", `/v1/connections/${id}`, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  return release;
}

/** Nothing of the block can be changed: its inputs, its method, and each of its buttons. */
function expectLocked() {
  const block = within(screen.getByTestId("connection-limits"));
  expect(block.getByLabelText("Path")).toBeDisabled();
  expect(block.getByLabelText("Query names (optional)")).toBeDisabled();
  expect(block.getByRole("combobox", { name: "Method" })).toBeDisabled();
  const buttons = block.getAllByRole("button");
  expect(buttons.map((b) => b.textContent)).toEqual(expect.arrayContaining(["Add this request"]));
  // Every button waits: disabled, or (the Save that was pressed, when its page says so) busy, which keeps its focus.
  for (const b of buttons) {
    if (b.getAttribute("aria-busy") === "true") expect(b).toHaveAttribute("aria-disabled", "true");
    else expect(b).toBeDisabled();
  }
}

/** On the connection's own page the Save pressed shows busy: the activity tint and "Saving". */
function expectSaveBusy() {
  const save = within(screen.getByTestId("connection-limits")).getByRole("button", { name: /Saving/ });
  expect(save).toHaveAttribute("aria-busy", "true");
}

test("while a save is under way nothing can be removed, added or left, and what the service kept is shown", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <ConnectionSetup kind="http_bearer" onDone={() => {}} />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Address"), "https://billing.example.test");
  await user.type(screen.getByLabelText("Token"), KEY);
  await user.click(screen.getByRole("button", { name: "Save and continue" }));
  await user.click(await screen.findByRole("button", { name: "Test" }));
  await user.type(await screen.findByLabelText("Path"), "/get");
  const { id } = fake.connections.connections[0];
  const release = holdSave(fake, id);
  await user.click(screen.getByRole("button", { name: "Save the requests" }));

  await waitFor(() => expect(screen.getByRole("button", { name: "Remove GET /get" })).toBeDisabled());
  expectLocked();
  expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Remove GET /get" }));
  expect(screen.getByText("GET /get")).toBeVisible();

  release();
  await screen.findByText("The requests Web API (bearer token) may make are saved.");
  expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Remove GET /get" })).toBeEnabled();
  expect(fake.connections.connections[0].limits).toEqual([{ method: "GET", path: "/get", query_keys: [] }]);
});

test("the connection's page is held in the same way, and shows the list the service answered", async () => {
  const fake = new FakeApi();
  const { id } = fake.connections.plant({ name: "Billing API", kind: "http_api_key", limits: [ITEMS] });
  const { user, dialog } = await openSettings(fake, "Billing API");
  await user.type(dialog.getByLabelText("Path"), "/v1/users");
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("PATCH", `/v1/connections/${id}`, async (req) => {
    await held;
    // What it kept is not what was sent.
    fake.connections.connections[0].limits = [ITEMS];
    return fake.answerUnheld({ ...req, body: { limits: [ITEMS] } });
  });
  await user.click(dialog.getByRole("button", { name: "Save the requests" }));
  await waitFor(() => expect(dialog.getByRole("button", { name: "Remove GET /v1/users" })).toBeDisabled());
  expectLocked();
  expectSaveBusy();
  release();
  await dialog.findByText("The requests Billing API may make are saved.");
  // Said in the success look: its check beside the words.
  expect(dialog.getByText("The requests Billing API may make are saved.").closest("[data-result]")).toHaveAttribute("data-result", "success");
  expect(dialog.queryByText("GET /v1/users")).toBeNull();
  expect(dialog.getByText("GET /v1/items")).toBeVisible();
});

test.each([[[null]], [[{ method: "GET" }]], [[{ method: "GET", path: 7 }]], [[{ method: "GET", path: "/a", query_keys: "q" }]]])("the fake refuses malformed requests as the service does: %j", async (limits) => {
  const fake = new FakeApi();
  const { id } = fake.connections.plant({ name: "Billing API", kind: "http_api_key", limits: [ITEMS] });
  const sent = (body: unknown) => fake.connections.route({ method: "PATCH", body }, `/v1/connections/${id}`)!;
  expect(sent({ limits: [ITEMS] }).status).toBe(200);
  const refused = sent({ limits });
  expect(refused.status).toBe(400);
  expect(((await refused.json()) as { error: { code: string } }).error.code).toBe("request.validation");
  expect(fake.connections.connections[0].limits).toEqual([ITEMS]);
});

test.each([
  ["http_basic", "A workflow step or an agent cannot use a connection with a user and password yet. Use an API key or a bearer token instead."],
  ["github_token", null],
] as const)("%s takes no requests", async (kind, says) => {
  const fake = new FakeApi();
  fake.connections.plant({ name: "Billing API", kind });
  const { dialog } = await openSettings(fake, "Billing API");
  expect(screen.queryByTestId("connection-limits")).toBeNull();
  if (says) expect(dialog.getByText(says)).toBeVisible();
  else expect(dialog.queryByRole("heading", { name: "What it may be used for" })).toBeNull();
});

test("a person who may not manage a connection sees none of its requests", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  const mine = fake.connections.plant({ name: "Mine", kind: "http_api_key", limits: [ITEMS] });
  const shared = fake.connections.plant({ name: "Shared", kind: "http_api_key", limits: [ITEMS], created_by: "usr_2", share: "read" });
  // The same page does show them to the person who may.
  const view = await renderSignedIn(fake, () => <ConnectionPage connectionId={mine.id} />);
  expect(await screen.findByText("GET /v1/items")).toBeVisible();
  view.unmount();
  await renderSignedIn(fake, () => <ConnectionPage connectionId={shared.id} />);
  expect(await screen.findByRole("heading", { name: "Shared" })).toBeVisible();
  expect(screen.queryByText("GET /v1/items")).toBeNull();
  expect(screen.queryByRole("heading", { name: "What it may be used for" })).toBeNull();
});

test("a new connection says nothing can use it yet, and takes its requests there", async () => {
  const fake = new FakeApi();
  const done = vi.fn();
  await renderSignedIn(fake, () => <ConnectionSetup kind="http_bearer" onDone={done} />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Address"), "https://billing.example.test");
  await user.type(screen.getByLabelText("Token"), KEY);
  await user.click(screen.getByRole("button", { name: "Save and continue" }));
  await user.click(await screen.findByRole("button", { name: "Test" }));
  await screen.findByRole("heading", { name: "Web API (bearer token) is connected" });
  expect(screen.getByText(EMPTY)).toBeVisible();

  await user.type(screen.getByLabelText("Path"), "/get");
  // Typed and not saved: leaving now would lose it.
  expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Save the requests" }));
  await screen.findByText("The requests Web API (bearer token) may make are saved.");
  expect(screen.queryByText(EMPTY)).toBeNull();
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(done).toHaveBeenCalledWith(expect.objectContaining({ limits: [{ method: "GET", path: "/get", query_keys: [] }] }));
  expect(patches(fake)).toEqual([{ limits: [{ method: "GET", path: "/get", query_keys: [] }] }]);
  // The key went out in the call that stored it and in no other.
  expect(fake.requests.filter((r) => JSON.stringify(r.body ?? null).includes(KEY)).map((r) => `${r.method} ${r.path}`)).toEqual(["POST /v1/connections"]);
  expect(document.body.textContent).not.toContain(KEY);
});

test("one left without requests is named in the notice and on its row, until it has some", async () => {
  const fake = new FakeApi();
  fake.connections.plant({ name: "Limited", kind: "http_api_key", status: "ok", limits: [ITEMS] });
  fake.connections.plant({ name: "Inbox", kind: "gmail", status: "ok" });
  fake.connections.plant({ name: "Imported", kind: "http_bearer", status: "ok", allows_imported_operations: true });
  fake.connections.plant({ name: "Empty", kind: "http_api_key", status: "needs_attention" });
  await renderConnections(fake);
  const badge = "No requests allowed yet";
  expect(within(await findRow(/Empty/)).getByText(badge)).toBeVisible();
  for (const name of [/Limited/, /Inbox/, /Imported/]) expect(within(getRow(name)).queryByText(badge)).toBeNull();

  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Reconnect Empty" }));
  await user.type(await screen.findByLabelText("API key"), KEY);
  await user.click(screen.getByRole("button", { name: "Save the new key" }));
  await user.click(await screen.findByRole("button", { name: "Test" }));
  await user.click(await screen.findByRole("button", { name: "Done" }));
  expect(await screen.findByText("Empty is saved, but no workflow step or agent can use it yet. Open its settings and add the requests it may make.")).toBeVisible();

  const page = await followSettings(user, "Empty");
  await user.type(await page.findByLabelText("Path"), "/get");
  await user.click(page.getByRole("button", { name: "Save the requests" }));
  await page.findByText("The requests Empty may make are saved.");
  await user.click(page.getByRole("link", { name: "All connections" }));
  await findRow(/Empty/);
  await waitFor(() => expect(screen.queryByText(badge)).toBeNull());
});

test("a row's buttons say what they do, not the connection's name: that is the row's first cell and their accessible name", async () => {
  const fake = new FakeApi();
  const name = "The billing system of the northern region, production, read only";
  fake.connections.plant({ name, kind: "http_api_key", status: "needs_attention" });
  fake.connections.plant({ name: `${name}, staging`, kind: "http_api_key", status: "ok" });
  await renderSignedIn(fake, () => <Connections path="/connections/services" />);
  // A row that needs attention has Reconnect as its action; any other row, its Settings.
  expect(await screen.findByRole("button", { name: `Reconnect ${name}` })).toHaveTextContent(/^Reconnect$/);
  expect(screen.getByRole("link", { name: `Settings for ${name}, staging` })).toHaveTextContent(/^Settings$/);
});

test("a row the person may not change says nothing of its requests", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  fake.connections.plant({ name: "Mine", kind: "http_api_key" });
  fake.connections.plant({ name: "Shared", kind: "http_api_key", created_by: "usr_2", share: "read" });
  await renderSignedIn(fake, () => <Connections path="/connections/services" />);
  expect(within(await findRow(/Mine/)).getByText("No requests allowed yet")).toBeVisible();
  expect(within(getRow(/Shared/)).queryByText("No requests allowed yet")).toBeNull();
});

test("the block is in Spanish for a person who reads Spanish", async () => {
  const fake = new FakeApi();
  fake.me.language = "es";
  const { id } = fake.connections.plant({ name: "Facturas", kind: "http_api_key" });
  await i18n.changeLanguage("es");
  await renderSignedIn(fake, () => <ConnectionPage connectionId={id} />);
  expect(await screen.findByRole("heading", { name: "Para qué se puede usar" })).toBeVisible();
  expect(screen.getByText(words.es.connection_limits.empty)).toBeVisible();
});

test.each([
  ["/", null],
  ["/get", null],
  ["/v1/items/a.b~c", null],
  ["get", "path_start"],
  ["https://api.example.test/get", "path_start"],
  ["", "path_start"],
  ["/v1/", "path_form"],
  ["/v1//items", "path_form"],
  ["/v1/{id}", "path_form"],
  ["/v1/%2e", "path_form"],
  ["/v1/../x", "path_form"],
  ["/v1/./x", "path_form"],
  ["/a b", "path_form"],
  [`/${"a".repeat(499)}`, null],
  [`/${"a".repeat(500)}`, "path_form"],
])("the path %j is %j", (path, problem) => expect(pathProblem(path)).toBe(problem));

test("query names are split, unique and bounded", () => {
  expect(queryKeysOf(" page,limit  page ")).toEqual(["limit", "page"]);
  expect(queryKeysProblem([])).toBeNull();
  expect(queryKeysProblem(["a.b-c_1"])).toBeNull();
  expect(queryKeysProblem(["a=b"])).toBe("query_form");
  expect(queryKeysProblem(Array.from({ length: 20 }, (_, i) => `k${i}`))).toBeNull();
  expect(queryKeysProblem(Array.from({ length: 21 }, (_, i) => `k${i}`))).toBe("query_many");
});

test("a service that does not say what the requests are is not said to allow none", () => {
  const row = { kind: "http_api_key", allows_imported_operations: false } as Connection;
  expect(waitsForRequests({ ...row, limits: [] })).toBe(true);
  expect(waitsForRequests(row)).toBe(false);
});
