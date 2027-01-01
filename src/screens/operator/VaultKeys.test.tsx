// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import OperatorConsole from "./OperatorConsole";
import { passStopped, refusalWords } from "./VaultKeys";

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
  expect(within(rows[1]).getByText("Retired on Dec 2, 2026. Past the retention period")).toBeVisible();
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
  // A file kept from an earlier download (before a reload) can be checked without downloading again, as in setup.
  expect(screen.getByLabelText("Check the backup file")).toBeEnabled();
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

test("the backup keeps what was typed when the rotation ends mid-backup (review-443 P1-1)", async () => {
  const { fake } = operatorFake();
  fake.rotationStep = 3100;
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Rotate master key…" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Rotate master key" }));
  await user.click(await screen.findByRole("button", { name: "Back up new key" }));
  await user.type(screen.getByLabelText("Passphrase for the backup"), "typed during the rotation");
  expect(screen.getByRole("heading", { name: /Secrets are being re-encrypted/ })).toBeVisible();
  // The next read of the progress finds no rows left: the rotation card goes, the backup stays as it was.
  await waitFor(() => expect(screen.queryByRole("heading", { name: /Secrets are being re-encrypted/ })).not.toBeInTheDocument(), { timeout: 6000 });
  expect(screen.getByLabelText("Passphrase for the backup")).toHaveValue("typed during the rotation");
  expect(screen.getByLabelText("Passphrase for the backup")).toHaveFocus();
}, 10_000);

test("a pass that left damaged rows says so, stops saying it carries on, and stops reading (review-443 P2-1)", async () => {
  const { fake, keys } = operatorFake();
  fake.rotationStep = 0;
  fake.masterRotation = { retired: keys.retired, rows_left: 3, started_at: "2026-12-31T09:00:00.000Z", damaged_rows: 3 };
  await open(fake);
  const health = await screen.findByRole("region", { name: "Health" });
  expect(await within(health).findByText("Stopped: 3 secrets could not be re-encrypted")).toBeVisible();
  expect(screen.getByRole("heading", { name: `${keys.active} is active. Some secrets could not be re-encrypted` })).toBeVisible();
  expect(screen.getByText(/3 secrets could not be re-encrypted and keep the old key in use\. The daily maintenance tries again/)).toBeVisible();
  expect(screen.queryByText(/carries on in the background/)).not.toBeInTheDocument();
  expect(screen.getByText("Secrets are still on the old key. Rotate again once they are repaired.")).toBeInTheDocument();
  const reads = fake.requestsTo("/v1/operator/vault/master-key-rotations/current", "GET").length;
  await new Promise((r) => setTimeout(r, 3500));
  expect(fake.requestsTo("/v1/operator/vault/master-key-rotations/current", "GET")).toHaveLength(reads);
}, 10_000);

test("editing the passphrase after the download warns, as setup step 3 does (review-443 P2-2)", async () => {
  const { fake } = operatorFake({ backupConfirmed: false });
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Back up new key" }));
  await user.type(screen.getByLabelText("Passphrase for the backup"), "a long backup passphrase");
  await user.click(screen.getByRole("button", { name: "Download backup" }));
  await screen.findByText(/Now choose that file/);
  expect(screen.queryByTestId("passphrase-changed")).not.toBeInTheDocument();
  await user.type(screen.getByLabelText("Passphrase for the backup"), "!");
  expect(screen.getByTestId("passphrase-changed")).toHaveTextContent("The passphrase has changed since the download.");
});

