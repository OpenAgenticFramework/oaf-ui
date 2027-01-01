// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import OperatorConsole from "./OperatorConsole";
import { originProblem } from "./PublicOrigins";

const HERE = window.location.origin;
const LAN = "http://oaf.lan:8080";

function operatorFake(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  fake.publicOrigins = { api_public_origin: "https://api.acme.example", ui_origins: [HERE, LAN] };
  return fake;
}

async function open(fake: FakeApi) {
  await renderSignedIn(fake, () => <OperatorConsole path="/operator/addresses" />);
  expect(await screen.findByRole("heading", { name: "Public addresses", level: 2 })).toBeVisible();
  await screen.findByRole("button", { name: "Save addresses" });
  return userEvent.setup();
}

test("oaf-api's origin grammar, with the first thing to fix named", () => {
  expect(originProblem("https://oaf.acme.example")).toBeNull();
  expect(originProblem("http://oaf.lan:8080")).toBeNull();
  expect(originProblem("")).toBe("blank");
  expect(originProblem("oaf.acme.example")).toBe("scheme");
  expect(originProblem("https://OAF.acme.example")).toBe("upper");
  expect(originProblem("https://oaf.acme.example/")).toBe("path");
  expect(originProblem("https://oaf.acme.example/app")).toBe("path");
  expect(originProblem("https://*.acme.example")).toBe("invalid");
  expect(originProblem("http://[::1]:8000")).toBe("invalid");
  expect(originProblem("https://oaf.acme.example:70000")).toBe("invalid");
  // Recorded by oaf-api, but a browser never sends the default port, so it would never match.
  expect(originProblem("https://oaf.acme.example:443")).toBe("default_port");
  expect(originProblem("http://oaf.lan:80")).toBe("default_port");
  expect(originProblem("https://oaf.acme.example:8443")).toBeNull();
});

test("Server, Addresses shows the API address, the interface addresses and the standing warnings (oaf-ui#61)", async () => {
  const fake = operatorFake();
  await open(fake);
  expect(within(screen.getByRole("navigation", { name: "Server sections" })).getByRole("link", { name: "Addresses" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("textbox", { name: "API address" })).toHaveValue("https://api.acme.example");
  expect(screen.getByRole("textbox", { name: "Interface address 2" })).toHaveValue(LAN);
  // http on one address, and the interface on another site than the API's: both said, in one standing note.
  const note = screen.getByRole("note");
  expect(note).toHaveTextContent("Two things to check about these addresses");
  expect(note).toHaveTextContent("An address uses http, not https.");
  expect(note).toHaveTextContent("The interface and the API are on different sites.");
});

test("one warning alone titles the note (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.publicOrigins = { api_public_origin: "http://api.acme.example", ui_origins: ["http://oaf.acme.example"] };
  await open(fake);
  expect(screen.getByRole("note")).toHaveTextContent(/^An address uses http, not httpsSessions travel/);
});

test("the address this page is open from has no Remove, and says why (oaf-ui#61)", async () => {
  await open(operatorFake());
  const here = screen.getByTestId("origin-here");
  expect(here).toHaveTextContent(HERE);
  expect(here).toHaveTextContent("You are using it now");
  expect(within(here).queryByRole("button")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: `Remove ${HERE}` })).not.toBeInTheDocument();
  expect(screen.getByText(/you would lose access from this page/)).toBeVisible();
});

test("adding an address saves straight away, the whole pair sent (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Add address" }));
  const added = screen.getByRole("textbox", { name: "Interface address 3" });
  expect(added).toHaveFocus();
  await user.type(added, "https://oaf.acme.example");
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  expect(await screen.findByText("Addresses saved.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/origins", "PUT").at(-1)?.body).toEqual({ api_public_origin: "https://api.acme.example", ui_origins: [HERE, LAN, "https://oaf.acme.example"] });
  expect(screen.queryByTestId("origins-review")).not.toBeInTheDocument();
});

test("what the server refuses is said at the field, and nothing is sent (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Add address" }));
  const added = screen.getByRole("textbox", { name: "Interface address 3" });
  await user.type(added, "https://OAF.acme.example/");
  await user.tab();
  expect(await screen.findByText("Use lower case: browsers send the address in lower case.")).toBeVisible();
  expect(added).toHaveAttribute("aria-invalid", "true");
  await user.clear(added);
  await user.type(added, LAN);
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  expect(await screen.findByText("This address is already in the list.")).toBeVisible();
  expect(added).toHaveFocus();
  expect(fake.requestsTo("/v1/operator/origins", "PUT")).toHaveLength(0);
});

