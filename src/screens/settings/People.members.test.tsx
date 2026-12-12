// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi, type FakeMember } from "../../api/fake";
import { queryClientOf, renderSignedIn } from "../harness";
import People from "./People";

const NINA: FakeMember = { user_id: "usr_nina", membership_id: "mem_nina", name: "Nina", email: "nina@example.test", role: "builder", language: "en" };
const OLGA: FakeMember = { user_id: "usr_olga", membership_id: "mem_olga", name: "Olga", email: "olga@example.test", role: "admin", language: "en" };

/**
 * The signed-in person is the workspace's owner, with Nina a builder and Olga an admin under them.
 *
 * Copies, not the rows themselves: a role change writes to the member it is given, and a shared row
 * would carry Nina's new role into the next test, where she is a builder again by its own words.
 */
function owner(): FakeApi {
  const fake = new FakeApi();
  fake.members.push({ ...NINA }, { ...OLGA });
  return fake;
}

function row(email: string): HTMLElement {
  return screen.getByText(email).closest("tr") as HTMLElement;
}

async function pickRole(user: ReturnType<typeof userEvent.setup>, email: string, role: string) {
  await user.click(await screen.findByRole("combobox", { name: `Role for ${email}` }));
  await user.click(await screen.findByRole("option", { name: role }));
}

test("an owner makes a joined builder an admin, and the service is told once", async () => {
  const fake = owner();
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  expect(await screen.findByRole("combobox", { name: "Role for nina@example.test" })).toBeVisible();

  await pickRole(user, "nina@example.test", "Admin");

  await waitFor(() => expect(fake.members.find((m) => m.membership_id === "mem_nina")!.role).toBe("admin"));
  expect(fake.requestsTo("/v1/members/mem_nina", "PATCH").map((r) => r.body)).toEqual([{ role: "admin" }]);
  // The list is read again, so the row carries the role the member's next request will run with.
  await waitFor(() => expect(within(row("nina@example.test")).getByRole("combobox")).toHaveTextContent("Admin"));
  expect(await screen.findByRole("status")).toHaveTextContent("nina@example.test is now Admin.");
});

test("after the change, the row still reads the role from the list and not the picked one", async () => {
  const fake = owner();
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  await pickRole(user, "nina@example.test", "Admin");
  await waitFor(() => expect(within(row("nina@example.test")).getByRole("combobox")).toHaveTextContent("Admin"));

  // Somebody else moved her again; the next read of the list is what the row must show.
  fake.members.find((m) => m.membership_id === "mem_nina")!.role = "viewer";
  await queryClientOf(fake).invalidateQueries({ queryKey: ["members", "people"] });

  await waitFor(() => expect(within(row("nina@example.test")).getByRole("combobox")).toHaveTextContent("Viewer"));
});

test("an admin is offered no role above their own", async () => {
  const fake = owner();
  fake.me = { ...fake.me, role: "admin" };
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("combobox", { name: "Role for nina@example.test" }));

  expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Viewer", "Operator", "Builder", "Admin"]);
});

test("an owner can step another owner down, and take one out", async () => {
  const fake = owner();
  fake.members.find((m) => m.membership_id === "mem_olga")!.role = "owner";
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  expect(await screen.findByRole("button", { name: "Remove olga@example.test from the workspace" })).toBeVisible();
  await pickRole(user, "olga@example.test", "Admin");

  await waitFor(() => expect(fake.members.find((m) => m.membership_id === "mem_olga")!.role).toBe("admin"));
});

test("neither action is offered on a member ranked above the caller", async () => {
  const fake = owner();
  fake.me = { ...fake.me, role: "admin" };
  fake.members.find((m) => m.membership_id === "mem_olga")!.role = "owner";
  await renderSignedIn(fake, () => <People />);

  const members = await screen.findByRole("region", { name: "Members" });
  expect(await within(members).findByRole("cell", { name: "olga@example.test" })).toBeVisible();
  const olga = row("olga@example.test");
  expect(within(olga).queryByRole("combobox")).toBeNull();
  expect(within(olga).getByRole("cell", { name: "Owner" })).toBeVisible();
  expect(within(olga).queryByRole("button", { name: /Remove/ })).toBeNull();
  // And never on the caller's own row, which the list leaves out.
  expect(within(members).queryByRole("cell", { name: fake.me.email })).toBeNull();
});

