// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import OperatorConsole from "./OperatorConsole";
import { refusalWords } from "./VaultKeys";

afterEach(async () => {
  await act(() => i18n.changeLanguage("en"));
});

function operatorFake(opts: { backupConfirmed?: boolean } = {}) {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  const keys = fake.seedVault(opts);
  return { fake, keys };
}

async function open(fake: FakeApi) {
  await renderSignedIn(fake, () => <OperatorConsole path="/operator/keys" />);
  await screen.findByRole("heading", { name: "Encryption keys" });
  return userEvent.setup();
}

test("Server has a Keys section after Egress (oaf-ui#61)", async () => {
  const { fake } = operatorFake();
  await open(fake);
  const nav = screen.getByRole("navigation", { name: "Server sections" });
  const links = within(nav)
    .getAllByRole("link")
    .map((a) => a.textContent);
  expect(links.indexOf("Keys")).toBe(links.indexOf("Egress") + 1);
  expect(within(nav).getByRole("link", { name: "Keys" })).toHaveAttribute("aria-current", "page");
});

test("health and the master keys, newest first, with Destroy only on a retired key (oaf-ui#61)", async () => {
  const { fake, keys } = operatorFake();
  fake.pastRetention.add(keys.retired);
  await open(fake);
  const health = await screen.findByRole("region", { name: "Health" });
  expect(within(health).getByText("Readable")).toBeVisible();
  expect(within(health).getByText("Confirmed on Dec 12, 2026")).toBeVisible();
  expect(within(health).getByText("None in progress")).toBeVisible();
  const list = screen.getByRole("region", { name: "Master keys" });
  const rows = within(list).getAllByRole("listitem");
  expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual([`master-key-${keys.active}`, `master-key-${keys.retired}`, `master-key-${keys.destroyed}`]);
  expect(within(rows[0]).getByText("Active")).toBeVisible();
  expect(within(rows[1]).getByText("Retired on Dec 2, 2026. Old enough to destroy")).toBeVisible();
  expect(within(rows[2]).getByText("Opens nothing any more")).toBeVisible();
  expect(within(list).getAllByRole("button")).toHaveLength(1);
  expect(within(rows[1]).getByRole("button", { name: `Destroy ${keys.retired}…` })).toBeVisible();
});

test("rotating the installation key sends at once, with no dialog (oaf-ui#61)", async () => {
  const { fake } = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Rotate installation key" }));
  expect(await screen.findByText("The installation key is rotated.")).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(fake.installationRotations).toBe(1);
});

test("rotating the master key asks first; Cancel sends nothing and gives focus back (oaf-ui#61)", async () => {
  const { fake, keys } = operatorFake();
  const user = await open(fake);
  const rotate = screen.getByRole("button", { name: "Rotate master key…" });
  await user.click(rotate);
  const dialog = await screen.findByRole("dialog", { name: "Rotate the master key?" });
  expect(within(dialog).getByText(new RegExp(`${keys.active} is retired`))).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(fake.requestsTo("/v1/operator/vault/master-key-rotations", "POST")).toHaveLength(0);
  await waitFor(() => expect(rotate).toHaveFocus());
});

test("a master rotation shows the new key, the rows left, and asks for a new backup (oaf-ui#61)", async () => {
  const { fake, keys } = operatorFake();
  fake.rotationStep = 0;
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Rotate master key…" }));
  const dialog = await screen.findByRole("dialog", { name: "Rotate the master key?" });
  await user.click(within(dialog).getByRole("button", { name: "Rotate master key" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  const fresh = fake.masterKeys.find((k) => k.state === "active")!.key_id;
  expect(fresh).not.toBe(keys.active);
  expect(await screen.findByText(`${fresh} is the active master key. Back it up below.`)).toBeVisible();
  expect(await screen.findByRole("heading", { name: `${fresh} is active. Secrets are being re-encrypted` })).toBeVisible();
  expect(screen.getByText("3,100 secrets left on the old key. You can leave this page: it carries on in the background.")).toBeVisible();
  expect(screen.getByRole("progressbar", { name: "Rotation" })).toHaveAttribute("aria-valuemax", "3100");
  expect(screen.getByTestId("backup-needed")).toHaveTextContent(`Back up ${fresh} now: your earlier backup does not open it.`);
  expect(screen.getByRole("button", { name: "Back up new key" })).toBeVisible();
  // A second master rotation waits for this one, and says why.
  expect(screen.getByRole("button", { name: "Rotate master key…" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("A rotation is running. Rotate again once it has finished.")).toBeInTheDocument();
  // The key it retired cannot be destroyed while rows are on it.
  const retiredRow = screen.getByTestId(`master-key-${keys.active}`);
  expect(within(retiredRow).getByText("Retired")).toBeVisible();
});

test("destroying asks with no undo; a confirmed destruction marks the key destroyed (oaf-ui#61)", async () => {
  const { fake, keys } = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: `Destroy ${keys.retired}…` }));
  const dialog = await screen.findByRole("dialog", { name: `Destroy key ${keys.retired}?` });
  expect(within(dialog).getByText("Nothing encrypted with it can ever be opened again, not even from an old backup. This cannot be undone.")).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "Destroy key" }));
  expect(await screen.findByText(`${keys.retired} is destroyed.`)).toBeVisible();
  const row = await screen.findByTestId(`master-key-${keys.retired}`);
  await waitFor(() => expect(within(row).getByText("Destroyed")).toBeVisible());
  expect(within(row).queryByRole("button")).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("heading", { name: "Master keys" })).toHaveFocus());
});

