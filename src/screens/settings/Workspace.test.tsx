// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Workspace from "./Workspace";

test("shows the workspace as the server has it", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Workspace />);

  expect(await screen.findByRole("heading", { name: "Workspace settings" })).toBeVisible();
  expect(screen.getByText("Acme")).toBeVisible();
  expect(screen.getByText("ten_1")).toBeVisible();
  expect(screen.getByText("Active")).toBeVisible();
});

test("the name is shown and not editable: no operation changes it", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Workspace />);

  await screen.findByRole("heading", { name: "Workspace settings" });
  // A field here would be a control with nothing behind it: the document publishes no rename.
  expect(screen.queryByLabelText("Name")).toBeNull();
  expect(screen.getByText("A workspace name cannot be changed here yet.")).toBeVisible();
});

test("says before the deletion that keys and files cannot be brought back", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Workspace />);

  await screen.findByRole("heading", { name: "Workspace settings" });
  // M02 open question 10: the grace undoes the deletion, not the destruction of the secrets.
  expect(screen.getByText(/cannot be brought back/)).toBeVisible();
  expect(screen.getByText(/30 days to undo/)).toBeVisible();
});

test("delete_workspace_confirms_name", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Workspace />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Workspace settings" });

  await user.click(screen.getByRole("button", { name: "Delete workspace" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("Delete Acme?");

  // Nothing is sent until a name is typed, so the button cannot delete by itself.
  const submit = screen.getByRole("button", { name: "Delete this workspace" });
  expect(submit).toBeDisabled();

  await user.type(screen.getByLabelText("Workspace name"), "Acme");
  expect(submit).toBeEnabled();
  await user.click(submit);

  await waitFor(() => expect(fake.tenants.mem_1.state).toBe("deleted"));
  expect(fake.requestsTo("/v1/tenant/deletion", "POST")[0].body).toEqual({ confirm_name: "Acme" });
  // The screen then says what happened rather than leaving the form open.
  expect(await screen.findByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Delete workspace" })).toBeNull();
});

test("a name that does not match is refused by the server and nothing is deleted", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Workspace />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Workspace settings" });

  await user.click(screen.getByRole("button", { name: "Delete workspace" }));
  await user.type(await screen.findByLabelText("Workspace name"), "acme");
  await user.click(screen.getByRole("button", { name: "Delete this workspace" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("The name you typed does not match the workspace name.");
  expect(fake.tenants.mem_1.state).toBe("active");
  // The dialog stays open with what was typed: a refusal should cost a correction, not a retype.
  expect(screen.getByLabelText("Workspace name")).toHaveValue("acme");
});

test("the deletion is not offered to a role whose grant does not allow it", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "admin" };
  await renderSignedIn(fake, () => <Workspace />);

  await screen.findByRole("heading", { name: "Workspace settings" });
  // `listRoles` says `tenancy.delete` is the owner's. The screen does not decide that itself.
  expect(screen.queryByRole("button", { name: "Delete workspace" })).toBeNull();
  expect(screen.getByText("Acme")).toBeVisible();
});

test("an already deleted workspace says when it is erased instead of offering deletion again", async () => {
  const fake = new FakeApi();
  const purgeAfter = new Date(Date.UTC(2027, 0, 15)).toISOString();
  fake.tenants = { ...fake.tenants, mem_1: { ...fake.tenants.mem_1, state: "deleted", purge_after: purgeAfter } };
  await renderSignedIn(fake, () => <Workspace />);

  expect(await screen.findByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
  expect(screen.getByText(/2027/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Delete workspace" })).toBeNull();
});

test("a suspended workspace says so", async () => {
  const fake = new FakeApi();
  fake.tenants = { ...fake.tenants, mem_1: { ...fake.tenants.mem_1, state: "suspended" } };
  await renderSignedIn(fake, () => <Workspace />);

  await screen.findByRole("heading", { name: "Workspace settings" });
  expect(screen.getByText("Suspended")).toBeVisible();
  expect(screen.getByText(/still sign in, read and export/)).toBeVisible();
});

test("admins and owners get a People card that says what it is for; others do not", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "admin" };
  const admin = await renderSignedIn(fake, () => <Workspace />);
  const card = await screen.findByRole("region", { name: "People" });
  expect(card).toHaveTextContent("Invite people to this workspace and see who is still invited.");
  expect(card.textContent).not.toContain("{");
  admin.unmount();

  const builder = new FakeApi();
  builder.me = { ...builder.me, role: "builder" };
  await renderSignedIn(builder, () => <Workspace />);
  await screen.findByRole("heading", { name: "Workspace settings" });
  expect(screen.queryByRole("region", { name: "People" })).toBeNull();
});
