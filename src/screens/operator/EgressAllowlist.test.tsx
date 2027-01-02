// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import type { EgressEntry } from "../../api/egress";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import OperatorConsole from "./OperatorConsole";

const LAB: EgressEntry = { target: "10.0.0.20", port: 11434, tenants: ["ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"], route_kinds: ["provider", "key_test"], reason: "Lab Ollama" };
const OFFICE: EgressEntry = { target: "10.0.8.0/24", port: 443, tenants: "all", route_kinds: ["connection", "mcp"], reason: "Office services" };

function operatorFake(entries: EgressEntry[] = [LAB, OFFICE]): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  fake.egressAllowlist = entries.map((e) => ({ ...e }));
  return fake;
}

async function open(fake: FakeApi) {
  await renderSignedIn(fake, () => <OperatorConsole path="/operator/egress" />);
  return userEvent.setup();
}

test("Server, Egress lists each entry: address and port, what for, which workspaces, why (oaf-ui#377)", async () => {
  const fake = operatorFake();
  await open(fake);

  expect(await screen.findByRole("heading", { name: "Egress allowlist", level: 2 })).toBeVisible();
  expect(within(screen.getByRole("navigation", { name: "Server sections" })).getByRole("link", { name: "Egress" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByText(/localhost and 127.0.0.1, link-local addresses and cloud metadata addresses can never be allowed/)).toBeVisible();
  const table = await screen.findByRole("table");
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent("10.0.0.20:11434");
  expect(rows[0]).toHaveTextContent("AI provider");
  expect(rows[0]).toHaveTextContent("Key test");
  // A workspace id is shown by its name, from the operator directory.
  expect(rows[0]).toHaveTextContent("Acme");
  expect(rows[0]).not.toHaveTextContent("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61");
  expect(rows[1]).toHaveTextContent("All workspaces");
  expect(rows[1]).toHaveTextContent("Office services");
  expect(screen.getByText("2 entries")).toBeVisible();
});

test("an empty list says the server reaches public addresses only, and still offers the form (oaf-ui#377)", async () => {
  await open(operatorFake([]));
  expect(await screen.findByTestId("egress-empty")).toHaveTextContent("This server connects to public addresses only.");
  expect(screen.getByRole("heading", { name: "Add an entry" })).toBeVisible();
});

test("adding an entry writes the whole list back with the new entry at its end (oaf-ui#377)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await screen.findByRole("table");

  const add = screen.getByRole("button", { name: "Add entry" });
  expect(add).toBeDisabled();
  await user.type(screen.getByLabelText("Address"), "ollama.internal");
  await user.type(screen.getByLabelText("Port"), "11434");
  await user.click(screen.getByLabelText(/Use an AI provider/));
  await user.click(screen.getByLabelText(/Test a provider's key/));
  await user.click(screen.getByLabelText("Beta Labs"));
  await user.type(screen.getByLabelText("Reason"), "Second lab");
  expect(screen.getByText("10/200")).toBeVisible();
  await user.click(add);

  expect(await screen.findByText("ollama.internal:11434 was added.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/egress-allowlist", "PUT")).toHaveLength(1);
  expect(fake.egressAllowlist).toEqual([LAB, OFFICE, { target: "ollama.internal", port: 11434, tenants: ["ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62"], route_kinds: ["provider", "key_test"], reason: "Second lab" }]);
  // The list on screen is the one the server holds now, and the form is empty again.
  await waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(4));
  expect(screen.getByLabelText("Address")).toHaveValue("");
});

test("every workspace is a choice of its own, and says Health will warn about it (oaf-ui#377)", async () => {
  const fake = operatorFake([]);
  const user = await open(fake);
  await screen.findByTestId("egress-empty");
  await user.type(screen.getByLabelText("Address"), "10.0.9.0/24");
  await user.type(screen.getByLabelText("Port"), "443");
  await user.click(screen.getByText("5 more route kinds"));
  await user.click(screen.getByLabelText(/Webhook deliveries/));
  const all = screen.getByLabelText("All workspaces");
  expect(all).toHaveAccessibleDescription(/Health will show it as a warning/);
  await user.click(all);
  await user.type(screen.getByLabelText("Reason"), "Partners");
  await user.click(screen.getByRole("button", { name: "Add entry" }));

  await waitFor(() => expect(fake.egressAllowlist).toEqual([{ target: "10.0.9.0/24", port: 443, tenants: "all", route_kinds: ["webhook_delivery"], reason: "Partners" }]));
});

test("localhost is refused at the field while typing, and nothing can be sent (oaf-ui#377)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await screen.findByRole("table");

  await user.type(screen.getByLabelText("Address"), "localhost");
  await user.type(screen.getByLabelText("Port"), "11434");
  await user.click(screen.getByLabelText(/Use an AI provider/));
  await user.click(screen.getByLabelText("Acme"));
  await user.type(screen.getByLabelText("Reason"), "Ollama");

  expect(screen.getByLabelText("Address")).toHaveAccessibleDescription(/localhost can never be allowed: this server does not connect to loopback/);
  expect(screen.getByRole("button", { name: "Add entry" })).toBeDisabled();
  // An address already listed is refused the same way, before the server is asked.
  await user.clear(screen.getByLabelText("Address"));
  await user.type(screen.getByLabelText("Address"), "10.0.0.20");
  expect(screen.getByLabelText("Address")).toHaveAccessibleDescription(/10.0.0.20:11434 is already on the list/);
  expect(screen.getByRole("button", { name: "Add entry" })).toBeDisabled();
  expect(fake.requestsTo("/v1/operator/egress-allowlist", "PUT")).toHaveLength(0);
});

test("removing asks in the row: Cancel keeps the entry, Remove writes the list without it (oaf-ui#377)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await screen.findByRole("table");

  await user.click(screen.getByRole("button", { name: "Remove 10.0.0.20:11434" }));
  // No dialog: the question takes the row's place, with its consequence and a safe way out.
  expect(screen.queryByRole("dialog")).toBeNull();
  const question = screen.getByRole("group", { name: "Remove 10.0.0.20:11434?" });
  expect(question).toHaveTextContent("Calls to that address are refused from now on, including those of published agents.");
  // The question itself has the focus, not Cancel and not Remove (oaf-ui#437).
  expect(question).toHaveFocus();
  await user.click(within(question).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("group", { name: "Remove 10.0.0.20:11434?" })).toBeNull();
  expect(fake.requestsTo("/v1/operator/egress-allowlist", "PUT")).toHaveLength(0);

  await user.click(screen.getByRole("button", { name: "Remove 10.0.0.20:11434" }));
  await user.click(within(screen.getByRole("group", { name: "Remove 10.0.0.20:11434?" })).getByRole("button", { name: "Remove" }));
  expect(await screen.findByText("10.0.0.20:11434 was removed.")).toBeVisible();
  expect(fake.egressAllowlist).toEqual([OFFICE]);
});

