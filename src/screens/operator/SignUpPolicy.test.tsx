// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderScreen, renderSignedIn } from "../harness";
import SignUp from "../m01/SignUp";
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

test("a policy changed elsewhere since it was last read is what the form starts from", async () => {
  const fake = operator();
  const first = await renderSignedIn(fake, () => <SignUpPolicy />);
  expect(await screen.findByRole("radio", { name: "Only people with an invite" })).toBeChecked();
  first.unmount();

  // Another operator opens sign-up; the cached copy still says invite-only.
  fake.signInOptions.sign_up = "open";
  fake.signUpDomains = ["example.com"];
  await renderSignedIn(fake, () => <SignUpPolicy />);

  expect(await screen.findByRole("radio", { name: "Anyone" })).toBeChecked();
  expect(screen.getByLabelText("Allowed email domains")).toHaveValue("example.com");
});

test("when the fresh read fails, the cached policy is not offered for editing", async () => {
  const fake = operator();
  const first = await renderSignedIn(fake, () => <SignUpPolicy />);
  expect(await screen.findByRole("radio", { name: "Only people with an invite" })).toBeChecked();
  first.unmount();

  fake.failNext("GET", "/v1/operator/sign-up-policy", 503, "platform.unavailable");
  await renderSignedIn(fake, () => <SignUpPolicy />);

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByRole("radio", { name: "Only people with an invite" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

test("the choices cannot change while a save is on its way", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <SignUpPolicy />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("radio", { name: "Anyone" }));
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("PUT", "/v1/operator/sign-up-policy", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await user.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(screen.getByRole("radio", { name: "Only people with an invite" })).toBeDisabled());
  expect(screen.getByLabelText("Allowed email domains")).toBeDisabled();
  release();
  expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
  expect(screen.getByRole("radio", { name: "Only people with an invite" })).toBeEnabled();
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

test("once limited to a domain, sign-up from another domain is refused and from that one goes through", async () => {
  const fake = operator();
  const page = await renderSignedIn(fake, () => <SignUpPolicy />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("radio", { name: "Anyone" }));
  await user.type(screen.getByLabelText("Allowed email domains"), "example.com");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByRole("status");
  page.unmount();

  window.history.replaceState(null, "", "/sign-up");
  renderScreen(fake, () => <SignUp />);
  const fill = async (email: string) => {
    await user.clear(await screen.findByLabelText("Your name"));
    await user.type(screen.getByLabelText("Your name"), "Omar");
    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), email);
    await user.click(screen.getByLabelText("Password"));
    await user.paste("a long enough password");
    await user.click(screen.getByLabelText("Confirm password"));
    await user.paste("a long enough password");
    await user.click(screen.getByRole("button", { name: "Create account" }));
  };
  await fill("omar@other.test");
  expect(await screen.findByRole("alert")).toHaveTextContent("Sign-up is not open to this email domain.");
  expect(fake.signUps).toHaveLength(0);

  await fill("omar@example.com");
  await waitFor(() => expect(fake.signUps).toHaveLength(1));
});

test("domains are split on commas and lines, lowercased, and not repeated", () => {
  expect(parseDomains(" A.com,b.org\n\na.com  c.net ")).toEqual(["a.com", "b.org", "c.net"]);
});

test("the operator keeps workspace creation to themselves, saved on its own", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <SignUpPolicy />);
  const user = userEvent.setup();

  expect(await screen.findByRole("radio", { name: "Anyone signed in" })).toBeChecked();
  await user.click(screen.getByRole("radio", { name: "Only the server operator" }));
  await user.click(screen.getByRole("button", { name: "Save who can create workspaces" }));

  expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
  expect(fake.requestsTo("/v1/operator/workspace-creation", "PUT").map((r) => r.body)).toEqual([{ mode: "operator" }]);
  expect(fake.workspaceCreation).toBe("operator");
  expect(fake.requestsTo("/v1/operator/sign-up-policy", "PUT")).toEqual([]);
});