test("a master rotation that succeeded is reported as done even if reading the new key fails (review-443 P2-3)", async () => {
  const { fake } = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Rotate master key…" }));
  const dialog = await screen.findByRole("dialog");
  fake.failNext("GET", "/v1/operator/vault", 500, "platform.internal");
  await user.click(within(dialog).getByRole("button", { name: "Rotate master key" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(await screen.findByText("The master key is rotated. Back up the new key below.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/vault/master-key-rotations", "POST")).toHaveLength(1);
});

test("the notice's live region is in the page, empty, before anything happens (review-443 P3-1)", async () => {
  const { fake } = operatorFake();
  const user = await open(fake);
  const notice = screen.getByTestId("keys-notice");
  expect(notice).toHaveAttribute("role", "status");
  expect(notice).toBeEmptyDOMElement();
  await user.click(screen.getByRole("button", { name: "Rotate installation key" }));
  await waitFor(() => expect(notice).toHaveTextContent("The installation key is rotated."));
});

test("a rotation that cannot be read says so, with Try again, and holds the master rotation (review-443 P3-2)", async () => {
  const { fake } = operatorFake();
  fake.failNext("GET", "/v1/operator/vault/master-key-rotations/current", 500, "platform.internal");
  const user = await open(fake);
  const health = screen.getByRole("region", { name: "Health" });
  expect(await within(health).findByText("Cannot be read right now")).toBeVisible();
  expect(within(health).queryByText("None in progress")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Rotate master key…" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("Whether a rotation is running cannot be read right now.")).toBeInTheDocument();
  await user.click(within(health).getByRole("button", { name: "Try again" }));
  expect(await within(health).findByText("None in progress")).toBeVisible();
  expect(screen.getByRole("button", { name: "Rotate master key…" })).not.toHaveAttribute("aria-disabled");
});

test("a server that cannot hand out a backup file says why instead of the form (review-443 P3-5)", async () => {
  const { fake, keys } = operatorFake({ backupConfirmed: false });
  // On a key service the download answers `vault.key_not_found` for the active key (oaf-api `lifecycle.py`).
  fake.failNext("POST", `/v1/operator/vault/master-keys/${keys.active}/sealed-backup`, 404, "vault.key_not_found");
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Back up new key" }));
  await user.type(screen.getByLabelText("Passphrase for the backup"), "a long backup passphrase");
  await user.click(screen.getByRole("button", { name: "Download backup" }));
  expect(await screen.findByTestId("backup-no-file")).toHaveTextContent(`This server cannot hand out a backup file of ${keys.active}.`);
  expect(screen.queryByLabelText("Passphrase for the backup")).not.toBeInTheDocument();
});

test("with no active key both rotations say why they cannot be used (review-443 P3-7)", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  await open(fake);
  for (const name of ["Rotate master key…", "Rotate installation key"]) expect(screen.getByRole("button", { name })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getAllByText("There is no active key.")).toHaveLength(2);
});

test("damage found while the pass runs is a note, and the rows left keep being read (review-443b P2-1)", async () => {
  const { fake, keys } = operatorFake();
  fake.rotationStep = 1000;
  // oaf-api's shape mid-pass: the live stats count a damaged row while most rows are still to do (`rotation.py`).
  fake.masterRotation = { retired: keys.retired, rows_left: 4100, started_at: "2026-12-31T09:00:00.000Z", damaged_rows: 1 };
  await open(fake);
  const health = screen.getByRole("region", { name: "Health" });
  expect(await within(health).findByText("Re-encrypting: 3,100 secrets left")).toBeVisible();
  expect(within(health).queryByText(/Stopped/)).not.toBeInTheDocument();
  expect(screen.getByTestId("damaged-so-far")).toHaveTextContent("1 secret could not be re-encrypted so far. The rotation carries on with the rest.");
  expect(screen.getByText(/carries on in the background/)).toBeVisible();
  // Still read every few seconds: the count goes down.
  expect(await within(health).findByText("Re-encrypting: 2,100 secrets left", {}, { timeout: 5000 })).toBeVisible();
}, 10_000);

test("a pass has stopped only when every row left is a damaged one", () => {
  const at = "2026-12-31T09:00:00.000Z";
  expect(passStopped({ kind: "master", rows_left: 2000, damaged_rows: 1, started_at: at })).toBe(false);
  expect(passStopped({ kind: "master", rows_left: 2000, damaged_rows: 0, started_at: at })).toBe(false);
  expect(passStopped({ kind: "master", rows_left: 3, damaged_rows: 3, started_at: at })).toBe(true);
});

test("a key rotated by another session is not called a key service's: the page shows the new key (review-443b P3-1)", async () => {
  const { fake, keys } = operatorFake({ backupConfirmed: false });
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Back up new key" }));
  await user.type(screen.getByLabelText("Passphrase for the backup"), "a long backup passphrase");
  // Another operator session rotates meanwhile: this key is retired, so its download is `vault.key_not_found`.
  const old = fake.masterKeys.find((k) => k.key_id === keys.active)!;
  Object.assign(old, { state: "retired", retired_at: "2027-01-01T09:00:00.000Z" });
  fake.masterKeys.push({ key_id: "mk-0000000000ff", state: "active", backup_confirmed_at: null, retired_at: null });
  await user.click(screen.getByRole("button", { name: "Download backup" }));
  expect(await screen.findByTestId("backup-needed")).toHaveTextContent("Back up mk-0000000000ff now");
  expect(screen.queryByTestId("backup-no-file")).not.toBeInTheDocument();
  expect(screen.getByTestId("master-key-mk-0000000000ff")).toBeInTheDocument();
});

test("the no-file words take the focus from the Download button they replace (review-443b P3-1)", async () => {
  const { fake, keys } = operatorFake({ backupConfirmed: false });
  fake.failNext("POST", `/v1/operator/vault/master-keys/${keys.active}/sealed-backup`, 404, "vault.key_not_found");
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Back up new key" }));
  await user.type(screen.getByLabelText("Passphrase for the backup"), "a long backup passphrase");
  await user.click(screen.getByRole("button", { name: "Download backup" }));
  const words = await screen.findByTestId("backup-no-file");
  expect(words).toHaveAttribute("role", "status");
  await waitFor(() => expect(words).toHaveFocus());
});
