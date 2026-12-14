// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { createApiClient } from "../../api/client";
import { FakeApi } from "../../api/fake";
import { ME_KEY } from "../../api/react";
import { queryClientOf, renderSignedIn } from "../harness";
import Profile from "./Profile";

test("shows the account as the server has it", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Profile />);

  expect(await screen.findByLabelText("Your name")).toHaveValue("Ana Pérez");
  // The email is shown and cannot be edited here: the API publishes no operation that changes it.
  expect(screen.getByText("ana@example.test")).toBeVisible();
  expect(screen.queryByLabelText("Email")).toBeNull();
});

test("saves the name and says so, and the server has it afterwards", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Profile />);
  const user = userEvent.setup();

  const name = await screen.findByLabelText("Your name");
  await user.clear(name);
  await user.type(name, "Ana P.");
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("Saved")).toBeVisible();
  await waitFor(() => expect(fake.me.name).toBe("Ana P."));
  expect(fake.requestsTo("/v1/me", "PATCH")[0].body).toEqual({ name: "Ana P." });
});

test("sends only what changed, so saving a name cannot reset a language", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, language: "es" };
  await renderSignedIn(fake, () => <Profile />);
  const user = userEvent.setup();

  const name = await screen.findByLabelText(/name/i);
  await user.clear(name);
  await user.type(name, "Only the name");
  await user.click(screen.getByRole("button", { name: /save|guardar/i }));

  await waitFor(() => expect(fake.requestsTo("/v1/me", "PATCH")).toHaveLength(1));
  expect(fake.requestsTo("/v1/me", "PATCH")[0].body).toEqual({ name: "Only the name" });
  expect(fake.me.language).toBe("es");
});

test("a language the top bar changed after this form opened is not put back by it", async () => {
  // **The case the test above cannot reach.** It sets the language before mounting, so the form
  // reads the final value and nothing is stale. The real sequence is the other way round: the form
  // opens, the top bar writes to the same resource, and a form that captured its fields at mount
  // sends the old value back with the next save.
  const fake = new FakeApi();
  const { session } = await renderSignedIn(fake, () => <Profile />);
  const user = userEvent.setup();
  await screen.findByLabelText("Your name");

  // What the shell's own language menu does: PATCH /v1/me, then put the answer in the cache.
  const client = createApiClient(fake.baseUrl, session);
  await act(async () => {
    const { data } = await client.PATCH("/v1/me", { body: { language: "es" } });
    expect(data?.language).toBe("es");
    queryClientOf(fake).setQueryData(ME_KEY, data);
  });

  const name = await screen.findByLabelText(/name/i);
  await user.clear(name);
  await user.type(name, "Renamed");
  await user.click(screen.getByRole("button", { name: /save|guardar/i }));

  await waitFor(() => expect(fake.requestsTo("/v1/me", "PATCH")).toHaveLength(2));
  expect(fake.requestsTo("/v1/me", "PATCH")[1].body).toEqual({ name: "Renamed" });
  expect(fake.me.language).toBe("es");
});

test("Saved describes what was saved, not what was typed while it was saving", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Profile />);
  const user = userEvent.setup();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("PATCH", "/v1/me", async (req) => {
    await held;
    fake.me = { ...fake.me, ...(req.body as { name?: string }) };
    return new Response(JSON.stringify(fake.me), { status: 200, headers: { "content-type": "application/json" } });
  });

  const name = await screen.findByLabelText("Your name");
  await user.clear(name);
  await user.type(name, "Saved one");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await user.clear(name);
  await user.type(name, "Typed after");
  release();

  // The field says "Typed after" and that was never sent, so "Saved" beside it would be a lie.
  await waitFor(() => expect(fake.me.name).toBe("Saved one"));
  expect(screen.getByLabelText("Your name")).toHaveValue("Typed after");
  expect(screen.queryByText("Saved")).toBeNull();
});

test("a refused save keeps what was typed and shows the server's reason", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Profile />);
  const user = userEvent.setup();
  fake.failNext("PATCH", "/v1/me", 403, "auth.forbidden");

  const name = await screen.findByLabelText("Your name");
  await user.clear(name);
  await user.type(name, "Rejected");
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("You do not have permission to do this.");
  // Losing the person's typing on a failure is the thing that makes a retry a retype.
  expect(screen.getByLabelText("Your name")).toHaveValue("Rejected");
  expect(screen.queryByText("Saved")).toBeNull();
});

test("the account screen links to two-factor verification and carries no control of its own", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <Profile />);

  await screen.findByLabelText("Your name");
  expect(screen.getByRole("link", { name: "Two-factor verification" })).toHaveAttribute("href", "/account/two-factor");
  // Enrolment and its removal are a screen of their own (oaf-ui#56), loaded with its address: a QR
  // encoder is not something every first page load should carry.
  expect(screen.queryByLabelText("Code from the app")).toBeNull();
  expect(screen.queryByRole("button", { name: /two-factor/i })).toBeNull();
});

test("a saved language follows the server afterwards instead of being sent again", async () => {
  const fake = new FakeApi();
  const { session } = await renderSignedIn(fake, () => <Profile />);
  const user = userEvent.setup();
  await screen.findByLabelText("Your name");

  // Choose Spanish here and save it.
  await user.click(screen.getByRole("combobox"));
  await user.click(await screen.findByRole("option", { name: "Español" }));
  await user.click(screen.getByRole("button", { name: /save|guardar/i }));
  await waitFor(() => expect(fake.me.language).toBe("es"));

  // Then the top bar puts it back to English, as its own language menu does.
  const client = createApiClient(fake.baseUrl, session);
  await act(async () => {
    const { data } = await client.PATCH("/v1/me", { body: { language: "en" } });
    queryClientOf(fake).setQueryData(ME_KEY, data);
  });

  // Saving only a name must not carry this screen's earlier choice back with it. The labels are
  // Spanish from here on, because saving a language switches the interface to it — which is this
  // screen's job and is why the matchers below accept either wording.
  const name = await screen.findByLabelText(/name|nombre/i);
  await user.clear(name);
  await user.type(name, "After the top bar");
  await user.click(screen.getByRole("button", { name: /save|guardar/i }));

  await waitFor(() => expect(fake.me.name).toBe("After the top bar"));
  expect(fake.requestsTo("/v1/me", "PATCH").at(-1)!.body).toEqual({ name: "After the top bar" });
  expect(fake.me.language).toBe("en");
});
