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

test("an active workspace offers Suspend, which asks in the list who is locked out, and sends the reason (oaf-ui#61)", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <Directory view="workspaces" />);
  await screen.findByText("Beta Labs");
  const user = userEvent.setup();
  await user.click(within(rowOf("Beta Labs")).getByRole("button", { name: "Suspend Beta Labs…" }));
  const question = screen.getByRole("group", { name: "Suspend Beta Labs?" });
  expect(within(question).getByText(/Only its owners can still sign in/)).toBeVisible();
  // Nothing sent yet: the question is the confirmation. Its reason field has the focus, not Cancel and not Suspend
  // (oaf-ui#437: a destructive confirm is never the default).
  expect(fake.requestsTo("/v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62/suspension", "POST")).toHaveLength(0);
  expect(within(question).getByRole("textbox", { name: "Reason (optional)" })).toHaveFocus();
  expect(within(question).getByRole("button", { name: "Suspend" })).not.toHaveFocus();
  await user.type(within(question).getByRole("textbox", { name: "Reason (optional)" }), "Unpaid invoice");
  await user.click(within(question).getByRole("button", { name: "Suspend" }));
  expect(await screen.findByText("Beta Labs is suspended.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62/suspension", "POST").at(-1)?.body).toEqual({ reason: "Unpaid invoice" });
  expect(fake.suspensionReasons.get("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62")).toBe("Unpaid invoice");
  expect(screen.queryByRole("group", { name: "Suspend Beta Labs?" })).not.toBeInTheDocument();
  await waitFor(() => expect(within(rowOf("Beta Labs")).getByText("Suspended")).toBeVisible());
  // The focus stays in the row, on what it offers now.
  await waitFor(() => expect(within(rowOf("Beta Labs")).getByRole("button", { name: "Reactivate Beta Labs" })).toHaveFocus());
});

test("Cancel sends nothing and gives the focus back to the row's Suspend (oaf-ui#61)", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <Directory view="workspaces" />);
  await screen.findByText("Beta Labs");
  const user = userEvent.setup();
  await user.click(within(rowOf("Beta Labs")).getByRole("button", { name: "Suspend Beta Labs…" }));
  await user.click(within(screen.getByRole("group", { name: "Suspend Beta Labs?" })).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("group", { name: "Suspend Beta Labs?" })).not.toBeInTheDocument();
  await waitFor(() => expect(within(rowOf("Beta Labs")).getByRole("button", { name: "Suspend Beta Labs…" })).toHaveFocus());
  expect(fake.requestsTo("/v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62/suspension", "POST")).toHaveLength(0);
});

test("a suspension with no reason sends null, and Reactivate does not ask (oaf-ui#61)", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <Directory view="workspaces" />);
  await screen.findByText("New Co");
  const user = userEvent.setup();
  await user.click(within(rowOf("New Co")).getByRole("button", { name: "Suspend New Co…" }));
  await user.click(within(screen.getByRole("group", { name: "Suspend New Co?" })).getByRole("button", { name: "Suspend" }));
  expect(await screen.findByText("New Co is suspended.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a63/suspension", "POST").at(-1)?.body).toEqual({ reason: null });
  await user.click(await within(rowOf("New Co")).findByRole("button", { name: "Reactivate New Co" }));
  expect(await screen.findByText("New Co is active again.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a63/reactivation", "POST")).toHaveLength(1);
  await waitFor(() => expect(within(rowOf("New Co")).getByText("Active")).toBeVisible());
});

test("the operator's own workspace offers neither, because the server refuses it (oaf-ui#61)", async () => {
  await renderSignedIn(operator(), () => <Directory view="workspaces" />);
  await screen.findByText("Beta Labs");
  const acme = rowOf("Acme");
  expect(within(acme).getByText("Your current workspace")).toBeVisible();
  expect(within(acme).queryByRole("button")).not.toBeInTheDocument();
  expect(screen.getByText(/You cannot suspend the workspace you are working in/)).toBeVisible();
});

test("when someone else suspended it first, the question closes and says so, and the row offers Reactivate (review of #438)", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <Directory view="workspaces" />);
  await screen.findByText("Beta Labs");
  const user = userEvent.setup();
  await user.click(within(rowOf("Beta Labs")).getByRole("button", { name: "Suspend Beta Labs…" }));
  // Another operator suspends it while the question is open.
  fake.tenants = { ...fake.tenants, mem_2: { ...fake.tenants.mem_2, state: "suspended" } };
  await user.click(within(screen.getByRole("group", { name: "Suspend Beta Labs?" })).getByRole("button", { name: "Suspend" }));
  expect(await screen.findByText("Beta Labs was already suspended or deleted by someone else, so nothing was changed. The list shows its state now.")).toBeVisible();
  expect(screen.queryByRole("group", { name: "Suspend Beta Labs?" })).not.toBeInTheDocument();
  expect(screen.queryByText("The workspace is not in a state that allows this.")).not.toBeInTheDocument();
  await waitFor(() => expect(within(rowOf("Beta Labs")).getByRole("button", { name: "Reactivate Beta Labs" })).toHaveFocus());
});

