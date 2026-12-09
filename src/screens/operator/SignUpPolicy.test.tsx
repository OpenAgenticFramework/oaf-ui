// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import SignUpPolicy, { parseDomains } from "./SignUpPolicy";

function operator(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  fake.signInOptions = { methods: ["password"], sign_up: "invite_only" };
  return fake;
}

test("the operator opens sign-up to two domains, and the server then says sign-up is open", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <SignUpPolicy />);
  const user = userEvent.setup();

  // Starts from what the server holds.
  expect(await screen.findByRole("radio", { name: "Only people with an invite" })).toBeChecked();
  await user.click(screen.getByRole("radio", { name: "Anyone" }));
  await user.type(screen.getByLabelText("Allowed email domains"), "Example.com, team.example.org");
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
  expect(fake.requestsTo("/v1/operator/sign-up-policy", "PUT")[0].body).toEqual({
    signup_mode: "open",
    signup_email_domains: ["example.com", "team.example.org"],
  });
  // What the sign-in page reads changed with it.
  expect(fake.signInOptions.sign_up).toBe("open");
});

test("a domain the server refuses is shown in its words and nothing changes", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <SignUpPolicy />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("radio", { name: "Anyone" }));
  await user.type(screen.getByLabelText("Allowed email domains"), "*.example.com");
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByRole("status")).toBeNull();
  await waitFor(() => expect(fake.requestsTo("/v1/operator/sign-up-policy", "PUT")).toHaveLength(1));
  expect(fake.signInOptions.sign_up).toBe("invite_only");
});

test("domains are split on commas and lines, lowercased, and not repeated", () => {
  expect(parseDomains(" A.com,b.org\n\na.com  c.net ")).toEqual(["a.com", "b.org", "c.net"]);
});
