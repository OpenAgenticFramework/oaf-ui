// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, within } from "@testing-library/react";
import { StrictMode, Suspense } from "react";
import { expect, test } from "vitest";
import { Providers, ShellRoutes } from "../App";
import { FakeApi } from "../api/fake";
import { SessionHolder } from "../api/session";
import { AppShell } from "./AppShell";
import { activeItem, navItems } from "./nav";

async function shell(fake: FakeApi, path: string) {
  window.history.replaceState(null, "", path);
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  expect(await session.resume()).toBe(true);
  render(
    <StrictMode>
      <Providers session={session}>
        <Suspense fallback={null}>
          <AppShell>
            <ShellRoutes path={path} />
          </AppShell>
        </Suspense>
      </Providers>
    </StrictMode>,
  );
}

/** The side menu as headings and their links, read from the wide (rail) copy. */
async function menu(): Promise<Record<string, string[]>> {
  const nav = (await screen.findAllByRole("navigation", { name: "Main" }))[0];
  await within(nav).findByRole("link", { name: "Home" });
  const lists = within(nav).getAllByRole("list");
  const out: Record<string, string[]> = {};
  for (const list of lists) {
    // The heading, when there is one, is the element just before its list.
    const heading = list.previousElementSibling;
    const name = heading?.tagName === "H2" ? (heading.textContent ?? "") : "";
    out[name] = within(list)
      .getAllByRole("link")
      .map((a) => a.textContent ?? "");
  }
  return out;
}

test("an operator who is an admin sees Workspace, Admin and Operator, each under its heading", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "owner", is_operator: true };
  await shell(fake, "/agents");

  // oaf-ui#127: the server's pages are one entry; their sections are links on the page itself.
  expect(await menu()).toEqual({
    Workspace: ["Home", "Agents", "Workflows", "Runs", "Connections", "Templates"],
    Admin: ["People", "Settings"],
    Operator: ["Server"],
  });
});

test("Server opens Health and stays the current entry on every server section", async () => {
  const items = navItems(false, true, true);
  const server = items.find((item) => item.id === "server");
  expect(server?.path).toBe("/operator/health");
  for (const path of ["/operator/health", "/operator/maintenance", "/operator/run-limits", "/operator/users"]) {
    expect(activeItem(items, path)?.id).toBe("server");
  }
  expect(activeItem(items, "/operators")?.id).not.toBe("server");
  expect(activeItem(navItems(false, false, true), "/operator/health")).toBeUndefined();
});

test("on a server section the menu marks Server current", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "owner", is_operator: true };
  // A recent second factor, so no step-up dialog hides the page.
  fake.stepUpDone = true;
  await shell(fake, "/operator/maintenance");

  const nav = (await screen.findAllByRole("navigation", { name: "Main" }))[0];
  expect(await within(nav).findByRole("link", { name: "Server" })).toHaveAttribute("aria-current", "page");
});

test("somebody who is not an admin gets one list with no headings, Settings at its end and no People", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "builder", is_operator: false };
  await shell(fake, "/agents");

  expect(await menu()).toEqual({ "": ["Home", "Agents", "Workflows", "Runs", "Connections", "Templates", "Settings"] });
  expect(screen.queryByRole("heading", { name: "Admin" })).toBeNull();
});

test("on the People page only People is marked current, not Settings as well", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "admin", is_operator: false };
  await shell(fake, "/settings/people");

  const nav = (await screen.findAllByRole("navigation", { name: "Main" }))[0];
  expect(await within(nav).findByRole("link", { name: "People" })).toHaveAttribute("aria-current", "page");
  expect(within(nav).getByRole("link", { name: "Settings" })).not.toHaveAttribute("aria-current");
});

test("the invite address still opens People on the invite form, with People marked current", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "admin", is_operator: false };
  await shell(fake, "/settings/people/invite");

  const nav = (await screen.findAllByRole("navigation", { name: "Main" }))[0];
  expect(within(nav).queryByRole("link", { name: "Invite people" })).toBeNull();
  expect(await within(nav).findByRole("link", { name: "People" })).toHaveAttribute("aria-current", "page");
  expect(await screen.findByRole("heading", { name: "Invite people to Acme" })).toBeVisible();
  expect(screen.getByLabelText("Email")).toHaveFocus();
});

test("the longest matching path is the current entry, whatever the order", () => {
  const items = navItems(false, false, true);
  const settingsFirst = [...items].sort((a, b) => (a.id === "settings" ? -1 : b.id === "settings" ? 1 : 0));
  expect(activeItem(settingsFirst, "/settings/people")?.id).toBe("people");
  expect(activeItem(settingsFirst, "/settings")?.id).toBe("settings");
  expect(activeItem(settingsFirst, "/agents/a1")?.id).toBe("agents");
});