test("removing an address is reviewed in the page before it is saved, and Keep editing sends nothing (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: `Remove ${LAN}` }));
  expect(screen.queryByRole("textbox", { name: "Interface address 2" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  const review = screen.getByRole("group", { name: "Review before saving" });
  expect(within(review).getByRole("heading", { name: "Review before saving" })).toHaveFocus();
  expect(review).toHaveTextContent(LAN);
  expect(review).toHaveTextContent(`Anyone who opens the interface from ${LAN} will no longer be able to use it.`);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(fake.requestsTo("/v1/operator/origins", "PUT")).toHaveLength(0);
  await user.click(within(review).getByRole("button", { name: "Keep editing" }));
  expect(screen.queryByTestId("origins-review")).not.toBeInTheDocument();
  // The keyboard stays where the review was, on Save addresses, not at the top of the page (review P2-1).
  expect(screen.getByRole("button", { name: "Save addresses" })).toHaveFocus();
  expect(fake.requestsTo("/v1/operator/origins", "PUT")).toHaveLength(0);

  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  await user.click(within(screen.getByRole("group", { name: "Review before saving" })).getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Addresses saved.")).toBeVisible();
  expect(fake.publicOrigins?.ui_origins).toEqual([HERE]);
  // Saved: the form starts again from what the server answered, with no review and no trace of the removed address.
  expect(screen.queryByTestId("origins-review")).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue(LAN)).not.toBeInTheDocument();
  expect(screen.getAllByRole("textbox")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Save addresses" })).toHaveFocus();
});

test("changing the API address names the sign-in providers that need the new return address (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.signInProviders = ["google", "microsoft"];
  const user = await open(fake);
  const api = screen.getByRole("textbox", { name: "API address" });
  await user.clear(api);
  await user.type(api, "https://api.oaf.acme.example");
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  const review = screen.getByRole("group", { name: "Review before saving" });
  expect(review).toHaveTextContent("https://api.acme.example → https://api.oaf.acme.example");
  expect(review).toHaveTextContent("Google and Microsoft send people back to the API address. Register the new return address with each of them");
  // OAuth connections return to the API address too (oaf-api `m05_tools/oauth.py`).
  expect(review).toHaveTextContent("Connections that sign in with OAuth need the new return address too.");
  // Editing again closes the review: it described a change that is no longer the one on screen.
  await user.type(api, "x");
  expect(screen.queryByTestId("origins-review")).not.toBeInTheDocument();
});

test("one provider is named with a singular verb, and an unread provider list is not said to be empty (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.signInProviders = ["google"];
  const user = await open(fake);
  const api = screen.getByRole("textbox", { name: "API address" });
  await user.clear(api);
  await user.type(api, "https://api.oaf.acme.example");
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  expect(screen.getByTestId("origins-review")).toHaveTextContent("Google sends people back to the API address. Register the new return address with it");
});

test("when the providers cannot be read, the review does not say none are set up (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.signInProviders = ["google"];
  fake.failNext("GET", "/v1/operator/sign-in-settings", 500, "platform.internal");
  const user = await open(fake);
  const api = screen.getByRole("textbox", { name: "API address" });
  await user.clear(api);
  await user.type(api, "https://api.oaf.acme.example");
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  const review = screen.getByTestId("origins-review");
  expect(review).toHaveTextContent("Sign-in providers that are set up send people back to the API address");
  expect(review).not.toHaveTextContent("you set up later");
});

test("the first interface address is marked, and the review says where sign-in and emailed links move to (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.publicOrigins = { api_public_origin: "https://api.acme.example", ui_origins: [LAN, HERE] };
  const user = await open(fake);
  const first = "Sign-in with a provider and emailed links (invitations, password resets) use the first address.";
  expect(screen.getByRole("textbox", { name: "Interface address 1" })).toHaveAccessibleDescription(first);
  await user.click(screen.getByRole("button", { name: `Remove ${LAN}` }));
  // The page's own address is now first, and carries the note.
  expect(screen.getByTestId("origin-here").parentElement).toHaveTextContent(first);
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  expect(screen.getByTestId("origins-review")).toHaveTextContent(`Sign-in with a provider and emailed links will use ${HERE} from now on.`);
});

test("removing every interface address says that provider sign-in and emailed links stop working (oaf-ui#61)", async () => {
  const fake = operatorFake();
  // Opened from an address that is not listed, so no row is kept.
  fake.publicOrigins = { api_public_origin: "https://api.acme.example", ui_origins: [LAN] };
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: `Remove ${LAN}` }));
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  expect(screen.getByTestId("origins-review")).toHaveTextContent("With no interface address, signing in with a provider stops working and emailed links have no address to open.");
  expect(fake.requestsTo("/v1/operator/origins", "PUT")).toHaveLength(0);
});

test("typing the page's own address in a new row keeps it editable and says it is already listed (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Add address" }));
  const row = screen.getByRole("textbox", { name: "Interface address 3" });
  await user.type(row, HERE);
  // Still an input with Remove, and focus did not fall out of the page (review P1-2).
  expect(row).toBeInTheDocument();
  expect(row).toHaveFocus();
  expect(screen.getAllByTestId("origin-here")).toHaveLength(1);
  expect(screen.getByRole("button", { name: `Remove ${HERE}` })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  expect(row).toHaveFocus();
  expect(row).toHaveAccessibleDescription(expect.stringContaining("This address is already in the list."));
  expect(fake.requestsTo("/v1/operator/origins", "PUT")).toHaveLength(0);
  await user.click(screen.getByRole("button", { name: `Remove ${HERE}` }));
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  expect(await screen.findByText("Addresses saved.")).toBeVisible();
});