test("removing a member asks first, and then they are out of the workspace", async () => {
  const fake = owner();
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  // Nina is signed in somewhere with a live session of her own.
  const ninas = fake.mintToken("mem_nina");

  await user.click(await screen.findByRole("button", { name: "Remove nina@example.test from the workspace" }));
  const dialog = await screen.findByRole("dialog", { name: "Remove this person?" });
  // Nothing happens until the question is answered.
  expect(fake.requestsTo("/v1/members/mem_nina", "DELETE")).toHaveLength(0);
  await user.click(within(dialog).getByRole("button", { name: "Remove" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo("/v1/members/mem_nina", "DELETE")).toHaveLength(1);
  expect(fake.members.map((m) => m.email)).toEqual(["olga@example.test"]);
  const members = screen.getByRole("region", { name: "Members" });
  await waitFor(() => expect(within(members).queryByRole("cell", { name: "nina@example.test" })).toBeNull());
  // Olga is untouched.
  expect(within(members).getByRole("cell", { name: "olga@example.test" })).toBeVisible();
  // And Nina's own session no longer reaches the workspace.
  const after = await fake.fetch(`${fake.baseUrl}/v1/me`, { headers: { authorization: `Bearer ${ninas}` } });
  expect(after.status).toBe(401);
});

test("keeping the person at the question removes nobody", async () => {
  const fake = owner();
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Remove nina@example.test from the workspace" }));
  const dialog = await screen.findByRole("dialog", { name: "Remove this person?" });
  await user.click(within(dialog).getByRole("button", { name: "Keep them" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo("/v1/members/mem_nina", "DELETE")).toHaveLength(0);
  expect(fake.members.map((m) => m.email)).toEqual(["nina@example.test", "olga@example.test"]);
});

test("a refused role change is shown as the service words it, and the row keeps its role", async () => {
  const fake = owner();
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  fake.failNext("PATCH", "/v1/members/mem_nina", 403, "auth.role_too_high");

  await pickRole(user, "nina@example.test", "Admin");

  expect(await screen.findByRole("alert")).toHaveTextContent("You cannot give a role higher than your own.");
  expect(fake.members.find((m) => m.membership_id === "mem_nina")!.role).toBe("builder");
  await waitFor(() => expect(within(row("nina@example.test")).getByRole("combobox")).toHaveTextContent("Builder"));
});

test("a refused removal is shown in the question, and the person stays", async () => {
  const fake = owner();
  await renderSignedIn(fake, () => <People />);
  const user = userEvent.setup();
  fake.failNext("DELETE", "/v1/members/mem_nina", 403, "auth.forbidden");

  await user.click(await screen.findByRole("button", { name: "Remove nina@example.test from the workspace" }));
  const dialog = await screen.findByRole("dialog", { name: "Remove this person?" });
  await user.click(within(dialog).getByRole("button", { name: "Remove" }));

  expect(await within(dialog).findByRole("alert")).toHaveTextContent("You do not have permission to do this.");
  expect(fake.members.map((m) => m.email)).toEqual(["nina@example.test", "olga@example.test"]);
});

test("somebody who is not an admin reads no member list at all", async () => {
  const fake = owner();
  fake.me = { ...fake.me, role: "builder" };
  await renderSignedIn(fake, () => <People />);

  expect(await screen.findByText("Only admins and owners can invite people.")).toBeVisible();
  expect(fake.requestsTo("/v1/members", "GET")).toHaveLength(0);
});

test("the service refuses a role change from somebody who may not make it", async () => {
  // The guard is the service's, not the screen's: the screen hides the control, and the fake
  // refuses the call even when it is made directly.
  const fake = owner();
  fake.me = { ...fake.me, role: "builder" };
  await renderSignedIn(fake, () => <People />);
  const token = fake.mintToken();

  const refused = await fake.fetch(`${fake.baseUrl}/v1/members/mem_nina`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ role: "admin" }),
  });

  expect(refused.status).toBe(403);
  expect(((await refused.json()) as { error: { code: string } }).error.code).toBe("auth.forbidden");
  expect(fake.members.find((m) => m.membership_id === "mem_nina")!.role).toBe("builder");
});
