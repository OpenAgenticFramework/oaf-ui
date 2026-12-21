// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import EmailDelivery from "./EmailDelivery";

function operatorFake(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  return fake;
}

async function choose(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole("combobox", { name }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function fillServer(user: ReturnType<typeof userEvent.setup>, host = "smtp.example.com") {
  await user.type(await screen.findByLabelText("Server"), host);
  await user.type(screen.getByLabelText("Send from"), "agents@example.com");
  await user.type(screen.getByLabelText("Username"), "agents@example.com");
  await user.type(screen.getByLabelText("Password"), "s3cret-smtp");
}

test("an operator sets up the mail server and sends a test email", async () => {
  const fake = operatorFake();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <EmailDelivery />);

  expect(await screen.findByText("Email is not set up. Nothing is sent.")).toBeVisible();
  // Not usable until the server is saved, and says why under it (feedback states, approved 7a).
  const send = screen.getByRole("button", { name: "Send test email" });
  expect(send).toHaveAttribute("aria-disabled", "true");
  expect(send).toHaveAccessibleDescription("Save the mail server first.");

  await fillServer(user);
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("Saved. Send a test email to check it.")).toBeVisible();
  expect(screen.getByText("Sending from agents@example.com through smtp.example.com:587.")).toBeVisible();
  const [put] = fake.requestsTo("/v1/operator/email-delivery", "PUT");
  expect(put.body).toEqual({
    host: "smtp.example.com",
    port: 587,
    tls: "starttls",
    from_address: "agents@example.com",
    credential: { username: "agents@example.com", password: "s3cret-smtp" },
  });
  // The password leaves the page once the service has it.
  expect(screen.getByLabelText("Password")).toHaveValue("");

  await user.type(screen.getByLabelText("Send to"), "me@example.com");
  await user.click(screen.getByRole("button", { name: "Send test email" }));

  expect(await screen.findByText("Your mail server accepted the test email. Check the inbox of me@example.com.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/email-delivery/test", "POST")[0].body).toEqual({ to: "me@example.com", language: "en" });
  expect(await screen.findByText("The last test email was accepted.")).toBeVisible();
});

test("choosing TLS moves the port to 465, and no security says the login is not sent", async () => {
  const fake = operatorFake();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <EmailDelivery />);

  await screen.findByLabelText("Server");
  await choose(user, "Security", "TLS");
  expect(screen.getByLabelText("Port")).toHaveValue("465");
  await choose(user, "Security", "None (only a server on this install's own network)");
  expect(screen.getByText(/the login is never sent/)).toBeVisible();
  // Said as a warning, with the warning triangle (feedback states, F-067), not as a muted caption.
  expect(screen.getByText(/the login is never sent/).closest("[data-tone]")).toHaveAttribute("data-tone", "warning");
});

test("a failed test email says why in plain words", async () => {
  const fake = operatorFake();
  fake.emailDelivery = { ...fake.emailDelivery, configured: true, host: "smtp.example.com", port: 587, tls: "starttls", from_address: "agents@example.com" };
  fake.emailTestFailure = "smtp_auth_refused";
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <EmailDelivery />);

  await user.type(await screen.findByLabelText("Send to"), "me@example.com");
  await user.click(screen.getByRole("button", { name: "Send test email" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("The test email could not be sent.");
  expect(alert).toHaveTextContent("Reason: the server refused the username or password.");
  expect(await screen.findByText("The last test email failed.")).toBeVisible();
});

test("plain SMTP to a server off the install's network is refused with the reason", async () => {
  const fake = operatorFake();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <EmailDelivery />);

  await screen.findByLabelText("Server");
  await choose(user, "Security", "None (only a server on this install's own network)");
  await fillServer(user, "smtp.example.com");
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("Reason: with no security the server must be on this install's own network.")).toBeVisible();
  expect(fake.emailDelivery.configured).toBe(false);
});

test("mail that could not be delivered is shown with its kind and reason", async () => {
  const fake = operatorFake();
  fake.emailDelivery = {
    ...fake.emailDelivery,
    configured: true,
    host: "smtp.example.com",
    port: 587,
    tls: "starttls",
    from_address: "agents@example.com",
    failed_last_day: 2,
    last_failure: { template: "invitation", reason: "smtp_connect_failed", queued_at: "2026-12-09T22:40:00Z" },
  };
  await renderSignedIn(fake, () => <EmailDelivery />);

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("2 emails could not be delivered in the last 24 hours.");
  expect(alert).toHaveTextContent("The most recent: Invitation (the server could not be reached)");
});

test("the screen reads in Spanish", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = operatorFake();
    await renderSignedIn(fake, () => <EmailDelivery />);
    expect(await screen.findByRole("heading", { level: 1, name: "Servidor" })).toBeVisible();
    expect(await screen.findByText("El correo no está configurado. No se envía nada.")).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});
