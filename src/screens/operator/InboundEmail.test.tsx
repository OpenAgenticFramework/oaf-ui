// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import OperatorConsole from "./OperatorConsole";
import { domainProblem } from "./InboundEmail";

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

test("a mail domain is a lower-case DNS name", () => {
  expect(domainProblem("mail.acme.example")).toBeNull();
  expect(domainProblem("")).toBe("blank");
  expect(domainProblem("https://mail.acme.example")).toBe("scheme");
  expect(domainProblem("bot@acme.example")).toBe("scheme");
  expect(domainProblem("Mail.Acme.example")).toBe("upper");
  expect(domainProblem("localhost")).toBe("invalid");
  expect(domainProblem("acme..example")).toBe("invalid");
});

test("off until a domain is set; Turn on saves it and shows the address shape (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const { user, group } = await open(fake);
  expect(await within(group).findByText("Off")).toBeVisible();
  expect(within(group).queryByRole("button", { name: "Turn off" })).not.toBeInTheDocument();
  await user.type(within(group).getByRole("textbox", { name: "Mail domain" }), "mail.acme.example");
  expect(within(group).getByText("Trigger addresses will look like a7k2…@in.mail.acme.example. Mail for in.mail.acme.example has to reach this server.")).toBeVisible();
  await user.click(within(group).getByRole("button", { name: "Turn on" }));
  expect(await within(group).findByText("Inbound email is on for mail.acme.example.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/inbound-email", "PUT").at(-1)?.body).toEqual({ mail_domain: "mail.acme.example" });
  expect(within(group).getByText("On")).toBeVisible();
  expect(within(group).getByRole("button", { name: "Turn off" })).toBeVisible();
});

test("a domain the service would refuse is said at the field and not sent (oaf-ui#61)", async () => {
  const fake = operatorFake();
  const { user, group } = await open(fake);
  await user.type(await within(group).findByRole("textbox", { name: "Mail domain" }), "https://mail.acme.example");
  await user.click(within(group).getByRole("button", { name: "Turn on" }));
  expect(within(group).getByText("Type only the domain, with no https:// or @.")).toBeVisible();
  expect(fake.requestsTo("/v1/operator/inbound-email", "PUT")).toHaveLength(0);
});

test("Turn off asks in place, Cancel keeps it on, and Turn off sends null (oaf-ui#61)", async () => {
  const fake = operatorFake("mail.acme.example");
  const { user, group } = await open(fake);
  await user.click(await within(group).findByRole("button", { name: "Turn off" }));
  const question = within(group).getByRole("group", { name: "Turn off inbound email?" });
  expect(question).toHaveTextContent("Mail sent to trigger addresses at in.mail.acme.example will be refused until you turn it on again.");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(within(question).getByRole("button", { name: "Turn off" })).toHaveFocus();
  await user.click(within(question).getByRole("button", { name: "Cancel" }));
  expect(fake.requestsTo("/v1/operator/inbound-email", "PUT")).toHaveLength(0);
  await user.click(within(group).getByRole("button", { name: "Turn off" }));
  await user.click(within(within(group).getByRole("group", { name: "Turn off inbound email?" })).getByRole("button", { name: "Turn off" }));
  expect(await within(group).findByText("Inbound email is off.")).toBeVisible();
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
});

test("the service's refusal is said in its words (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.failNext("PUT", "/v1/operator/inbound-email", 400, "inbound_email.domain_invalid");
  const { user, group } = await open(fake);
  await user.type(await within(group).findByRole("textbox", { name: "Mail domain" }), "mail.acme.example");
  await user.click(within(group).getByRole("button", { name: "Turn on" }));
  expect(await within(group).findByText("The mail domain is not valid.")).toBeVisible();
});

test("when the service is not running the group says so instead of a form, and SMTP still shows (oaf-ui#61)", async () => {
  const fake = operatorFake();
  fake.inboundEmailDown = true;
  const { group } = await open(fake);
  expect(await within(group).findByText("Inbound email is not available on this server")).toBeVisible();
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
    await userEvent.setup().click(within(group).getByRole("button", { name: "Apagar" }));
    expect(within(group).getByRole("group", { name: "¿Apagar el correo entrante?" })).toHaveTextContent("Los disparadores se conservan.");
  } finally {
    await i18n.changeLanguage("en");
  }
});
