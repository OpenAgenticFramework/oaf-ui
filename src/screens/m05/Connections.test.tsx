// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import ConnectionPage from "./ConnectionPage";
import { ConnectionSetup } from "./ConnectionSetup";
import Connections from "./Connections";
import { connectionPage, findRow, getRow, openSettings, queryRow, renderConnections } from "./connectionsTesting";
import { i18n } from "../../i18n";
import { expectSharedSwitchRow } from "../../testing/switchRow";

const KEY = "conn-pasted-secret-4b1d";

/** Every response body the client received: "the key came back in nothing" is measured here. */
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

function seed(fake: FakeApi) {
  fake.connections.plant({ name: "Support inbox", kind: "gmail", status: "ok" });
  fake.connections.plant({ name: "Billing API", kind: "http_api_key", status: "needs_attention", secret_hosts: ["billing.example.test"] });
  fake.connections.plant({ name: "Office mail", kind: "imap_smtp" });
  fake.connections.plant({ name: "Team calendar", kind: "google_calendar", status: "ok", created_by: "usr_2", share: "read" });
  fake.connections.plant({ name: "Finance ledger", kind: "http_bearer", status: "ok", created_by: "usr_2", share: "use" });
}

afterEach(() => vi.restoreAllMocks());

test("connection_created_with_key_is_never_shown_again", async () => {
  const fake = new FakeApi();
  const responses = recordResponses(fake);
  const done = vi.fn();
  await renderSignedIn(fake, () => <ConnectionSetup kind="http_api_key" onDone={done} />);
  const user = userEvent.setup();

  await user.clear(await screen.findByLabelText("Name"));
  await user.type(screen.getByLabelText("Name"), "Billing API");
  await user.type(screen.getByLabelText("Address"), "https://billing.example.test");
  await user.type(screen.getByLabelText("API key"), KEY);
  await user.click(screen.getByRole("button", { name: "Save and continue" }));

  // Stored, then offered a test; the field the key was typed into is gone.
  await screen.findByRole("heading", { name: "Test Billing API" });
  expect(fake.connections.storedSecrets.get(fake.connections.connections[0].id)).toEqual({ api_key: KEY });
  expect(screen.queryByLabelText("API key")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Test" }));
  await screen.findByRole("heading", { name: "Billing API is connected" });
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(done).toHaveBeenCalledWith(expect.objectContaining({ name: "Billing API", status: "ok", secret_hosts: ["billing.example.test"] }));

  // The key went out once, in the call that stored it, and came back in nothing.
  const carried = fake.requests.filter((r) => JSON.stringify(r.body ?? null).includes(KEY));
  expect(carried.map((r) => `${r.method} ${r.path}`)).toEqual(["POST /v1/connections"]);
  expect(responses.filter((b) => b.includes(KEY))).toEqual([]);
  expect(document.body.textContent).not.toContain(KEY);
  expect(screen.queryByDisplayValue(KEY)).toBeNull();
});

test("an_email_connection_can_be_set_up_to_only_send", async () => {
  const fake = new FakeApi();
  const done = vi.fn();
  await renderSignedIn(fake, () => <ConnectionSetup kind="imap_smtp" onDone={done} />);
  const user = userEvent.setup();

  const save = await screen.findByRole("button", { name: "Save and continue" });
  expect(screen.getByLabelText("IMAP server")).toBeVisible();
  await user.type(screen.getByLabelText("SMTP server"), "smtp.relay.example.test");
  await user.type(screen.getByLabelText("User name"), "apikey");
  await user.type(screen.getByLabelText("Password"), KEY);
  expect(save).toBeDisabled(); // a mailbox needs its IMAP server

  // The shared switch row, its hint describing it (oaf-ui#466).
  expectSharedSwitchRow(screen.getByRole("switch", { name: "Only send email" }), "Only send email");
  expect(screen.getByRole("switch", { name: "Only send email" })).toHaveAccessibleDescription(/only sends, such as SendGrid/);
  await user.click(screen.getByRole("switch", { name: "Only send email" }));
  expect(screen.queryByLabelText("IMAP server")).toBeNull();
  expect(save).toBeDisabled(); // "apikey" is no address to send from
  await user.type(screen.getByLabelText("Send from"), "news@example.test");
  await user.click(save);

  await screen.findByRole("heading", { name: "Email (IMAP and SMTP) is saved" });
  expect(fake.requests.find((r) => r.method === "POST" && r.path === "/v1/connections")?.body).toMatchObject({
    settings: { smtp_host: "smtp.relay.example.test", sender: "news@example.test" },
  });
  expect(fake.connections.connections[0].settings).toMatchObject({ imap_host: null, sender: "news@example.test" });
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(done).toHaveBeenCalledWith(expect.objectContaining({ kind: "imap_smtp", secret_hosts: ["smtp.relay.example.test"] }));
});

test("an_imap_server_typed_before_only_sending_is_not_sent", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <ConnectionSetup kind="imap_smtp" onDone={() => {}} />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("IMAP server"), "imap.example.test");
  await user.type(screen.getByLabelText("SMTP server"), "smtp.example.test");
  // A user name that is an address needs no sender.
  await user.type(screen.getByLabelText("User name"), "me@example.test");
  await user.type(screen.getByLabelText("Password"), KEY);
  await user.click(screen.getByRole("switch", { name: "Only send email" }));
  await user.click(screen.getByRole("button", { name: "Save and continue" }));
  await screen.findByRole("heading", { name: "Email (IMAP and SMTP) is saved" });
  expect(fake.connections.connections[0].secret_hosts).toEqual(["smtp.example.test"]);
});

