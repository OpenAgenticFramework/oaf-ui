// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi, type FakeMe } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import ApiKeys, { grantableRoles } from "./ApiKeys";
import Settings from "./Settings";

const DAY = 24 * 60 * 60_000;

function fakeAs(role: FakeMe["role"], language: "en" | "es" = "en"): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role, language };
  return fake;
}

async function choose(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole("combobox", { name }));
  await user.click(await screen.findByRole("option", { name: option }));
}

function keyRows() {
  return within(screen.getByRole("table", { name: "API keys in this workspace" })).getAllByRole("row").slice(1);
}

test("a key is made with a name, a role and an expiry, and its value is shown once", async () => {
  const fake = fakeAs("admin");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <ApiKeys />);

  expect(await screen.findByText("No API keys yet")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "New key" }));
  // The lowest role to start with, and only the roles up to the person's own.
  expect(await screen.findByRole("combobox", { name: "Role" })).toHaveTextContent("Viewer");
  await user.click(screen.getByRole("combobox", { name: "Role" }));
  const offered = (await screen.findAllByRole("option")).map((o) => o.textContent);
  expect(offered).toEqual(["Admin", "Builder", "Operator", "Viewer"]);
  await user.click(screen.getByRole("option", { name: "Builder" }));
  // Create key without a name says what is missing beside the field and sends nothing.
  await user.click(screen.getByRole("button", { name: "Create key" }));
  expect(await screen.findByText("Give the key a name.")).toBeVisible();
  expect(fake.requestsTo("/v1/api-keys", "POST")).toEqual([]);
  await user.type(screen.getByLabelText("Name"), "Nightly export");
  expect(screen.queryByText("Give the key a name.")).toBeNull();
  await choose(user, "Expires", "In 30 days");
  const before = Date.now();
  await user.click(screen.getByRole("button", { name: "Create key" }));

  const value = await screen.findByTestId("api-key-value");
  const posts = fake.requestsTo("/v1/api-keys", "POST");
  expect(posts).toHaveLength(1);
  const body = posts[0].body as { name: string; role: string; expires_at: string };
  expect(body.name).toBe("Nightly export");
  expect(body.role).toBe("builder");
  const life = Date.parse(body.expires_at) - before;
  expect(life).toBeGreaterThan(29.9 * DAY);
  expect(life).toBeLessThan(30.1 * DAY);
  // The value the service answered with, once, with the warning that says so.
  const issued = fake.apiKeys.issuedValues.get(fake.apiKeys.keys[0].api_key_id);
  expect(value).toHaveValue(issued);
  expect(screen.getByText("Copy this key now. It is shown only once.")).toBeVisible();
  await waitFor(() => expect(keyRows()).toHaveLength(1));
  expect(keyRows()[0]).toHaveTextContent("Nightly export");
  expect(keyRows()[0]).toHaveTextContent("Builder");
  expect(keyRows()[0]).toHaveTextContent("Never");

  // Closed, it is gone from the page, and no read ever carried it.
  await user.click(screen.getByRole("button", { name: "I've saved it" }));
  expect(screen.queryByTestId("api-key-value")).toBeNull();
  expect(document.body.textContent).not.toContain(issued);
});

test("a key's state is a word: active, expiring soon, expired, revoked; the live ones come first and only they have actions", async () => {
  const fake = fakeAs("owner");
  const now = Date.now();
  fake.apiKeys.plant({ name: "Old Zapier", role: "operator", expires_at: new Date(now - DAY).toISOString() });
  fake.apiKeys.plant({ name: "Ana's test", role: "builder", revoked: true });
  fake.apiKeys.plant({ name: "CI deploy", role: "admin", expires_at: new Date(now + 9.5 * DAY).toISOString(), last_used_at: new Date(now - DAY).toISOString() });
  fake.apiKeys.plant({ name: "Support dashboard", role: "viewer" });
  await renderSignedIn(fake, () => <ApiKeys />);

  await waitFor(() => expect(keyRows()).toHaveLength(4));
  const rows = keyRows();
  const live = rows.slice(0, 2).map((r) => r.textContent);
  expect(live).toEqual(expect.arrayContaining([expect.stringContaining("Support dashboard"), expect.stringContaining("CI deploy")]));
  const ci = rows.find((r) => r.textContent?.includes("CI deploy"))!;
  const support = rows.find((r) => r.textContent?.includes("Support dashboard"))!;
  expect(within(support).getByText("Active")).toBeVisible();
  expect(within(ci).getByText("Expires in 9 days")).toBeVisible();
  const rest = rows.slice(2).map((r) => r.textContent);
  expect(rest).toEqual(expect.arrayContaining([expect.stringContaining("Expired"), expect.stringContaining("Revoked")]));
  for (const row of rows.slice(0, 2)) expect(within(row).getAllByRole("button")).toHaveLength(2);
  for (const row of rows.slice(2)) expect(within(row).queryAllByRole("button")).toHaveLength(0);
});

