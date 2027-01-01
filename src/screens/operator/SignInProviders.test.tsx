// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import OperatorConsole from "./OperatorConsole";
import { issuerProblem } from "./SignInProviders";

const API = "https://api.acme.example";
const TENANT = "https://login.microsoftonline.com/1f0c9a2e-6b7d-4e1a-9c3f-2d8b5e4a7c10/v2.0";

function operatorFake(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  fake.publicOrigins = { api_public_origin: API, ui_origins: [window.location.origin] };
  return fake;
}

async function open(fake: FakeApi) {
  await renderSignedIn(fake, () => <OperatorConsole path="/operator/sign-up" />);
  expect(await screen.findByRole("heading", { name: "Sign-in providers", level: 2 })).toBeVisible();
  await screen.findByRole("button", { name: "Set up Microsoft" });
  return userEvent.setup();
}

function row(name: string): HTMLElement {
  return screen.getByText(name, { selector: "span.font-medium" }).closest("li") as HTMLElement;
}

test("oaf-api's issuer rules: https for OpenID Connect, one Entra tenant or a widening word for Microsoft", () => {
  expect(issuerProblem("oidc", "https://auth.example.com/realms/oaf")).toBeNull();
  expect(issuerProblem("oidc", "")).toBe("blank");
  expect(issuerProblem("oidc", "http://auth.example.com")).toBe("https");
  expect(issuerProblem("oidc", "https://auth.example.com#x")).toBe("https");
  expect(issuerProblem("microsoft", TENANT)).toBeNull();
  expect(issuerProblem("microsoft", "https://login.microsoftonline.com/common/v2.0")).toBeNull();
  expect(issuerProblem("microsoft", "https://login.microsoftonline.com/acme/v2.0")).toBe("microsoft");
  expect(issuerProblem("microsoft", "https://auth.example.com")).toBe("microsoft");
});

test("the section is renamed Sign-in and lists the three providers with their state (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.signInProviders = ["google"];
  await open(fake);
  expect(within(screen.getByRole("navigation", { name: "Server sections" })).getByRole("link", { name: "Sign-in" })).toHaveAttribute("aria-current", "page");
  expect(row("Google")).toHaveTextContent("Configured");
  expect(row("Microsoft")).toHaveTextContent("Not configured");
  expect(row("OpenID Connect")).toHaveTextContent("Not configured");
  expect(screen.getByRole("button", { name: "Replace credentials for Google" })).toBeVisible();
  expect(screen.getByText("Removing a provider is not possible from here yet.")).toBeVisible();
  // Who may sign up is still here, above.
  expect(screen.getByRole("heading", { name: "Who can sign up" })).toBeVisible();
});