test("any other refusal is said in the question, which stays open (oaf-ui#61)", async () => {
  const fake = operator();
  fake.failNext("POST", "/v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62/suspension", 403, "auth.forbidden");
  await renderSignedIn(fake, () => <Directory view="workspaces" />);
  await screen.findByText("Beta Labs");
  const user = userEvent.setup();
  await user.click(within(rowOf("Beta Labs")).getByRole("button", { name: "Suspend Beta Labs…" }));
  const question = screen.getByRole("group", { name: "Suspend Beta Labs?" });
  await user.click(within(question).getByRole("button", { name: "Suspend" }));
  expect(await within(question).findByText("You do not have permission to do this.")).toBeVisible();
  expect(screen.queryByText("Beta Labs is suspended.")).not.toBeInTheDocument();
});

test("a refused Reactivate is said above the table and the row keeps its button (review of #438)", async () => {
  const fake = operator();
  fake.tenants = { ...fake.tenants, mem_3: { ...fake.tenants.mem_3, state: "suspended" } };
  fake.failNext("POST", "/v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a63/reactivation", 403, "auth.forbidden");
  await renderSignedIn(fake, () => <Directory view="workspaces" />);
  const reactivate = await within(await waitFor(() => rowOf("New Co"))).findByRole("button", { name: "Reactivate New Co" });
  await userEvent.setup().click(reactivate);
  expect(await screen.findByText("You do not have permission to do this.")).toBeVisible();
  expect(within(rowOf("New Co")).getByRole("button", { name: "Reactivate New Co" })).toBeEnabled();
  expect(within(rowOf("New Co")).getByText("Suspended")).toBeVisible();
});

test("the directory's plain UUIDs are sent in the ten_ form, and the own workspace is told from them (oaf-api#221)", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <Directory view="workspaces" />);
  await screen.findByText("Beta Labs");
  // What oaf-api's directory lists: `str(uuid)`, not the prefixed id its workspace routes take.
  const listed = (await (await fake.answerUnheld(fake.requestsTo("/v1/operator/directory/workspaces", "GET")[0])).json()) as { items: { id: string; name: string }[] };
  expect(listed.items.find((w) => w.name === "Beta Labs")?.id).toBe("0193f1a0-5c2b-7e4d-8a9b-1c2d3e4f5a62");
  expect(within(rowOf("Acme")).getByText("Your current workspace")).toBeVisible();
  const user = userEvent.setup();
  await user.click(within(rowOf("Beta Labs")).getByRole("button", { name: "Suspend Beta Labs…" }));
  await user.click(within(screen.getByRole("group", { name: "Suspend Beta Labs?" })).getByRole("button", { name: "Suspend" }));
  expect(await screen.findByText("Beta Labs is suspended.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62/suspension", "POST")).toHaveLength(1);
  expect(fake.requestsTo("/v1/operator/workspaces/0193f1a0-5c2b-7e4d-8a9b-1c2d3e4f5a62/suspension", "POST")).toHaveLength(0);
});

test("a listed id in neither form is not sent, and the question says why (oaf-api#221)", async () => {
  const fake = operator();
  fake.on(
    "GET",
    "/v1/operator/directory/workspaces",
    async (req) => {
      const page = (await (await fake.answerUnheld(req)).json()) as { items: { id: string; name: string }[]; next_cursor: string | null };
      return new Response(JSON.stringify({ ...page, items: page.items.map((w) => (w.name === "Beta Labs" ? { ...w, id: "workspace-7" } : w)) }), { status: 200, headers: { "content-type": "application/json" } });
    },
    Infinity,
  );
  await renderSignedIn(fake, () => <Directory view="workspaces" />);
  await screen.findByText("Beta Labs");
  const user = userEvent.setup();
  await user.click(within(rowOf("Beta Labs")).getByRole("button", { name: "Suspend Beta Labs…" }));
  const question = screen.getByRole("group", { name: "Suspend Beta Labs?" });
  await user.click(within(question).getByRole("button", { name: "Suspend" }));
  expect(await within(question).findByText("This workspace's id is not in a form the server accepts, so nothing was sent.")).toBeVisible();
  expect(fake.requests.filter((r) => r.method === "POST" && r.path.startsWith("/v1/operator/workspaces/"))).toHaveLength(0);
});

test("suspending reads in Spanish (oaf-ui#61)", async () => {
  await i18n.changeLanguage("es");
  try {
    await renderSignedIn(operator(), () => <Directory view="workspaces" />);
    await screen.findByText("Beta Labs");
    expect(within(rowOf("Acme")).getByText("Tu espacio de trabajo actual")).toBeVisible();
    const user = userEvent.setup();
    await user.click(within(rowOf("Beta Labs")).getByRole("button", { name: "Suspender Beta Labs…" }));
    const question = screen.getByRole("group", { name: "¿Suspender Beta Labs?" });
    expect(within(question).getByText(/Solo sus propietarios podrán seguir entrando/)).toBeVisible();
    expect(within(question).getByRole("textbox", { name: "Motivo (opcional)" })).toBeVisible();
    await user.click(within(question).getByRole("button", { name: "Suspender" }));
    expect(await screen.findByText("Beta Labs quedó suspendido.")).toBeVisible();
    expect(await within(rowOf("Beta Labs")).findByRole("button", { name: "Reactivar Beta Labs" })).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});
