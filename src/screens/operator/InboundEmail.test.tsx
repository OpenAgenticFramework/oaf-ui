// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import OperatorConsole from "./OperatorConsole";
import { domainProblem, normalDomain } from "./InboundEmail";

function operatorFake(domain: string | null = null): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  fake.inboundMailDomain = domain;
  return fake;
}

async function open(fake: FakeApi) {
  await renderSignedIn(fake, () => <OperatorConsole path="/operator/email" />);
  const group = await screen.findByRole("region", { name: "Inbound email" });
  return { user: userEvent.setup(), group };
}

test("a mail domain follows the service's rule, after the service's own normalising", () => {
  expect(normalDomain("  Mail.Acme.example. ")).toBe("mail.acme.example");
  expect(domainProblem("mail.acme.example")).toBeNull();
  expect(domainProblem("")).toBe("blank");
  expect(domainProblem("https://mail.acme.example")).toBe("scheme");
  expect(domainProblem("bot@acme.example")).toBe("scheme");
  // The last label needs two characters, and the whole 4 to 240 (oaf-triggers).
  expect(domainProblem("mail.x")).toBe("invalid");
  expect(domainProblem(`${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(60)}.example`)).toBe("invalid");
  expect(domainProblem("localhost")).toBe("invalid");
  expect(domainProblem("acme..example")).toBe("invalid");
});

test("off until a domain is set; Turn on saves it and shows the address shape (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const { user, group } = await open(fake);
  expect(await within(group).findByText("Off")).toBeVisible();
  expect(within(group).queryByRole("button", { name: "Turn off" })).not.toBeInTheDocument();
  await user.type(within(group).getByRole("textbox", { name: "Mail domain" }), "mail.acme.example");
  expect(within(group).getByText("Trigger addresses will look like a7k2…@in.mail.acme.example. The MX record of in.mail.acme.example must point to this server, and the server must run with the inbound-email profile, which receives the mail.")).toBeVisible();
  await user.click(within(group).getByRole("button", { name: "Turn on inbound email" }));
  const status = await within(group).findByRole("status");
  await within(group).findByText("Inbound email is on for mail.acme.example.");
  // The form starts again from the answer; the keyboard lands on the result, not at the top of the page (review P1-1).
  expect(status).toHaveFocus();
  expect(fake.requestsTo("/v1/operator/inbound-email", "PUT").at(-1)?.body).toEqual({ mail_domain: "mail.acme.example" });
  expect(within(group).getByText("On")).toBeVisible();
  expect(within(group).getByRole("button", { name: "Turn off inbound email" })).toBeVisible();
});

test("upper case and a trailing dot are saved as the service stores them, with no error (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const { user, group } = await open(fake);
  await user.type(await within(group).findByRole("textbox", { name: "Mail domain" }), "Mail.Acme.example.");
  await user.click(within(group).getByRole("button", { name: "Turn on inbound email" }));
  expect(await within(group).findByText("Inbound email is on for mail.acme.example.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/inbound-email", "PUT").at(-1)?.body).toEqual({ mail_domain: "mail.acme.example" });
});

test("a domain the service would refuse is said at the field and not sent (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const { user, group } = await open(fake);
  await user.type(await within(group).findByRole("textbox", { name: "Mail domain" }), "https://mail.acme.example");
  await user.click(within(group).getByRole("button", { name: "Turn on inbound email" }));
  expect(within(group).getByText("Type only the domain, with no https:// or @.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/inbound-email", "PUT")).toHaveLength(0);
});

test("Turn off asks in place, Cancel keeps it on, and Turn off sends null (oaf-ui#61)", async () => {
  const fake = operatorFake("mail.acme.example");
  const { user, group } = await open(fake);
  await user.click(await within(group).findByRole("button", { name: "Turn off inbound email" }));
  const question = within(group).getByRole("group", { name: "Turn off inbound email?" });
  expect(question).toHaveTextContent("Email triggers will stop starting runs: mail to their addresses at in.mail.acme.example is refused.");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  // The question itself has the focus, not Cancel and not the confirm (oaf-ui#437).
  expect(question).toHaveFocus();
  expect(within(question).getByRole("button", { name: "Turn off inbound email" })).not.toHaveFocus();
  await user.click(within(question).getByRole("button", { name: "Cancel" }));
  expect(fake.requestsTo("/v1/operator/inbound-email", "PUT")).toHaveLength(0);
  // Cancel returns the keyboard to the button that opened the question (review P1-1).
  expect(within(group).getByRole("button", { name: "Turn off inbound email" })).toHaveFocus();
  await user.click(within(group).getByRole("button", { name: "Turn off inbound email" }));
  await user.click(within(within(group).getByRole("group", { name: "Turn off inbound email?" })).getByRole("button", { name: "Turn off inbound email" }));
  expect(await within(group).findByText("Inbound email is off.")).toBeVisible();
  expect(within(group).getByRole("status")).toHaveFocus();
  expect(fake.requestsTo("/v1/operator/inbound-email", "PUT").at(-1)?.body).toEqual({ mail_domain: null });
  expect(fake.inboundMailDomain).toBeNull();
  expect(within(group).getByText("Off")).toBeVisible();
});