test("passing an empty field says nothing yet; a typed issuer of the wrong shape is said on leaving it, and blanks on saving", async () => {
  const user = await open(operatorFake());
  await user.click(screen.getByRole("button", { name: "Set up Microsoft" }));
  const clientId = screen.getByRole("textbox", { name: "Client ID" });
  expect(clientId).toHaveFocus();
  await user.tab();
  await user.tab();
  expect(screen.queryByText("Type the client ID.")).not.toBeInTheDocument();
  expect(screen.queryByText("Type the client secret.")).not.toBeInTheDocument();
  const issuer = screen.getByRole("textbox", { name: "Issuer" });
  await user.type(issuer, "https://login.example.com/tenant");
  await user.tab();
  expect(issuer).toHaveAccessibleDescription(expect.stringContaining("followed by the directory ID"));
  expect(screen.queryByText("Type the client ID.")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save Microsoft" }));
  expect(screen.getByText("Type the client ID.")).toBeVisible();
  expect(clientId).toHaveFocus();
});

test("setting up Microsoft shows the return address to register, checks the issuer at the field, and saves (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Set up Microsoft" }));
  const form = screen.getByRole("form", { name: "Microsoft" });
  expect(within(form).getByTestId("redirect-address")).toHaveTextContent(`${API}/v1/auth/callback/microsoft`);
  expect(within(form).getByRole("button", { name: "Copy the return address for Microsoft" })).toBeVisible();
  expect(within(form).getByText(/cannot test a provider yet/)).toBeVisible();
  const clientId = within(form).getByRole("textbox", { name: "Client ID" });
  expect(clientId).toHaveFocus();
  // Nothing typed: every field says what it needs, the first one takes the focus, nothing is sent.
  await user.click(within(form).getByRole("button", { name: "Save Microsoft" }));
  expect(clientId).toHaveFocus();
  expect(clientId).toHaveAccessibleDescription(expect.stringContaining("Type the client ID."));
  expect(fake.requestsTo("/v1/operator/sign-in/microsoft", "PUT")).toHaveLength(0);

  await user.type(clientId, "5b1e2c47-90af-4d3e-b1c2-7a9e33d0f611");
  await user.type(within(form).getByLabelText("Client secret"), "s3cret");
  const issuer = within(form).getByRole("textbox", { name: "Issuer" });
  await user.type(issuer, "https://login.microsoftonline.com/acme/v2.0");
  await user.click(within(form).getByRole("button", { name: "Save Microsoft" }));
  expect(issuer).toHaveFocus();
  expect(issuer).toHaveAccessibleDescription(expect.stringContaining("followed by the directory ID"));
  expect(fake.requestsTo("/v1/operator/sign-in/microsoft", "PUT")).toHaveLength(0);

  await user.clear(issuer);
  await user.type(issuer, TENANT);
  await user.click(within(form).getByRole("button", { name: "Save Microsoft" }));
  expect(await screen.findByText("Microsoft is set up")).toBeVisible();
  expect(screen.getByText("Check it: open a private window and sign in with Microsoft.")).toBeVisible();
  expect(fake.signInConfigs.get("microsoft")).toEqual({ client_id: "5b1e2c47-90af-4d3e-b1c2-7a9e33d0f611", client_secret: "s3cret", issuer: TENANT });
  expect(row("Microsoft")).toHaveTextContent("Configured");
  // The form is closed and the keyboard is back on the row's button.
  expect(screen.queryByRole("form", { name: "Microsoft" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Replace credentials for Microsoft" })).toHaveFocus();
});

test("Google takes no issuer, and Cancel closes without sending (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Set up Google" }));
  const form = screen.getByRole("form", { name: "Google" });
  expect(within(form).queryByRole("textbox", { name: "Issuer" })).not.toBeInTheDocument();
  // Only one form at a time.
  expect(screen.getByRole("button", { name: "Set up Microsoft" })).toBeDisabled();
  await user.click(within(form).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("form", { name: "Google" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Set up Google" })).toHaveFocus();
  expect(fake.requestsTo("/v1/operator/sign-in/google", "PUT")).toHaveLength(0);

  await user.click(screen.getByRole("button", { name: "Set up Google" }));
  await user.type(screen.getByRole("textbox", { name: "Client ID" }), "123.apps.googleusercontent.com");
  await user.type(screen.getByLabelText("Client secret"), "s3cret");
  await user.click(screen.getByRole("button", { name: "Save Google" }));
  expect(await screen.findByText("Google is set up")).toBeVisible();
  const [put] = fake.requestsTo("/v1/operator/sign-in/google", "PUT");
  expect(put.body).toEqual({ client_id: "123.apps.googleusercontent.com", client_secret: "s3cret" });
});

test("replacing credentials says what it changes in the row, with every field empty and no dialog (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.signInProviders = ["google"];
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Replace credentials for Google" }));
  const form = screen.getByRole("form", { name: "Google" });
  expect(within(form).getByRole("note")).toHaveTextContent("From the moment you save, people who sign in with Google use these credentials.");
  expect(within(form).getByRole("note")).toHaveTextContent("passwords still work");
  expect(within(form).queryByTestId("redirect-address")).not.toBeInTheDocument();
  expect(within(form).getByRole("textbox", { name: "Client ID" })).toHaveValue("");
  expect(within(form).getByLabelText("Client secret")).toHaveValue("");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.type(within(form).getByRole("textbox", { name: "Client ID" }), "456.apps.googleusercontent.com");
  await user.type(within(form).getByLabelText("Client secret"), "n3w");
  await user.click(within(form).getByRole("button", { name: "Replace Google credentials" }));
  expect(await screen.findByText("Google credentials are replaced")).toBeVisible();
  expect(fake.signInConfigs.get("google")?.client_id).toBe("456.apps.googleusercontent.com");
});

test("a field the schema refuses is said at that field, in oaf-kernel's error shape (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  fake.on("PUT", "/v1/operator/sign-in/oidc", () => errorResponse(422, "request.validation", {}, { errors: [{ loc: ["body", "issuer"], msg: "invalid", type: "value_error" }] }));
  await user.click(screen.getByRole("button", { name: "Set up OpenID Connect" }));
  await user.type(screen.getByRole("textbox", { name: "Client ID" }), "oaf");
  await user.type(screen.getByLabelText("Client secret"), "s3cret");
  await user.type(screen.getByRole("textbox", { name: "Issuer" }), "https://auth.example.com/realms/oaf");
  await user.click(screen.getByRole("button", { name: "Save OpenID Connect" }));
  const issuer = screen.getByRole("textbox", { name: "Issuer" });
  await expect.poll(() => issuer.getAttribute("aria-invalid")).toBe("true");
  expect(issuer).toHaveAccessibleDescription(expect.stringContaining("The server did not accept this value. Check it against the provider."));
  expect(screen.getByRole("form", { name: "OpenID Connect" })).toBeVisible();
});

