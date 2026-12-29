// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import Directory from "./Directory";

function operator(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  return fake;
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByText(name).closest("tr");
  if (!row) throw new Error(`no row for ${name}`);
  return row;
}

test("the operator sees every workspace with its member count and owners", async () => {
  await renderSignedIn(operator(), () => <Directory view="workspaces" />);
  expect(await screen.findByRole("link", { name: "Workspaces", current: "page" })).toBeInTheDocument();
  await screen.findByText("Beta Labs");
  const beta = rowOf("Beta Labs");
  expect(within(beta).getByText("Active")).toBeInTheDocument();
  expect(within(beta).getByText("3")).toBeInTheDocument();
  expect(within(beta).getByText("bruno@example.test")).toBeInTheDocument();
  expect(within(rowOf("New Co")).getByText("No owner")).toBeInTheDocument();
});

test("the user list shows each person's workspaces, role, two-factor and last sign-in", async () => {
  await renderSignedIn(operator(), () => <Directory view="users" />);
  await screen.findByText("Bruno Díaz");
  const ana = rowOf("Ana Pérez");
  expect(within(ana).getByText("On")).toBeInTheDocument();
  expect(within(ana).getByText("Acme")).toBeInTheDocument();
  expect(within(ana).getByText("Admin")).toBeInTheDocument();
  const carla = rowOf("Carla Soto");
  expect(within(carla).getByText("Email not confirmed")).toBeInTheDocument();
  expect(within(carla).getByText("Not on record")).toBeInTheDocument();
  expect(within(carla).getByText("Viewer")).toBeInTheDocument();
});

test("search goes to the server and narrows the list, including by email", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <Directory view="users" />);
  await screen.findByText("Bruno Díaz");
  const user = userEvent.setup();
  await user.type(screen.getByRole("searchbox", { name: "Search users by name or email" }), "beta.test");
  await waitFor(() => expect(screen.queryByText("Bruno Díaz")).not.toBeInTheDocument());
  expect(await screen.findByText("Carla Soto")).toBeInTheDocument();
  expect(fake.requestsTo("/v1/operator/directory/users", "GET").at(-1)?.query.get("search")).toBe("beta.test");
  await user.clear(screen.getByRole("searchbox"));
  await user.type(screen.getByRole("searchbox"), "nobody");
  expect(await screen.findByText("Nothing matches that search.")).toBeInTheDocument();
  // The no-match box (feedback states, empty A): said once for a screen reader, and a way out.
  await waitFor(() => expect(screen.getByTestId("no-match-status")).toHaveTextContent('Nothing matches "nobody".'));
  await user.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(await screen.findByText("Bruno Díaz")).toBeInTheDocument();
});

test("a server with no accounts yet says so in the empty look, with its drawing", async () => {
  const fake = operator();
  fake.directoryUsers = [];
  await renderSignedIn(fake, () => <Directory view="users" />);
  expect(await screen.findByRole("heading", { level: 2, name: "There are no accounts yet." })).toBeVisible();
  expect(screen.getByText("Accounts appear here as people sign up or are invited.")).toBeVisible();
  expect(document.querySelector("[data-illustration]")).toHaveAttribute("aria-hidden", "true");
});

test("more rows load on request", async () => {
  const fake = operator();
  fake.directoryUsers = Array.from({ length: 55 }, (_, i) => ({
    id: `usr_${i + 10}`,
    name: `Person ${i + 1}`,
    email: `p${i + 1}@example.test`,
    state: "active" as const,
    two_factor_enrolled: false,
    last_sign_in_at: null,
    memberships: [],
  }));
  await renderSignedIn(fake, () => <Directory view="users" />);
  await screen.findByText("Person 50");
  expect(screen.queryByText("Person 51")).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole("button", { name: "Show more" }));
  expect(await screen.findByText("Person 55")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
});

test("the pages read in Spanish", async () => {
  await i18n.changeLanguage("es");
  try {
    await renderSignedIn(operator(), () => <Directory view="workspaces" />);
    expect(await screen.findByRole("link", { name: "Espacios de trabajo", current: "page" })).toBeInTheDocument();
    await screen.findByText("Beta Labs");
    expect(within(rowOf("New Co")).getByText("Sin propietario")).toBeInTheDocument();
  } finally {
    await i18n.changeLanguage("en");
  }
});
