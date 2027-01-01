// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { FakeApi, type FakeMe } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import ExportData, { exportStorageKey } from "./ExportData";
import Settings from "./Settings";

/** The visible state box's words, not the live region's copy of them. */
const STATE_TEXT = "[data-export-state] p";

function fakeAs(role: FakeMe["role"], language: "en" | "es" = "en"): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role, language };
  return fake;
}

/** The links the page sent the browser to. */
function followed(): string[] {
  const links: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    links.push(this.href);
  });
  return links;
}

test("Export data is the owner's section, just before Delete workspace; an admin has neither and its address opens General", async () => {
  const owner = await renderSignedIn(fakeAs("owner"), () => <Settings path="/settings/export" />);
  const sections = await screen.findByRole("navigation", { name: "Settings sections" });
  const names = within(sections).getAllByRole("link").map((l) => l.textContent);
  expect(names.slice(-2)).toEqual(["Export data", "Delete workspace"]);
  expect(within(sections).getByRole("link", { name: "Export data" })).toHaveAttribute("aria-current", "page");
  owner.unmount();

  for (const role of ["admin", "builder", "viewer"] as const) {
    const fake = fakeAs(role);
    const view = await renderSignedIn(fake, () => <Settings path="/settings/export" />);
    expect(await screen.findByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Export data" })).toBeNull();
    expect(fake.requestsTo("/v1/tenant/exports")).toEqual([]);
    view.unmount();
  }
});

test("what the file holds and leaves out is said before the button; an export is prepared, waited for and downloaded with a new link each time", async () => {
  const fake = fakeAs("owner");
  const links = followed();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <ExportData pollMs={5} />);

  const includes = await screen.findByRole("list", { name: "What it includes" });
  expect(includes).toHaveTextContent("Each person: name, email, language and role");
  expect(screen.getByRole("list", { name: "What it leaves out" })).toHaveTextContent("Connection keys and secrets: only their id");
  const prepare = screen.getByRole("button", { name: "Prepare export" });
  expect(includes.compareDocumentPosition(prepare) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  fake.exports.finishes = false;
  await user.click(prepare);
  expect(await screen.findByText("Preparing the export", { selector: STATE_TEXT })).toBeVisible();
  expect(screen.getByText(/^Started /)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Prepare export" })).toBeNull();
  // Kept in this browser, for this workspace, so a reload finds it.
  const kept = JSON.parse(localStorage.getItem(exportStorageKey("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"))!);
  expect(kept.id).toBe(fake.exports.exports[0].id);

  fake.exports.finishes = true;
  expect(await screen.findByText("The export is ready", { selector: STATE_TEXT })).toBeVisible();
  expect(screen.getByText("It holds every person's email. Keep it where only the right people can see it.")).toBeVisible();
  const reads = fake.requestsTo(`/v1/tenant/exports/${kept.id}`, "GET").length;
  await user.click(screen.getByRole("button", { name: "Download (.jsonl)" }));
  await waitFor(() => expect(links).toHaveLength(1));
  await user.click(screen.getByRole("button", { name: "Download (.jsonl)" }));
  await waitFor(() => expect(links).toHaveLength(2));
  // Each download read the export again, for a link of its own, on the API's origin.
  expect(fake.requestsTo(`/v1/tenant/exports/${kept.id}`, "GET").length).toBe(reads + 2);
  expect(links[0]).not.toBe(links[1]);
  expect(new URL(links[0]).origin).toBe(new URL(fake.baseUrl).origin);
  // Done: shown on this visit and forgotten, so the next visit offers a new export instead of an old result.
  expect(localStorage.getItem(exportStorageKey("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"))).toBeNull();
  // The live line is filled a moment after the state changes (`LiveSentence`), so it is waited for, as below.
  await waitFor(() => expect(screen.getByTestId("export-said")).toHaveTextContent("The export is ready"));
});

test("a read that fails for another reason than not found keeps the way to start a new export", async () => {
  const fake = fakeAs("owner");
  const running = fake.exports.plant("running");
  fake.exports.finishes = false;
  localStorage.setItem(exportStorageKey("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"), JSON.stringify({ id: running.id, started_at: "2027-01-01T10:00:00.000Z" }));
  fake.failNext("GET", `/v1/tenant/exports/${running.id}`, 503, "platform.unavailable");
  await renderSignedIn(fake, () => <ExportData pollMs={5} />);
  expect(await screen.findByRole("button", { name: "Prepare export" })).toBeVisible();
  expect(screen.queryByText("Preparing the export", { selector: STATE_TEXT })).toBeNull();
});

test("the export this browser started is found again when the section opens", async () => {
  const fake = fakeAs("owner");
  const running = fake.exports.plant("running");
  fake.exports.finishes = false;
  localStorage.setItem(exportStorageKey("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"), JSON.stringify({ id: running.id, started_at: "2027-01-01T10:00:00.000Z" }));
  await renderSignedIn(fake, () => <ExportData pollMs={5} />);
  expect(await screen.findByText("Preparing the export", { selector: STATE_TEXT })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Prepare export" })).toBeNull();
});

test("one started elsewhere is said by the service's words and what it likely means", async () => {
  const fake = fakeAs("owner");
  fake.exports.plant("running");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <ExportData pollMs={5} />);
  await user.click(await screen.findByRole("button", { name: "Prepare export" }));
  expect(await screen.findByText("An export is already being prepared.")).toBeVisible();
  expect(screen.getByText(/You may have started it in another window or browser/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Prepare export" })).toBeVisible();
});

test("a failed export says why and offers to try again; a kept id the service no longer knows is forgotten", async () => {
  const fake = fakeAs("owner");
  fake.exports.outcome = { state: "failed", error_key: "file.too_large" };
  const user = userEvent.setup();
  const view = await renderSignedIn(fake, () => <ExportData pollMs={5} />);
  await user.click(await screen.findByRole("button", { name: "Prepare export" }));
  await waitFor(() => expect(screen.getByTestId("export-said")).toHaveTextContent("The export could not be prepared"));
  const failed = document.querySelector<HTMLElement>("[data-export-state=failed]")!;
  // Shown on this visit, not kept for the next one.
  expect(localStorage.getItem(exportStorageKey("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"))).toBeNull();
  expect(failed).toHaveTextContent("The export could not be prepared");
  expect(failed).toHaveTextContent("The file is larger than allowed.");
  expect(failed).toHaveTextContent("The limit is 256 MB.");
  fake.exports.outcome = { state: "done" };
  await user.click(within(failed).getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("The export is ready", { selector: STATE_TEXT })).toBeVisible();
  view.unmount();

  localStorage.setItem(exportStorageKey("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"), JSON.stringify({ id: "exp_unknown", started_at: "2027-01-01T10:00:00.000Z" }));
  await renderSignedIn(fake, () => <ExportData pollMs={5} />);
  expect(await screen.findByText("The export this browser started can no longer be read. You can prepare another.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Prepare export" })).toBeVisible();
  expect(localStorage.getItem(exportStorageKey("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"))).toBeNull();
});

test("Delete workspace points the owner to Export data first", async () => {
  await renderSignedIn(fakeAs("owner"), () => <Settings path="/settings/danger" />);
  const line = (await screen.findByText(/Before deleting it you can download a copy in/)).closest("p")!;
  expect(within(line).getByRole("link", { name: "Export data" })).toHaveAttribute("href", "/settings/export");
  // Before the button that deletes.
  const button = screen.getByRole("button", { name: "Delete workspace" });
  expect(line.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in Spanish: the lists, the button and the finished export", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = fakeAs("owner", "es");
    const user = userEvent.setup();
    const frame = await renderSignedIn(fake, () => <Settings path="/settings/export" />);
    const sections = await screen.findByRole("navigation", { name: "Secciones de la configuración" });
    expect(within(sections).getByRole("link", { name: "Exportar datos" })).toHaveAttribute("aria-current", "page");
    frame.unmount();
    await renderSignedIn(fake, () => <ExportData pollMs={5} />);
    expect(await screen.findByRole("list", { name: "Qué incluye" })).toHaveTextContent("Cada persona: nombre, correo, idioma y rol");
    expect(screen.getByRole("list", { name: "Qué no incluye" })).toHaveTextContent("Archivos subidos");
    await user.click(screen.getByRole("button", { name: "Preparar exportación" }));
    expect(await screen.findByText("La exportación está lista", { selector: STATE_TEXT })).toBeVisible();
    expect(screen.getByRole("button", { name: "Descargar (.jsonl)" })).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});