test("a field the route's own checks refuse is said at that field, in the route's details.field shape (review of #442)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  fake.on("PUT", "/v1/operator/sign-in/google", () => errorResponse(422, "request.validation", {}, { field: "client_id" }));
  await user.click(screen.getByRole("button", { name: "Set up Google" }));
  await user.type(screen.getByRole("textbox", { name: "Client ID" }), "123.apps.googleusercontent.com");
  await user.type(screen.getByLabelText("Client secret"), "s3cret");
  await user.click(screen.getByRole("button", { name: "Save Google" }));
  const clientId = screen.getByRole("textbox", { name: "Client ID" });
  await expect.poll(() => clientId.getAttribute("aria-invalid")).toBe("true");
  expect(clientId).toHaveAccessibleDescription(expect.stringContaining("The server did not accept this value."));
});

test("a dropped network during Save is said in the form, and Cancel and the rows work again (review of #442)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Set up Google" }));
  await user.type(screen.getByRole("textbox", { name: "Client ID" }), "123.apps.googleusercontent.com");
  await user.type(screen.getByLabelText("Client secret"), "s3cret");
  fake.setNetworkDown(true);
  await user.click(screen.getByRole("button", { name: "Save Google" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByRole("button", { name: "Save Google" })).not.toHaveAttribute("aria-busy", "true");
  expect(screen.getByRole("textbox", { name: "Client ID" })).toHaveValue("123.apps.googleusercontent.com");
  fake.setNetworkDown(false);
  const cancel = screen.getByRole("button", { name: "Cancel" });
  expect(cancel).toBeEnabled();
  await user.click(cancel);
  expect(screen.queryByRole("form", { name: "Google" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Set up Microsoft" })).toBeEnabled();
});

test("a pasted upper-case directory ID is sent in lower case, the only case oaf-api takes (review of #442)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Set up Microsoft" }));
  await user.type(screen.getByRole("textbox", { name: "Client ID" }), "0a1b2c3d-aaaa-bbbb-cccc-0123456789ab");
  await user.type(screen.getByLabelText("Client secret"), "s3cret");
  await user.type(screen.getByRole("textbox", { name: "Issuer" }), TENANT.toUpperCase().replace("HTTPS://LOGIN.MICROSOFTONLINE.COM", "https://login.microsoftonline.com").replace("/V2.0", "/v2.0"));
  await user.click(screen.getByRole("button", { name: "Save Microsoft" }));
  expect(await screen.findByText("Microsoft is set up")).toBeVisible();
  expect(fake.signInConfigs.get("microsoft")?.issuer).toBe(TENANT);
});

test("while the API address loads, the form does not say it could not be read (review of #442)", async () => {
  const fake = operatorFake();
  let release: () => void = () => {};
  fake.on("GET", "/v1/operator/origins", (req) => new Promise((resolve) => (release = () => resolve(fake.answerUnheld(req)))));
  const user = await open(fake);
  await user.click(screen.getByRole("button", { name: "Set up Microsoft" }));
  expect(screen.getByText("Return address to register with Microsoft")).toBeVisible();
  expect(screen.queryByText(/could not be read/)).not.toBeInTheDocument();
  expect(screen.queryByTestId("redirect-address")).not.toBeInTheDocument();
  release();
  expect(await screen.findByTestId("redirect-address")).toHaveTextContent(`${API}/v1/auth/callback/microsoft`);
});

test("any other refusal is shown in the form, which keeps what was typed (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const user = await open(fake);
  fake.failNext("PUT", "/v1/operator/sign-in/google", 500, "platform.internal");
  await user.click(screen.getByRole("button", { name: "Set up Google" }));
  await user.type(screen.getByRole("textbox", { name: "Client ID" }), "123.apps.googleusercontent.com");
  await user.type(screen.getByLabelText("Client secret"), "s3cret");
  await user.click(screen.getByRole("button", { name: "Save Google" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByRole("textbox", { name: "Client ID" })).toHaveValue("123.apps.googleusercontent.com");
});

test("Sign-in reads in Spanish as Acceso (oaf-ui#61)", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = operatorFake();
    await renderSignedIn(fake, () => <OperatorConsole path="/operator/sign-up" />);
    expect(await screen.findByRole("heading", { name: "Proveedores de inicio de sesión" })).toBeVisible();
    expect(within(screen.getByRole("navigation", { name: "Secciones del servidor" })).getByRole("link", { name: "Acceso" })).toHaveAttribute("aria-current", "page");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Configurar Microsoft" }));
    expect(screen.getByText("Dirección de retorno para registrar en Microsoft")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Emisor" })).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});