test("a refused destruction says what is still needed, in words, and OK is the way out (oaf-ui#61)", async () => {
  const { fake, keys } = operatorFake({ backupConfirmed: false });
  fake.destroyWaits.set(keys.retired, ["retention_elapsed"]);
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: `Destroy ${keys.retired}…` }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Destroy key" }));
  const refused = await within(dialog).findByTestId("destroy-refused");
  expect(refused).toHaveTextContent("This old key cannot be destroyed yet.");
  expect(within(refused).getAllByRole("listitem").map((li) => li.textContent)).toEqual([`Confirm the backup of the active key, ${keys.active}.`, "The retention period must pass."]);
  expect(within(dialog).queryByRole("button", { name: "Destroy key" })).not.toBeInTheDocument();
  const ok = within(dialog).getByRole("button", { name: "OK" });
  await waitFor(() => expect(ok).toHaveFocus());
  await user.click(ok);
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(within(screen.getByTestId(`master-key-${keys.retired}`)).getByText("Retired")).toBeVisible();
});

test("refusal words: the failing list of the one refusal that carries it, a word unknown kept as sent", () => {
  const body = (code: string, details: Record<string, unknown>) => ({ error: { code, message: "", message_key: code, request_id: "req_1", details } });
  expect(refusalWords(body("vault.destroy_condition_not_met", { failing: ["zero_rows", "some_new_word"] }))).toEqual(["zero_rows", "some_new_word"]);
  expect(refusalWords(body("vault.destroy_condition_not_met", {}))).toEqual([]);
  expect(refusalWords(body("vault.key_not_found", { failing: ["zero_rows"] }))).toBeNull();
});

test("an active key without a confirmed backup offers the backup in place (oaf-ui#61)", async () => {
  const { fake, keys } = operatorFake({ backupConfirmed: false });
  const user = await open(fake);
  expect(within(screen.getByRole("region", { name: "Health" })).getByText("Not confirmed: back it up before destroying the old one")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Back up new key" }));
  const passphrase = screen.getByLabelText("Passphrase for the backup");
  expect(passphrase).toHaveFocus();
  expect(screen.getByLabelText("Check the backup file")).toBeDisabled();
  await user.type(passphrase, "a long backup passphrase");
  await user.click(screen.getByRole("button", { name: "Download backup" }));
  expect(await screen.findByText(`Downloaded ${keys.active}.sealed. Now choose that file to prove it opens.`)).toBeVisible();
  expect(fake.requestsTo(`/v1/operator/vault/master-keys/${keys.active}/sealed-backup`, "POST").at(-1)?.body).toEqual({ passphrase: "a long backup passphrase" });
  expect(screen.getByLabelText("Check the backup file")).toBeEnabled();
});

test("Spanish: the section, the dialog and the refusal read in Spanish (oaf-ui#61)", async () => {
  await act(() => i18n.changeLanguage("es"));
  const { fake, keys } = operatorFake({ backupConfirmed: false });
  await renderSignedIn(fake, () => <OperatorConsole path="/operator/keys" />);
  await screen.findByRole("heading", { name: "Claves de cifrado" });
  const user = userEvent.setup();
  expect(within(screen.getByRole("navigation", { name: "Secciones del servidor" })).getByRole("link", { name: "Claves" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("button", { name: "Rotar clave de instalación" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: `Destruir ${keys.retired}…` }));
  const dialog = await screen.findByRole("dialog", { name: `¿Destruir la clave ${keys.retired}?` });
  await user.click(within(dialog).getByRole("button", { name: "Destruir clave" }));
  const refused = await within(dialog).findByTestId("destroy-refused");
  expect(refused).toHaveTextContent("Todavía no se puede destruir esta clave antigua.");
  expect(within(refused).getByText(`Confirmar el respaldo de la clave activa, ${keys.active}.`)).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Entendido" })).toBeVisible();
});