test("a changed domain is saved with Save domain; an unchanged one cannot be saved (oaf-ui#61)", async () => {
  const fake = operatorFake("mail.acme.example");
  const { user, group } = await open(fake);
  const save = await within(group).findByRole("button", { name: "Save domain" });
  expect(save).toBeDisabled();
  const field = within(group).getByRole("textbox", { name: "Mail domain" });
  await user.clear(field);
  await user.type(field, "in-mail.acme.example");
  await user.click(save);
  expect(await within(group).findByText("The mail domain is now in-mail.acme.example.")).toBeVisible();
  expect(within(group).getByRole("status")).toHaveFocus();
});

test("the service's refusal is said at the field, in its words (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.failNext("PUT", "/v1/operator/inbound-email", 400, "inbound_email.domain_invalid");
  const { user, group } = await open(fake);
  const field = await within(group).findByRole("textbox", { name: "Mail domain" });
  await user.type(field, "mail.acme.example");
  await user.click(within(group).getByRole("button", { name: "Turn on inbound email" }));
  expect(await within(group).findByText("The mail domain is not valid.")).toBeVisible();
  expect(field).toHaveAttribute("aria-invalid", "true");
  expect(field).toHaveAccessibleDescription(expect.stringContaining("The mail domain is not valid."));
  expect(within(group).queryByRole("alert", { name: /not valid/ })).not.toBeInTheDocument();
  // The keyboard goes to the field where the refusal is said, not to the page (review-441b P1-1).
  expect(field).toHaveFocus();
  // Typing again clears it.
  await user.type(field, "x");
  expect(field).not.toHaveAttribute("aria-invalid");
});

test("a failed save says so in an alert, which takes the focus, and the button stays usable (review-441b)", async () => {
  const fake = operatorFake();
  fake.failNext("PUT", "/v1/operator/inbound-email", 500, "platform.internal");
  const { user, group } = await open(fake);
  await user.type(await within(group).findByRole("textbox", { name: "Mail domain" }), "mail.acme.example");
  const turnOn = within(group).getByRole("button", { name: "Turn on inbound email" });
  await user.click(turnOn);
  const alert = await within(group).findByRole("alert");
  expect(alert.parentElement).toHaveFocus();
  expect(turnOn).not.toBeDisabled();
  await user.click(turnOn);
  expect(await within(group).findByText("Inbound email is on for mail.acme.example.")).toBeVisible();
});

test("the result line is the same node before and after a save, so it is one live region (review-441b)", async () => {
  const fake = operatorFake();
  const { user, group } = await open(fake);
  const before = within(group).getByRole("status");
  await user.type(await within(group).findByRole("textbox", { name: "Mail domain" }), "mail.acme.example");
  await user.click(within(group).getByRole("button", { name: "Turn on inbound email" }));
  await within(group).findByText("Inbound email is on for mail.acme.example.");
  expect(within(group).getByRole("status")).toBe(before);
  await user.clear(within(group).getByRole("textbox", { name: "Mail domain" }));
  await user.type(within(group).getByRole("textbox", { name: "Mail domain" }), "in2.acme.example");
  await user.click(within(group).getByRole("button", { name: "Save domain" }));
  await within(group).findByText(/in2\.acme\.example/, { selector: "[role=status]" });
  expect(within(group).getByRole("status")).toBe(before);
});

test("when the trigger service does not answer the group says so instead of a form, and SMTP still shows (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.inboundEmailDown = true;
  const { group } = await open(fake);
  expect(await within(group).findByText("Inbound email cannot be read right now")).toBeVisible();
  expect(within(group).getByText(/trigger service is not answering/)).toBeVisible();
  expect(within(group).queryByRole("textbox")).not.toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Mail server" })).toBeVisible();
});

test("inbound email reads in Spanish (oaf-ui#61)", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = operatorFake("correo.acme.example");
    fake.me = { ...fake.me, language: "es" };
    await renderSignedIn(fake, () => <OperatorConsole path="/operator/email" />);
    const group = await screen.findByRole("region", { name: "Correo entrante" });
    expect(await within(group).findByText("Encendido")).toBeVisible();
    await userEvent.setup().click(within(group).getByRole("button", { name: "Apagar correo entrante" }));
    expect(within(group).getByRole("group", { name: "¿Apagar el correo entrante?" })).toHaveTextContent("Puedes volver a encenderlo con el mismo dominio.");
  } finally {
    await i18n.changeLanguage("en");
  }
});