test("oauth_popup_completes_and_status_becomes_ok", async () => {
  const fake = new FakeApi();
  fake.connections.plantOAuthApp("google");
  const opened: string[] = [];
  const popup = { closed: false } as Window;
  vi.spyOn(window, "open").mockImplementation((url) => {
    opened.push(String(url));
    return popup;
  });
  await renderSignedIn(fake, () => <ConnectionSetup kind="gmail" onDone={() => {}} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Sign in" }));
  await screen.findByRole("heading", { name: "Finish signing in" });
  // The popup was opened at the address the service answered, through the workspace's own app,
  // and is told to come back to the page that only closes it.
  expect(opened).toEqual([expect.stringMatching(/^https:\/\/consent\.example\.test\/authorize\?state=st_/)]);
  const start = fake.requests.find((r) => r.path.endsWith("/oauth/start"))!;
  expect(start.body).toEqual({ oauth_app: "tenant", redirect_after: `${window.location.origin}/connections/oauth-done` });

  fake.connections.completeOAuth();
  expect(await screen.findByRole("heading", { name: "Gmail is connected" }, { timeout: 5_000 })).toBeVisible();
  expect(fake.connections.connections[0].status).toBe("ok");
});

test.each(["javascript:alert(document.domain)", "data:text/html,<script>alert(1)</script>", "http://consent.example.test/authorize", "not a url"])(
  "an OAuth sign-in address that is not https opens nothing and is not shown as a link: %s",
  async (address) => {
    const fake = new FakeApi();
    fake.connections.plantOAuthApp("google");
    fake.connections.authorizeBase = address;
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    await renderSignedIn(fake, () => <ConnectionSetup kind="gmail" onDone={() => {}} />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Finish signing in" })).toBeNull();
    expect(document.querySelector(`a[href^="${address.slice(0, 8)}"]`)).toBeNull();
  },
);

test("an OAuth sign-in without the workspace's app says so, and opens nothing", async () => {
  const fake = new FakeApi();
  const open = vi.spyOn(window, "open");
  await renderSignedIn(fake, () => <ConnectionSetup kind="gmail" onDone={() => {}} />);
  await userEvent.setup().click(await screen.findByRole("button", { name: "Sign in" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("OAuth app not found.");
  expect(open).not.toHaveBeenCalled();
});

test("needs_attention_badge_and_reconnect", async () => {
  const fake = new FakeApi();
  seed(fake);
  await renderSignedIn(fake, () => <Connections path="/connections/services" />);
  const row = await findRow(/Billing API/);
  expect(within(row).getByText("Needs attention")).toBeVisible();
  // A working row carries no Reconnect.
  expect(within(getRow(/Support inbox/)).queryByRole("button", { name: /Reconnect/ })).toBeNull();
  await userEvent.setup().click(within(row).getByRole("button", { name: "Reconnect Billing API" }));
  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findByRole("heading", { name: "A new key for Billing API" })).toBeVisible();
  // Nothing is filled from the server: the key field starts empty.
  expect(within(dialog).getByLabelText("API key")).toHaveValue("");
});

test("builder_sees_use_but_not_settings_of_shared_connection", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  seed(fake);
  await renderSignedIn(fake, () => <Connections path="/connections/services" />);
  const shared = await findRow(/Team calendar/);
  expect(within(shared).getByText("Shared with you: you can use it")).toBeVisible();
  expect(within(shared).queryByRole("button")).toBeNull();
  expect(within(shared).queryByRole("link")).toBeNull();
  // Their own connection is theirs to change, on its own page.
  // (Its Reconnect is the row's action; its name leads to the same page.)
  expect(within(getRow(/Billing API/)).getByRole("link", { name: "Billing API" })).toHaveAttribute(
    "href",
    `/connections/services/${fake.connections.connections.find((c) => c.name === "Billing API")!.id}`,
  );
  // One shared for use only is never listed: its settings are not theirs to see.
  expect(queryRow(/Finance ledger/)).toBeNull();
});

test("enters_box_switch_hidden_for_builder", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  seed(fake);
  await renderConnections(fake);
  const page = await openSettings(userEvent.setup(), "Office mail");
  await page.findByRole("heading", { name: "Where its key may be sent" });
  expect(page.queryByRole("switch")).toBeNull();
  expect(page.queryByText(/Give the password to the agent's code/)).toBeNull();
});

test("an admin turns enters-the-box on beside the warning, and only for a kind that can", async () => {
  const fake = new FakeApi();
  seed(fake);
  await renderConnections(fake);
  const user = userEvent.setup();
  let page = await openSettings(user, "Office mail");
  const toggle = await page.findByRole("switch", { name: "Give this connection's password to the agent's code" });
  expect(toggle).toHaveAccessibleDescription(/can read it until the run ends/);
  expectSharedSwitchRow(toggle, "Give this connection's password to the agent's code");
  await user.click(toggle);
  await waitFor(() => expect(fake.connections.connections.find((c) => c.name === "Office mail")!.enters_box).toBe(true));
  await user.click(page.getByRole("link", { name: "All connections" }));

  page = await openSettings(user, "Billing API");
  await page.findByRole("heading", { name: "Where its key may be sent" });
  expect(page.queryByRole("switch")).toBeNull();
});

test("the creator changes where the key may be sent, and only that is sent", async () => {
  const fake = new FakeApi();
  fake.me.role = "builder";
  seed(fake);
  await renderConnections(fake);
  const user = userEvent.setup();
  const page = await openSettings(user, "Billing API");
  await user.type(await page.findByLabelText("Add an address"), "api.billing.example.test");
  await user.click(page.getByRole("button", { name: "Add" }));
  await user.click(page.getByRole("button", { name: "Save the addresses" }));
  await page.findByText("The addresses for Billing API are saved.");
  const patch = fake.requests.find((r) => r.method === "PATCH")!;
  expect(patch.body).toEqual({ secret_hosts: ["billing.example.test", "api.billing.example.test"] });
});

test("while the addresses are being saved nothing can be added or removed, and what the service kept is shown", async () => {
  const fake = new FakeApi();
  const { id } = fake.connections.plant({ name: "Billing API", kind: "http_api_key", secret_hosts: ["billing.example.test"] });
  await renderConnections(fake);
  const user = userEvent.setup();
  const dialog = await openSettings(user, "Billing API");
  const address = await dialog.findByLabelText("Add an address");
  await user.type(address, "api.billing.example.test");
  await user.click(dialog.getByRole("button", { name: "Add" }));
  // A second address, typed and not added yet: adding it now would be the list moving under the save.
  await user.type(address, "late.example.test");
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("PATCH", `/v1/connections/${id}`, async (req) => {
    await held;
    // What it kept is not what was sent.
    return fake.answerUnheld({ ...req, body: { secret_hosts: ["billing.example.test"] } });
  });
  await user.click(dialog.getByRole("button", { name: "Save the addresses" }));

  await dialog.findByRole("button", { name: /Saving/ });
  const remove = dialog.getByRole("button", { name: "Remove api.billing.example.test" });
  await waitFor(() => expect(remove).toBeDisabled());
  expect(dialog.getByRole("button", { name: "Remove billing.example.test" })).toBeDisabled();
  expect(dialog.getByRole("button", { name: "Add" })).toBeDisabled();
  // The Save pressed is busy (focus stays on it), not disabled.
  const saving = dialog.getByRole("button", { name: /Saving/ });
  expect(saving).toHaveAttribute("aria-busy", "true");
  expect(saving).toHaveAttribute("aria-disabled", "true");
  expect(address).toBeDisabled();
  await user.click(remove);
  expect(dialog.getByText("api.billing.example.test")).toBeVisible();
  expect(dialog.queryByText("late.example.test")).toBeNull();

  release();
  await dialog.findByText("The addresses for Billing API are saved.");
  await waitFor(() => expect(dialog.queryByText("api.billing.example.test")).toBeNull());
  expect(dialog.getByText("billing.example.test")).toBeVisible();
  expect(dialog.getByRole("button", { name: "Remove billing.example.test" })).toBeEnabled();
  // Typed and not sent: still there, for the person to add.
  expect(address).toHaveValue("late.example.test");
});

test("addresses the service refuses stay on screen, not saved", async () => {
  const fake = new FakeApi();
  const { id } = fake.connections.plant({ name: "Billing API", kind: "http_api_key", secret_hosts: ["billing.example.test"] });
  fake.on("PATCH", `/v1/connections/${id}`, () =>
    new Response(JSON.stringify({ error: { code: "connection.hosts_admin_only", message: "m", message_key: "errors.connection.hosts_admin_only", details: {}, request_id: "req_1" } }), {
      status: 403,
      headers: { "content-type": "application/json" },
    }),
  );
  await renderConnections(fake);
  const user = userEvent.setup();
  const dialog = await openSettings(user, "Billing API");
  await user.type(await dialog.findByLabelText("Add an address"), "api.billing.example.test");
  await user.click(dialog.getByRole("button", { name: "Add" }));
  await user.click(dialog.getByRole("button", { name: "Save the addresses" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Only the connection's creator or a workspace admin can change");
  expect(dialog.getByText("api.billing.example.test")).toBeVisible();
  expect(dialog.getByRole("button", { name: "Save the addresses" })).toBeEnabled();
});

test("an MCP server's tools are write_act unless named as only reading", async () => {
  const fake = new FakeApi();
  fake.connections.mcpTools.set("https://mcp.example.test/mcp", ["search_docs", "create_ticket"]);
  await renderSignedIn(fake, () => <Connections path="/connections/mcp" />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Add an MCP server" }));
  const dialog = await screen.findByRole("dialog");
  await user.type(await within(dialog).findByLabelText("Name"), "Docs");
  await user.clear(within(dialog).getByLabelText("Address"));
  await user.type(within(dialog).getByLabelText("Address"), "https://mcp.example.test/mcp");
  await user.type(within(dialog).getByLabelText("Tools that only read"), "search_docs");
  await user.click(within(dialog).getByRole("button", { name: "Add and import" }));

  const tools = await screen.findByRole("list", { name: "Tools from Docs" });
  await within(tools).findByText("search_docs");
  expect(within(tools).getByText("search_docs").parentElement).toHaveTextContent("Only reads");
  expect(within(tools).getByText("create_ticket").parentElement).toHaveTextContent("Asks first");
  expect(fake.requests.find((r) => r.method === "POST" && r.path === "/v1/mcp-servers")!.body).toMatchObject({ read_tools: ["search_docs"] });
});

test("the section links are one row that scrolls sideways on a phone, as Settings' are (oaf-ui#165)", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Connections path="/connections/extensions" />);
  const nav = await screen.findByRole("navigation", { name: "Connections sections" });
  const list = nav.querySelector("ul")!;
  expect(list).toHaveAttribute("data-overflow", "scroll");
  expect(list).toHaveClass("overflow-x-auto");
  expect(list).not.toHaveClass("flex-wrap");
  for (const link of within(list).getAllByRole("link")) expect(link).toHaveClass("whitespace-nowrap");
  expect(within(list).getByRole("link", { name: "Extensions" })).toHaveAttribute("aria-current", "page");
});

test.each(["/connections/nope", "/connections/services/a/b", "/connections/mcp/"])("an address under Connections that names no section shows the not-found page, not AI providers: %s", async (path) => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Connections path={path} />);
  expect(await screen.findByRole("heading", { name: "We can't find this page" })).toBeVisible();
  expect(screen.getByTestId("not-found")).toHaveTextContent(path);
  expect(screen.queryByRole("navigation", { name: "Connections sections" })).toBeNull();
  expect(screen.queryByRole("heading", { level: 1, name: "Connections" })).toBeNull();
});

test("a known section the role may not open keeps the fallback: OAuth apps for a builder open AI providers", async () => {
  const builder = new FakeApi();
  builder.me.role = "builder";
  await renderSignedIn(builder, () => <Connections path="/connections/oauth-apps" />);
  expect(await screen.findByRole("heading", { level: 1, name: "Connections" })).toBeVisible();
  expect(screen.queryByTestId("not-found")).toBeNull();
});

test("OAuth apps are offered to an admin only, and the client secret never comes back", async () => {
  const builder = new FakeApi();
  builder.me.role = "builder";
  const view = await renderSignedIn(builder, () => <Connections path="/connections/services" />);
  await screen.findByRole("heading", { name: "Services" });
  expect(screen.queryByRole("link", { name: "OAuth apps" })).toBeNull();
  view.unmount();

  const fake = new FakeApi();
  const responses = recordResponses(fake);
  await renderSignedIn(fake, () => <Connections path="/connections/oauth-apps" />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Add an OAuth app" }));
  const dialog = await screen.findByRole("dialog");
  await user.type(within(dialog).getByLabelText("Client id"), "acme.apps.googleusercontent.com");
  await user.type(within(dialog).getByLabelText("Client secret"), KEY);
  await user.click(within(dialog).getByRole("button", { name: "Save the app" }));
  await screen.findByText("The Google app is saved.");
  expect(responses.filter((b) => b.includes(KEY))).toEqual([]);
  expect(document.body.textContent).not.toContain(KEY);
});

describe("each section's list (oaf-ui#132, mockup V4)", () => {
  test("an empty section offers its Add once, in the empty state, and not above it", async () => {
    await renderSignedIn(new FakeApi(), () => <Connections path="/connections/mcp" />);
    expect(await screen.findByText("No MCP servers yet")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Add an MCP server" })).toHaveLength(1);
  });

  test("an MCP server is removed only once the confirm says so", async () => {
    const fake = new FakeApi();
    fake.connections.mcpTools.set("https://mcp.example.test/mcp", ["search_docs"]);
    await renderSignedIn(fake, () => <Connections path="/connections/mcp" />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add an MCP server" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(await within(dialog).findByLabelText("Name"), "Docs");
    await user.clear(within(dialog).getByLabelText("Address"));
    await user.type(within(dialog).getByLabelText("Address"), "https://mcp.example.test/mcp");
    await user.click(within(dialog).getByRole("button", { name: "Add and import" }));

    // Its row: the address as a host and how many tools it brought; the one Add is above the list.
    const list = await screen.findByRole("list", { name: "MCP servers" });
    expect(await within(list).findByText("mcp.example.test · 1 tool")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Add an MCP server" })).toHaveLength(1);

    await user.click(within(list).getByRole("button", { name: "Actions for Docs" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove…" }));
    const confirm = await screen.findByRole("dialog", { name: "Remove Docs?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fake.requests.filter((r) => r.method === "DELETE")).toEqual([]);

    await user.click(within(list).getByRole("button", { name: "Actions for Docs" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove…" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Remove Docs?" })).getByRole("button", { name: "Remove this server" }));
    expect(await screen.findByText("Docs is removed.")).toBeVisible();
    expect(fake.requests.filter((r) => r.method === "DELETE")).toHaveLength(1);
  });

  test("an OAuth app's row names what it signs in to, not its client id, and Remove asks first", async () => {
    const fake = new FakeApi();
    fake.connections.plantOAuthApp("google");
    await renderSignedIn(fake, () => <Connections path="/connections/oauth-apps" />);
    const list = await screen.findByRole("list", { name: "OAuth apps" });
    expect(within(list).getByText("Google app")).toBeVisible();
    expect(within(list).getByText("Signs in to Gmail and Google Calendar")).toBeVisible();
    const clientId = fake.connections.oauthApps[0].client_id;
    expect(list).not.toHaveTextContent(clientId);

    const user = userEvent.setup();
    await user.click(within(list).getByRole("button", { name: "Actions for Google" }));
    await user.click(await screen.findByRole("menuitem", { name: "Remove…" }));
    const confirm = await screen.findByRole("dialog", { name: "Remove the Google app?" });
    await user.click(within(confirm).getByRole("button", { name: "Remove this app" }));
    expect(await screen.findByText("The Google app is removed.")).toBeVisible();
    expect(fake.requests.filter((r) => r.method === "DELETE")).toHaveLength(1);
  });
});

test.each([
  [{ reason: "rejected" }, "The service refused the key or password. Check it and try again."],
  [{ reason: "unreachable" }, "The service did not answer, or its address is not allowed. Check the address, then try again."],
  [{ reason: "words the service chose" }, null],
  [{}, null],
])("a failed connection test says why, from a known reason only (OpenAgenticFramework#704): %j", async (details, said) => {
  const fake = new FakeApi();
  const { id } = fake.connections.plant({ name: "Billing API", kind: "http_api_key", secret_hosts: ["billing.example.test"] });
  fake.on("POST", `/v1/connections/${id}/test`, () =>
    new Response(JSON.stringify({ error: { code: "connection.test_failed", message: "m", message_key: "errors.connection.test_failed", details, request_id: "req_1" } }), {
      status: 422,
      headers: { "content-type": "application/json" },
    }),
  );
  await renderConnections(fake);
  const user = userEvent.setup();
  await openSettings(user, "Billing API");
  await user.click(await screen.findByRole("button", { name: "Test" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("The connection test failed.");
  if (said) expect(alert).toHaveTextContent(said);
  else expect(alert).not.toHaveTextContent("words the service chose");
});

/** Sets up a generic Web API connection to `address` and presses Test, as a person does. */
async function setUpAndTest(kind: "http_api_key" | "http_bearer" | "http_basic", address: string, secret: string) {
  const fake = new FakeApi();
  const done = vi.fn();
  await renderSignedIn(fake, () => <ConnectionSetup kind={kind} onDone={done} />);
  const user = userEvent.setup();
  await user.clear(await screen.findByLabelText("Name"));
  await user.type(screen.getByLabelText("Name"), "Router");
  await user.type(screen.getByLabelText("Address"), address);
  if (kind === "http_basic") {
    await user.type(screen.getByLabelText("User name"), "router-user");
    await user.type(screen.getByLabelText("Password"), secret);
  } else {
    await user.type(screen.getByLabelText(kind === "http_api_key" ? "API key" : "Token"), secret);
  }
  await user.click(screen.getByRole("button", { name: "Save and continue" }));
  await user.click(await screen.findByRole("button", { name: "Test" }));
  return { fake, done, user };
}

test.each(["http_api_key", "http_bearer"] as const)(
  "a test the key made no difference to never says Working, and says what to do (OpenAgenticFramework#757): %s",
  async (kind) => {
    const { fake, done, user } = await setUpAndTest(kind, "https://public.example.test", "sk-deliberately-wrong-000");

    expect(await screen.findByRole("heading", { name: "Router answered, but its key was not checked" })).toBeVisible();
    expect(screen.getByText("Key not checked")).toBeVisible();
    expect(screen.queryByText("Working")).toBeNull();
    expect(
      screen.getByText(
        "Reached the service; the key was not checked. The test asked an address that answers without a key, so it cannot tell a right key from a wrong one. The test asks the first GET request in the list of requests this connection may make: make that one a request that needs the key, then test again.",
      ),
    ).toBeVisible();
    expect(fake.connections.connections[0].status).toBe("untested");

    // Doing what it says: a GET that needs the key, saved, then tested again, refuses the wrong key.
    await user.type(screen.getByLabelText("Path"), "/api/v1/key");
    await user.click(screen.getByRole("button", { name: "Add this request" }));
    await user.click(screen.getByRole("button", { name: "Save the requests" }));
    await screen.findByText("The requests Router may make are saved.");
    await user.click(screen.getByRole("button", { name: "Test again" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The service refused the key or password. Check it and try again.");
    expect(fake.connections.connections[0].status).toBe("needs_attention");
    expect(done).not.toHaveBeenCalled();
  },
);

test("a basic-auth test the password made no difference to says so, and offers no test again (OpenAgenticFramework#757)", async () => {
  await setUpAndTest("http_basic", "https://public.example.test", "deliberately-wrong");
  expect(await screen.findByRole("heading", { name: "Router answered, but its key was not checked" })).toBeVisible();
  expect(
    screen.getByText(
      "Reached the service; the password was not checked. Its address answers without one, so this test cannot tell a right password from a wrong one. Add the connection again with the address of a page that needs the password.",
    ),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Test again" })).toBeNull();
});

test("the control: an address that needs the key still reads Working (OpenAgenticFramework#757)", async () => {
  await setUpAndTest("http_bearer", "https://billing.example.test", "a-right-key");
  expect(await screen.findByRole("heading", { name: "Router is connected" })).toBeVisible();
  expect(screen.getByText("Working")).toBeVisible();
  expect(screen.queryByText("Key not checked")).toBeNull();
});

test("a connection's own Test that the service refuses says so in the danger look, as an alert (F-059)", async () => {
  const fake = new FakeApi();
  const { id } = fake.connections.plant({ name: "Router", kind: "http_bearer", status: "ok" });
  fake.connections.failingTests.set(id, "rejected");
  await renderConnections(fake);
  const user = userEvent.setup();
  await openSettings(user, "Router");
  await user.click(await screen.findByRole("button", { name: "Test" }));
  const failed = await screen.findByText("Router did not accept its stored key.");
  expect(failed.closest("[data-result]")).toHaveAttribute("role", "alert");
  expect(failed.closest("[data-result]")).toHaveAttribute("data-result", "danger");
});

test("a connection's own Test says when the key was not checked (OpenAgenticFramework#757)", async () => {
  const fake = new FakeApi();
  fake.connections.plant({ name: "Router", kind: "http_bearer", status: "ok", settings: { repository: null, base_url: "https://public.example.test" }, secret_hosts: ["public.example.test"] });
  fake.connections.storedSecrets.set(fake.connections.connections[0].id, { token: "sk-deliberately-wrong-000" });
  await renderConnections(fake);
  const user = userEvent.setup();
  await openSettings(user, "Router");
  await user.click(await screen.findByRole("button", { name: "Test" }));
  expect(
    await screen.findByText(
      "Router answered, but its key was not checked: the test address answers without a key. The test asks the first GET request in the list of requests it may make: make that one a request that needs the key, then test again.",
    ),
  ).toBeVisible();
  expect(screen.queryByText("Router did not accept its stored key.")).toBeNull();
  // A warning, not a success and not a failure (feedback states, F-059): the triangle and the polite status.
  const said = screen.getByText(/Router answered, but its key was not checked/).closest("[data-result]");
  expect(said).toHaveAttribute("data-result", "warning");
  expect(said).toHaveAttribute("role", "status");
  // The "Working" from an earlier test does not stand beside it.
  await waitFor(() => expect(screen.queryByText("Working")).toBeNull());
  expect(fake.connections.connections[0].status).toBe("untested");
});

test("a new key for a connection whose requests are set offers no Test again, since they are not edited there (OpenAgenticFramework#757)", async () => {
  const fake = new FakeApi();
  const planted = fake.connections.plant({
    name: "Router",
    kind: "http_bearer",
    status: "ok",
    settings: { repository: null, base_url: "https://public.example.test" },
    secret_hosts: ["public.example.test"],
    limits: [{ method: "GET", path: "/", query_keys: [] }],
  });
  await renderSignedIn(fake, () => <ConnectionSetup kind="http_bearer" connection={planted} onDone={vi.fn()} />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Token"), "sk-deliberately-wrong-000");
  await user.click(screen.getByRole("button", { name: "Save the new key" }));
  await user.click(await screen.findByRole("button", { name: "Test" }));
  expect(await screen.findByRole("heading", { name: "Router answered, but its key was not checked" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Test again" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "What it may be used for" })).toBeNull();
});

test.each([
  ["serpapi", "SerpApi (Google search)", "https://serpapi.com/manage-api-key"],
  ["yt2txt", "yt2txt (YouTube transcripts)", "https://yt2txt.com"],
])("%s_asks_only_for_its_key_and_says_where_to_get_one", async (kind, name, page) => {
  const fake = new FakeApi();
  const done = vi.fn();
  await renderSignedIn(fake, () => <ConnectionSetup kind={kind} onDone={done} />);
  const user = userEvent.setup();

  expect(await screen.findByLabelText("Name")).toHaveValue(name);
  expect(screen.queryByLabelText("Address")).toBeNull();
  expect(screen.getByRole("link", { name: `Get a key from ${name}` })).toHaveAttribute("href", page);
  await user.type(screen.getByLabelText("API key"), KEY);
  await user.click(screen.getByRole("button", { name: "Save and continue" }));
  await user.click(await screen.findByRole("button", { name: "Test" }));
  await screen.findByRole("heading", { name: `${name} is connected` });
  expect(fake.connections.storedSecrets.get(fake.connections.connections[0].id)).toEqual({ api_key: KEY });
});

test("a_generic_web_api_shows_no_key_page", async () => {
  await renderSignedIn(new FakeApi(), () => <ConnectionSetup kind="http_api_key" onDone={vi.fn()} />);
  await screen.findByLabelText("API key");
  expect(screen.queryByRole("link", { name: /Get a key/ })).toBeNull();
});

test.each([
  ["imap_smtp", false],
  ["github_token", true],
])("a saved %s connection offers its test: %s", async (kind, offered) => {
  const fake = new FakeApi();
  const { id } = fake.connections.plant({ name: "Planted", kind });
  await renderSignedIn(fake, () => <ConnectionPage connectionId={id} />);
  expect(await screen.findByRole("button", { name: "Replace the key" })).toBeVisible();
  expect(screen.queryAllByRole("button", { name: "Test" })).toHaveLength(offered ? 1 : 0);
  expect(screen.queryAllByText("An email account cannot be tested here. The first message it sends will show whether it works.")).toHaveLength(offered ? 0 : 1);
});

describe("a connection's own page (oaf-ui#103)", () => {
  test("its address opens a page, not a modal: its own heading and title, and a link back to the list", async () => {
    const fake = new FakeApi();
    seed(fake);
    const billing = fake.connections.connections.find((c) => c.name === "Billing API")!;
    await renderConnections(fake, `/connections/services/${billing.id}`);
    const page = await connectionPage("Billing API");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(document.title).toBe("Billing API - OpenAgenticFramework");
    expect(page.getByText("Web API (API key)")).toBeVisible();
    for (const block of ["About this connection", "Where its key may be sent", "What it may be used for", "Who may use this", "Remove"]) {
      expect(page.getByRole("region", { name: block })).toBeVisible();
    }
    const back = page.getByRole("link", { name: "All connections" });
    expect(back).toHaveAttribute("href", "/connections/services");
    await userEvent.setup().click(back);
    expect(await screen.findByRole("heading", { level: 1, name: "Connections" })).toBeVisible();
    expect(window.location.pathname).toBe("/connections/services");
  });

  test("Settings on a row leads to the page, and the browser's Back returns to the list", async () => {
    const fake = new FakeApi();
    seed(fake);
    await renderConnections(fake);
    await userEvent.setup().click(await screen.findByRole("link", { name: "Settings for Office mail" }));
    await connectionPage("Office mail");
    expect(window.location.pathname).toMatch(/^\/connections\/services\/.+/);
    window.history.back();
    expect(await findRow(/Office mail/)).toBeVisible();
  });

  test("Remove asks first; confirmed, it goes, and the list says so without it", async () => {
    const fake = new FakeApi();
    seed(fake);
    await renderConnections(fake);
    const user = userEvent.setup();
    const page = await openSettings(user, "Billing API");
    await user.click(page.getByRole("button", { name: "Remove this connection" }));
    let confirm = await screen.findByRole("dialog", { name: "Remove Billing API?" });
    expect(confirm).toHaveAccessibleDescription("Its stored key is destroyed. Agents and workflows that use it stop working.");
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(fake.requests.filter((r) => r.method === "DELETE")).toEqual([]);

    await user.click(page.getByRole("button", { name: "Remove this connection" }));
    confirm = await screen.findByRole("dialog", { name: "Remove Billing API?" });
    await user.click(within(confirm).getByRole("button", { name: "Remove it" }));
    const removed = await screen.findByText("Billing API is removed.");
    expect(removed).toBeVisible();
    // A success toast, not the neutral grey one (F-069).
    expect(removed.closest("[data-tone]")).toHaveAttribute("data-tone", "success");
    expect(await screen.findByRole("heading", { level: 1, name: "Connections" })).toBeVisible();
    expect(window.location.pathname).toBe("/connections/services");
    await waitFor(() => expect(queryRow(/Billing API/)).toBeNull());
    expect(fake.connections.connections.some((c) => c.name === "Billing API")).toBe(false);
    // The removed connection was not asked for again on the way out (the confirm reads what uses it
    // as it opens, before the removal, never after it).
    const removal = fake.requests.findIndex((r) => r.method === "DELETE");
    const id = fake.requests[removal].path;
    expect(fake.requests.slice(removal + 1).filter((r) => r.method === "GET" && r.path === id)).toEqual([]);
  });

  test("a refused removal is said in the confirmation, which stays open", async () => {
    const fake = new FakeApi();
    const { id } = fake.connections.plant({ name: "Billing API", kind: "http_api_key" });
    fake.failNext("DELETE", `/v1/connections/${id}`, 403, "auth.forbidden");
    await renderConnections(fake, `/connections/services/${id}`);
    const user = userEvent.setup();
    const page = await connectionPage("Billing API");
    await user.click(page.getByRole("button", { name: "Remove this connection" }));
    const confirm = await screen.findByRole("dialog", { name: "Remove Billing API?" });
    await user.click(within(confirm).getByRole("button", { name: "Remove it" }));
    expect(await within(confirm).findByRole("alert")).toBeVisible();
    expect(window.location.pathname).toBe(`/connections/services/${id}`);
  });

  test("a new key is typed in a short dialog over the page, and the page stays", async () => {
    const fake = new FakeApi();
    seed(fake);
    const billing = fake.connections.connections.find((c) => c.name === "Billing API")!;
    await renderConnections(fake, `/connections/services/${billing.id}`);
    const user = userEvent.setup();
    const page = await connectionPage("Billing API");
    // Needing attention, a new key is the one primary action.
    await user.click(page.getByRole("button", { name: "Replace the key" }));
    const dialog = await screen.findByRole("dialog", { name: "Replace the key: Billing API" });
    await user.type(await within(dialog).findByLabelText("API key"), KEY);
    await user.click(within(dialog).getByRole("button", { name: "Save the new key" }));
    await user.click(await within(dialog).findByRole("button", { name: "Test" }));
    await user.click(await within(dialog).findByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await page.findAllByText("Working")).not.toHaveLength(0);
    expect(screen.getByRole("heading", { level: 1, name: "Billing API" })).toBeVisible();
    expect(document.body.textContent).not.toContain(KEY);
  });

  test("a builder sees a connection shared with them, and none of its controls", async () => {
    const fake = new FakeApi();
    fake.me.role = "builder";
    seed(fake);
    const shared = fake.connections.connections.find((c) => c.name === "Team calendar")!;
    await renderConnections(fake, `/connections/services/${shared.id}`);
    const page = await connectionPage("Team calendar");
    expect(page.getByRole("region", { name: "Who may use this" })).toBeVisible();
    expect(page.queryByRole("button", { name: /Remove|Replace|Reconnect|Test/ })).toBeNull();
    expect(page.queryByRole("region", { name: "Where its key may be sent" })).toBeNull();
  });

  test.each([
    ["an id nobody has", "/connections/services/con_missing"],
    ["an address that does not decode", "/connections/services/%E0%A4%A"],
  ])("%s says so, with the way back", async (_, path) => {
    await renderConnections(new FakeApi(), path);
    expect(await screen.findByRole("heading", { level: 1, name: "Connection not found" })).toBeVisible();
    // The blocked look (feedback states): the tile, the word "Can't open", and Copy link beside the way back.
    const page = screen.getByTestId("connection-not-found");
    expect(page).toHaveTextContent("Can't open");
    expect(screen.getByRole("button", { name: "Copy link" })).toBeVisible();
    expect(screen.getByRole("link", { name: "All connections" })).toHaveAttribute("href", "/connections/services");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("the page is in Spanish for a person who reads Spanish", async () => {
    const fake = new FakeApi();
    fake.me.language = "es";
    const { id } = fake.connections.plant({ name: "Facturas", kind: "http_api_key" });
    await i18n.changeLanguage("es");
    try {
      await renderConnections(fake, `/connections/services/${id}`);
      const page = await connectionPage("Facturas");
      expect(page.getByRole("link", { name: "Todas las conexiones" })).toBeVisible();
      expect(page.getByRole("region", { name: "Sobre esta conexión" })).toBeVisible();
    } finally {
      await i18n.changeLanguage("en");
    }
  });
});

test("an MCP server still importing its tools is in the activity tone, and the list reads again until it is done (F-009)", async () => {
  const fake = new FakeApi();
  const now = new Date().toISOString();
  fake.connections.mcpServers.push({
    id: "mcps_9001",
    name: "Docs",
    url: "https://mcp.example.test/mcp",
    connection_id: null,
    status: "importing",
    read_tools: [],
    current_snapshot_id: "snap_9001",
    tool_count: 0,
    created_by: "usr_1",
    created_at: now,
    updated_at: now,
  });
  await renderSignedIn(fake, () => <Connections path="/connections/mcp" />);
  const badge = await screen.findByText("Importing");
  expect(badge.closest("[data-tone]")).toHaveAttribute("data-tone", "activity");
  fake.connections.mcpServers[0].status = "ok";
  await waitFor(() => expect(screen.queryByText("Importing")).toBeNull(), { timeout: 5000 });
}, 10_000);