test("a change keeps what another operator saved after this page read the list (oaf-ui#377)", async () => {
  const fake = operatorFake([LAB]);
  const user = await open(fake);
  await screen.findByRole("table");
  // Saved elsewhere after this page loaded.
  fake.egressAllowlist.push({ ...OFFICE });

  await user.click(screen.getByRole("button", { name: "Remove 10.0.0.20:11434" }));
  await user.click(within(screen.getByRole("group", { name: "Remove 10.0.0.20:11434?" })).getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(fake.egressAllowlist).toEqual([OFFICE]));
});

test("the section is in Spanish too (oaf-ui#377)", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = operatorFake();
    fake.me = { ...fake.me, language: "es" };
    await renderSignedIn(fake, () => <OperatorConsole path="/operator/egress" />);
    expect(await screen.findByRole("heading", { name: "Lista permitida de salida", level: 2 })).toBeVisible();
    expect(within(screen.getByRole("navigation", { name: "Secciones del servidor" })).getByRole("link", { name: "Salida" })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("button", { name: "Quitar 10.0.0.20:11434" })).toBeVisible();
    expect(screen.getByText("Todos los espacios")).toBeVisible();
    expect(screen.getByText("2 entradas")).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("after Cancel the focus is back on that row's Remove, and after Remove on the next row's (review of #425)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await screen.findByRole("table");

  await user.click(screen.getByRole("button", { name: "Remove 10.0.0.20:11434" }));
  await user.click(within(screen.getByRole("group", { name: "Remove 10.0.0.20:11434?" })).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Remove 10.0.0.20:11434" })).toHaveFocus());

  await user.click(screen.getByRole("button", { name: "Remove 10.0.0.20:11434" }));
  await user.click(within(screen.getByRole("group", { name: "Remove 10.0.0.20:11434?" })).getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Remove 10.0.8.0/24:443" })).toHaveFocus());

  // The last one gone, the focus lands on what says the list is empty, not on the page.
  await user.click(screen.getByRole("button", { name: "Remove 10.0.8.0/24:443" }));
  await user.click(within(screen.getByRole("group", { name: "Remove 10.0.8.0/24:443?" })).getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(screen.getByTestId("egress-empty")).toHaveFocus());
});

test("Mail is not offered as a route kind, because the runner refuses an entry that names it (review of #425)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await screen.findByRole("table");
  await user.click(screen.getByText("5 more route kinds"));
  expect(screen.queryByLabelText(/^Mail/)).toBeNull();
  expect(screen.getByLabelText(/Webhook deliveries/)).toBeVisible();
});

test("a host typed in upper case or with a trailing dot is saved in the form the kernel takes (review of #425)", async () => {
  const fake = operatorFake([]);
  const user = await open(fake);
  await screen.findByTestId("egress-empty");
  await user.type(screen.getByLabelText("Address"), "Ollama.Internal.");
  await user.type(screen.getByLabelText("Port"), "11434");
  await user.click(screen.getByLabelText(/Use an AI provider/));
  await user.click(screen.getByLabelText("Acme"));
  await user.type(screen.getByLabelText("Reason"), "Lab");
  await user.click(screen.getByRole("button", { name: "Add entry" }));
  await waitFor(() => expect(fake.egressAllowlist.map((e) => e.target)).toEqual(["ollama.internal"]));
});

test("what an add did is said beside Add, refused or not, and not at the top of the page (review of #425)", async () => {
  const fake = operatorFake([]);
  const user = await open(fake);
  await screen.findByTestId("egress-empty");
  const form = screen.getByRole("region", { name: "Add an entry" });
  const fill = async () => {
    await user.type(screen.getByLabelText("Address"), "10.0.0.30");
    await user.type(screen.getByLabelText("Port"), "443");
    await user.click(screen.getByLabelText(/Connections/));
    await user.click(screen.getByLabelText("Acme"));
    await user.type(screen.getByLabelText("Reason"), "Wiki");
  };
  await fill();
  fake.failNext("PUT", "/v1/operator/egress-allowlist", 400, "egress.allowlist_entry_invalid");
  await user.click(screen.getByRole("button", { name: "Add entry" }));
  expect(await within(form).findByRole("alert")).toHaveTextContent("This allowlist entry is not a valid host, address range or port.");
  expect(screen.getAllByRole("alert")).toHaveLength(1);

  await user.click(screen.getByRole("button", { name: "Add entry" }));
  expect(await within(form).findByText("10.0.0.30:443 was added.")).toBeVisible();
  expect(within(form).queryByRole("alert")).toBeNull();
});

test("a public IP is refused at the field: it needs no entry and the list takes only private ones (review of #425)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await screen.findByRole("table");
  await user.type(screen.getByLabelText("Address"), "8.8.8.8");
  expect(screen.getByLabelText("Address")).toHaveAccessibleDescription(/8.8.8.8 is a public address: public addresses need no entry/);
  await user.clear(screen.getByLabelText("Address"));
  // A range must lie wholly inside a private one: 10.0.0.0/7 reaches past 10/8.
  await user.type(screen.getByLabelText("Address"), "10.0.0.0/7");
  expect(screen.getByLabelText("Address")).toHaveAccessibleDescription(/is a public address/);
  expect(screen.getByRole("button", { name: "Add entry" })).toBeDisabled();
});

test("a removal of an entry already gone says so, and drops no other entry (review of #425)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await screen.findByRole("table");
  // Changed elsewhere after this page read it: same address, another reason.
  fake.egressAllowlist[0] = { ...LAB, reason: "Lab Ollama, moved" };
  await user.click(screen.getByRole("button", { name: "Remove 10.0.0.20:11434" }));
  await user.click(within(screen.getByRole("group", { name: "Remove 10.0.0.20:11434?" })).getByRole("button", { name: "Remove" }));
  expect(await screen.findByText("10.0.0.20:11434 was no longer on the list.")).toBeVisible();
  expect(fake.egressAllowlist).toHaveLength(2);
});
