// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Settings from "./Settings";

test("shows the workspace as the server has it", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Settings path="/settings" />);

  expect(await screen.findByRole("heading", { name: "Workspace settings" })).toBeVisible();
  expect(screen.getByText("Acme")).toBeVisible();
  expect(screen.getByText("Active")).toBeVisible();
  // The raw id is under Details, not among the plain facts (mockup settings.html).
  expect(screen.getByText("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61")).not.toBeVisible();
  await userEvent.setup().click(screen.getByText("Details"));
  expect(screen.getByText("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61")).toBeVisible();
});

test("the name is shown and not editable: no operation changes it", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Settings path="/settings" />);

  await screen.findByRole("heading", { name: "Workspace settings" });
  // A field here would be a control with nothing behind it: the document publishes no rename.
  expect(screen.queryByLabelText("Name")).toBeNull();
  expect(screen.getByText("A workspace name cannot be changed here yet.")).toBeVisible();
});

test("says before the deletion that keys and files cannot be brought back", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Settings path="/settings/danger" />);

  await screen.findByRole("heading", { name: "Workspace settings" });
  // M02 open question 10: the grace undoes the deletion, not the destruction of the secrets.
  expect(screen.getByText(/cannot be brought back/)).toBeVisible();
  expect(screen.getByText(/30 days to undo/)).toBeVisible();
});

test("delete_workspace_confirms_name", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Settings path="/settings/danger" />);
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
  // The opener stays red; the confirm the person chose is the normal primary (oaf-ui#437, HIG `alerts.md`).
  expect(submit).toHaveClass("bg-accent");
  expect(screen.getByRole("button", { name: "Delete workspace", hidden: true })).toHaveClass("bg-danger");
  await user.click(submit);

  await waitFor(() => expect(fake.tenants.mem_1.state).toBe("deleted"));
  expect(fake.requestsTo("/v1/tenant/deletion", "POST")[0].body).toEqual({ confirm_name: "Acme" });
  // The screen then says what happened rather than leaving the form open.
  expect(await screen.findByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Delete workspace" })).toBeNull();
});

test("a name that does not match is refused by the server and nothing is deleted", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Settings path="/settings/danger" />);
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
  await renderSignedIn(fake, () => <Settings path="/settings/danger" />);

  await screen.findByRole("heading", { name: "Workspace settings" });
  // `listRoles` says `tenancy.delete` is the owner's. The screen does not decide that itself.
  expect(screen.queryByRole("button", { name: "Delete workspace" })).toBeNull();
  expect(screen.getByText("Acme")).toBeVisible();
});

test("an already deleted workspace says when it is erased instead of offering deletion again", async () => {
  const fake = new FakeApi();
  const purgeAfter = new Date(Date.UTC(2027, 0, 15)).toISOString();
  fake.tenants = { ...fake.tenants, mem_1: { ...fake.tenants.mem_1, state: "deleted", purge_after: purgeAfter } };
  await renderSignedIn(fake, () => <Settings path="/settings/danger" />);

  expect(await screen.findByRole("heading", { name: "This workspace is deleted" })).toBeVisible();
  expect(screen.getByText(/2027/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Delete workspace" })).toBeNull();
});

test("a suspended workspace says so", async () => {
  const fake = new FakeApi();
  fake.tenants = { ...fake.tenants, mem_1: { ...fake.tenants.mem_1, state: "suspended" } };
  await renderSignedIn(fake, () => <Settings path="/settings" />);

  await screen.findByRole("heading", { name: "Workspace settings" });
  expect(screen.getByText("Suspended")).toBeVisible();
  expect(screen.getByText(/still sign in, read and export/)).toBeVisible();
});

test("settings has a section link per section, each at its own address, and no People card", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Settings path="/settings" />);
  const sections = await screen.findByRole("navigation", { name: "Settings sections" });
  const links = within(sections).getAllByRole("link");
  expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
    ["General", "/settings"],
    ["Models", "/settings/models"],
    ["Runs", "/settings/runs"],
    ["Web access", "/settings/web-access"],
    ["Usage", "/settings/usage"],
    ["Alerts", "/settings/alerts"],
    ["Notifications", "/settings/notifications"],
    ["Teams", "/settings/teams"],
    ["API keys", "/settings/api-keys"],
    ["Security", "/settings/security"],
    ["Export data", "/settings/export"],
    ["Delete workspace", "/settings/danger"],
  ]);
  expect(within(sections).getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
  // People is its own entry in the navigation, not a card here as well (oaf-ui#109).
  expect(screen.queryByRole("region", { name: "People" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Invite people" })).toBeNull();
  // One section at a time: the deletion is not on General.
  expect(screen.queryByRole("button", { name: "Delete workspace" })).toBeNull();
});

test("a section opens at its own address, and Run settings is one of them", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Settings path="/settings/runs" />);
  expect(await screen.findByLabelText("Keep ended runs for (days)")).toHaveValue("30");
  expect(screen.getByRole("link", { name: "Runs" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { level: 1, name: "Workspace settings" })).toBeVisible();
});

test("a builder is offered only the sections they may use, and an address outside them opens General", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "builder" };
  await renderSignedIn(fake, () => <Settings path="/settings/danger" />);
  const sections = await screen.findByRole("navigation", { name: "Settings sections" });
  const names = within(sections).getAllByRole("link").map((l) => l.textContent);
  expect(names).not.toContain("Delete workspace");
  expect(names).not.toContain("Security");
  expect(within(sections).getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByText("Acme")).toBeVisible();
});

test.each(["/settings/nope", "/settings/models/extra", "/settings/runs/"])("an address that names no settings section shows the not-found page, not General: %s", async (path) => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Settings path={path} />);
  expect(await screen.findByRole("heading", { name: "We can't find this page" })).toBeVisible();
  expect(screen.getByTestId("not-found")).toHaveTextContent(path);
  // Nothing of the workspace page is drawn: no section links, no General form.
  expect(screen.queryByRole("navigation", { name: "Settings sections" })).toBeNull();
  expect(screen.queryByRole("heading", { level: 1, name: "Workspace settings" })).toBeNull();
});

test("an unknown settings address says so even for a role that may open fewer sections", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "builder" };
  await renderSignedIn(fake, () => <Settings path="/settings/nope" />);
  expect(await screen.findByTestId("not-found")).toBeVisible();
});