test("the page's own address typed into a row above the kept row is flagged there, and Save focuses it (review-439b)", async () => {
  const fake = operatorFake();
  fake.publicOrigins = { api_public_origin: "https://api.acme.example", ui_origins: [LAN, HERE] };
  const user = await open(fake);
  const first = screen.getByRole("textbox", { name: "Interface address 1" });
  await user.clear(first);
  await user.type(first, HERE);
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  // The kept row is text and cannot be fixed, so the editable row carries the repeat, whatever the order.
  expect(first).toHaveFocus();
  expect(first).toHaveAccessibleDescription(expect.stringContaining("This address is already in the list."));
  expect(screen.queryByTestId("origins-review")).not.toBeInTheDocument();
  expect(fake.requestsTo("/v1/operator/origins", "PUT")).toHaveLength(0);
});

test("putting another address first is reviewed, because sign-in and emailed links move with it (review-439b)", async () => {
  const fake = operatorFake();
  // Opened from an address that is not listed, so every row is editable.
  fake.publicOrigins = { api_public_origin: "https://api.acme.example", ui_origins: [LAN, "https://b.acme.example"] };
  const user = await open(fake);
  const first = screen.getByRole("textbox", { name: "Interface address 1" });
  await user.clear(first);
  await user.type(first, "https://c.acme.example");
  await user.click(screen.getByRole("button", { name: "Add address" }));
  await user.type(screen.getByRole("textbox", { name: "Interface address 3" }), LAN);
  // Nothing is dropped, only the first address changed: still reviewed.
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  const review = screen.getByRole("group", { name: "Review before saving" });
  expect(review).toHaveTextContent("Sign-in with a provider and emailed links will use https://c.acme.example from now on.");
  expect(fake.requestsTo("/v1/operator/origins", "PUT")).toHaveLength(0);
  await user.click(within(review).getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Addresses saved.")).toBeVisible();
  expect(fake.publicOrigins?.ui_origins).toEqual(["https://c.acme.example", "https://b.acme.example", LAN]);
});

test("a list past the 32-address limit points at the first row that does not fit (review-439b)", async () => {
  const fake = operatorFake();
  fake.publicOrigins = { api_public_origin: "https://api.acme.example", ui_origins: Array.from({ length: 33 }, (_, i) => `https://oaf${i + 1}.acme.example`) };
  const user = await open(fake);
  expect(screen.getByRole("button", { name: "Add address" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  const extra = screen.getByRole("textbox", { name: "Interface address 33" });
  expect(extra).toHaveFocus();
  expect(extra).toHaveAccessibleDescription(expect.stringContaining("Only 32 addresses fit. Remove this one or another."));
  expect(screen.getByRole("textbox", { name: "Interface address 32" })).not.toHaveAccessibleDescription(expect.stringContaining("Only 32"));
  expect(fake.requestsTo("/v1/operator/origins", "PUT")).toHaveLength(0);
});

test("a refusal from the server is shown, and the form keeps what was typed (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.failNext("PUT", "/v1/operator/origins", 400, "setup.origin_invalid");
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Add address" }));
  await user.type(screen.getByRole("textbox", { name: "Interface address 3" }), "https://oaf.acme.example");
  await user.click(screen.getByRole("button", { name: "Save addresses" }));
  expect(await screen.findByText("This address is not valid. Use a full address such as https://ui.example.com.")).toBeVisible();
  expect(screen.getByRole("textbox", { name: "Interface address 3" })).toHaveValue("https://oaf.acme.example");
});

test("Addresses reads in Spanish (oaf-ui#61)", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = operatorFake();
    fake.me = { ...fake.me, language: "es" };
    await renderSignedIn(fake, () => <OperatorConsole path="/operator/addresses" />);
    expect(await screen.findByRole("heading", { name: "Direcciones públicas", level: 2 })).toBeVisible();
    expect(within(screen.getByRole("navigation", { name: "Secciones del servidor" })).getByRole("link", { name: "Direcciones" })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("textbox", { name: "Dirección de la API" })).toBeVisible();
    expect(screen.getByText("La estás usando ahora")).toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: `Quitar ${LAN}` }));
    await user.click(screen.getByRole("button", { name: "Guardar direcciones" }));
    const review = screen.getByRole("group", { name: "Revisa antes de guardar" });
    expect(review).toHaveTextContent(`Quien abra la interfaz desde ${LAN} dejará de poder usarla.`);
    expect(within(review).getByRole("button", { name: "Seguir editando" })).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});