test("revoke asks first, Cancel changes nothing, and Revoke key revokes it", async () => {
  const fake = fakeAs("admin");
  fake.apiKeys.plant({ name: "CI deploy", role: "builder" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <ApiKeys />);

  await user.click(await screen.findByRole("button", { name: "Revoke CI deploy" }));
  let dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("Revoke “CI deploy”?");
  expect(dialog).toHaveTextContent("This cannot be undone.");
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(fake.requestsTo(`/v1/api-keys/${fake.apiKeys.keys[0].api_key_id}/revocation`)).toEqual([]);

  await user.click(screen.getByRole("button", { name: "Revoke CI deploy" }));
  dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Revoke key" }));
  await waitFor(() => expect(within(keyRows()[0]).getByText("Revoked")).toBeVisible());
  expect(fake.apiKeys.keys[0].revoked).toBe(true);
  expect(within(keyRows()[0]).queryAllByRole("button")).toHaveLength(0);
});

test("replace makes a new key with the same name and role, keeps the old one until Revoke the old one", async () => {
  const fake = fakeAs("admin");
  const old = fake.apiKeys.plant({ name: "CI deploy", role: "operator" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <ApiKeys />);

  await user.click(await screen.findByRole("button", { name: "Replace CI deploy" }));
  expect(await screen.findByTestId("api-key-value")).toBeVisible();
  const posts = fake.requestsTo("/v1/api-keys", "POST");
  expect(posts).toHaveLength(1);
  expect(posts[0].body).toMatchObject({ name: "CI deploy", role: "operator" });
  // No rotation call: a session cannot rotate a key.
  expect(fake.requestsTo("/v1/api-keys/current/rotation")).toEqual([]);
  expect(screen.getByText(/The old key keeps working until you revoke it/)).toBeVisible();
  expect(old.revoked).toBe(false);
  await waitFor(() => expect(keyRows()).toHaveLength(2));

  await user.click(screen.getByRole("button", { name: "Revoke the old one" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("Revoke “CI deploy”?");
  await user.click(within(dialog).getByRole("button", { name: "Revoke key" }));
  await waitFor(() => expect(old.revoked).toBe(true));
  // The new value stays on screen until it is closed; the notice now says the old key is gone.
  expect(await screen.findByText("The old key is revoked.")).toBeVisible();
  expect(screen.getByTestId("api-key-value")).toBeVisible();
  expect(screen.getByRole("button", { name: "I've saved it" })).toBeVisible();
});

test("a refusal from the service is shown by its key", async () => {
  const fake = fakeAs("admin");
  fake.apiKeys.plant({ name: "CI deploy", role: "builder" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <ApiKeys />);

  // The person's role changed since the page was read: the service refuses, and says why.
  await screen.findByRole("button", { name: "Replace CI deploy" });
  fake.me = { ...fake.me, role: "builder" };
  await user.click(screen.getByRole("button", { name: "Replace CI deploy" }));
  expect(await screen.findByText("You do not have permission to do this.")).toBeVisible();
  expect(screen.queryByTestId("api-key-value")).toBeNull();
});

test("Replace is offered only on keys whose role the person may give; Revoke on every live key (review-424 P2-2)", async () => {
  const fake = fakeAs("admin");
  fake.apiKeys.plant({ name: "Owner key", role: "owner" });
  fake.apiKeys.plant({ name: "Admin key", role: "admin" });
  await renderSignedIn(fake, () => <ApiKeys />);

  expect(await screen.findByRole("button", { name: "Revoke Owner key" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Replace Owner key" })).toBeNull();
  expect(screen.getByRole("button", { name: "Replace Admin key" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Revoke Admin key" })).toBeVisible();
});

test("the focus goes back to Revoke after Cancel, to the heading after a revoke, to I've saved it after Revoke the old one (review-424 P2-1)", async () => {
  const fake = fakeAs("admin");
  fake.apiKeys.plant({ name: "Nightly export", role: "builder" });
  fake.apiKeys.plant({ name: "CI deploy", role: "operator" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <ApiKeys />);

  const revoke = await screen.findByRole("button", { name: "Revoke Nightly export" });
  revoke.focus();
  await user.keyboard("{Enter}");
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Revoke Nightly export" })).toHaveFocus());

  await user.keyboard("{Enter}");
  // The person chose to revoke: the confirm is the normal primary, not red (oaf-ui#437, HIG `alerts.md`).
  const confirmRevoke = within(await screen.findByRole("dialog")).getByRole("button", { name: "Revoke key" });
  expect(confirmRevoke).toHaveClass("bg-accent");
  expect(confirmRevoke).not.toHaveClass("bg-danger");
  await user.click(confirmRevoke);
  // Its button left with the key: the section's heading has the focus, never the body.
  await waitFor(() => expect(screen.getByRole("heading", { name: "API keys" })).toHaveFocus());

  await user.click(screen.getByRole("button", { name: "Replace CI deploy" }));
  await user.click(await screen.findByRole("button", { name: "Revoke the old one" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Revoke key" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "I've saved it" })).toHaveFocus());

  // Closing the notice leaves the focus on the heading.
  await user.click(screen.getByRole("button", { name: "I've saved it" }));
  await waitFor(() => expect(screen.getByRole("heading", { name: "API keys" })).toHaveFocus());
});

test("a value shown once is brought into view and its field takes the focus (review-424 P2-3)", async () => {
  const scrolled: Element[] = [];
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  try {
    const fake = fakeAs("admin");
    fake.apiKeys.plant({ name: "CI deploy", role: "builder" });
    const user = userEvent.setup();
    await renderSignedIn(fake, () => <ApiKeys />);

    await user.click(await screen.findByRole("button", { name: "Replace CI deploy" }));
    const value = await screen.findByTestId("api-key-value");
    await waitFor(() => expect(value).toHaveFocus());
    expect(scrolled.some((el) => el.contains(value))).toBe(true);
  } finally {
    Element.prototype.scrollIntoView = original;
  }
});

test("Settings offers API keys to admins and owners only; anybody else's address opens General and reads nothing", async () => {
  const admin = await renderSignedIn(fakeAs("admin"), () => <Settings path="/settings" />);
  const sections = await screen.findByRole("navigation", { name: "Settings sections" });
  const link = within(sections).getByRole("link", { name: "API keys" });
  expect(link).toHaveAttribute("href", "/settings/api-keys");
  // After Notifications, before Security (the user's answer to the mockup's question).
  const names = within(sections).getAllByRole("link").map((l) => l.textContent);
  expect(names.indexOf("API keys")).toBe(names.indexOf("Security") - 1);
  admin.unmount();

  for (const role of ["builder", "operator", "viewer"] as const) {
    const fake = fakeAs(role);
    const view = await renderSignedIn(fake, () => <Settings path="/settings/api-keys" />);
    expect(await screen.findByRole("heading", { name: "Workspace settings" })).toBeVisible();
    expect(screen.getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "API keys" })).toBeNull();
    expect(fake.requestsTo("/v1/api-keys")).toEqual([]);
    view.unmount();
  }
});

test("in Spanish: the section, the form and the shown-once notice", async () => {
  await i18n.changeLanguage("es");
  try {
    await spanish();
  } finally {
    await i18n.changeLanguage("en");
  }
});

async function spanish() {
  const fake = fakeAs("owner", "es");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Settings path="/settings/api-keys" />);

  const sections = await screen.findByRole("navigation", { name: "Secciones de la configuración" });
  expect(within(sections).getByRole("link", { name: "Claves de API" })).toHaveAttribute("aria-current", "page");
  expect(await screen.findByText("Aún no hay claves de API")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Nueva clave" }));
  expect(await screen.findByRole("combobox", { name: "Rol" })).toHaveTextContent("Lector");
  expect(screen.getByText("Lo que la clave puede hacer. Hasta tu propio rol: Propietario.")).toBeVisible();
  await user.type(screen.getByLabelText("Nombre"), "Panel");
  await user.click(screen.getByRole("button", { name: "Crear clave" }));
  expect(await screen.findByText("Copia esta clave ahora. Se muestra solo una vez.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Ya la guardé" })).toBeVisible();
}

test("grantableRoles: a person's own role and those below it", () => {
  expect(grantableRoles("owner")).toEqual(["owner", "admin", "builder", "operator", "viewer"]);
  expect(grantableRoles("admin")).toEqual(["admin", "builder", "operator", "viewer"]);
  expect(grantableRoles("nobody")).toEqual([]);
});
