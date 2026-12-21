// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { PendingActionPage } from "./PendingActions";

function plantForm(fake: FakeApi) {
  return fake.plantPendingAction({
    kind: "form",
    subject: "Fill this in",
    created_by_kind: "session",
    created_by_subject: "usr_2",
    form_schema: {
      type: "object",
      properties: { note: { type: "string", title: "Note" }, agree: { type: "boolean", title: "I agree", description: "Tick to confirm." } },
      required: ["note", "agree"],
    },
  });
}

test("a submit whose answer is lost is read again: it landed, so the done state shows and nothing is sent twice", async () => {
  const fake = new FakeApi();
  const id = plantForm(fake);
  fake.lostResponses.add(`POST /v1/pending-actions/${id}/submit`);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Note (required)"), "Done");
  await user.click(screen.getByLabelText("I agree (required)"));
  await user.click(screen.getByRole("button", { name: "Send answer" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Sent. The workflow it was holding goes on.");
  expect(fake.requestsTo(`/v1/pending-actions/${id}/submit`, "POST")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Send answer" })).toBeNull();
});

test("a lost submit that did not land leaves the action open, and only then may it be sent again", async () => {
  const fake = new FakeApi();
  const id = plantForm(fake);
  fake.on("POST", `/v1/pending-actions/${id}/submit`, () => {
    throw new TypeError("network error");
  });
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Note (required)"), "Done");
  await user.click(screen.getByLabelText("I agree (required)"));
  await user.click(screen.getByRole("button", { name: "Send answer" }));
  // Re-read before re-enabling: the GET came after the failed POST.
  await waitFor(() => expect(screen.getByRole("button", { name: "Send answer" })).toBeEnabled());
  const calls = fake.requests.map((r) => `${r.method} ${r.path}`).filter((c) => c.includes(id));
  expect(calls.slice(-2)).toEqual([`POST /v1/pending-actions/${id}/submit`, `GET /v1/pending-actions/${id}`]);
  await user.click(screen.getByRole("button", { name: "Send answer" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Sent.");
  expect(fake.formSubmissions).toHaveLength(1);
});

test("when the re-read fails too, the form stays shut until the action is checked again", async () => {
  const fake = new FakeApi();
  const id = plantForm(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Note (required)"), "Done");
  await user.click(screen.getByLabelText("I agree (required)"));
  // From here on the network fails once for the submit and once for the re-read.
  const lost = () => {
    throw new TypeError("network error");
  };
  fake.on("POST", `/v1/pending-actions/${id}/submit`, lost);
  fake.on("GET", `/v1/pending-actions/${id}`, lost);
  await user.click(screen.getByRole("button", { name: "Send answer" }));
  expect(await screen.findByTestId("form-unknown")).toBeVisible();
  expect(screen.getByRole("button", { name: "Send answer" })).toBeDisabled();
  // Checked again: still open, so it may be sent.
  await user.click(screen.getByRole("button", { name: "Check again" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Send answer" })).toBeEnabled());
  expect(screen.queryByTestId("form-unknown")).toBeNull();
  expect(fake.formSubmissions).toHaveLength(0);
});

test("the yes/no box is described by its help and its problem, and marked invalid", async () => {
  const fake = new FakeApi();
  const id = plantForm(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();
  const box = await screen.findByLabelText("I agree (required)");
  expect(box).toHaveAccessibleDescription("Tick to confirm.");
  expect(box).not.toHaveAttribute("aria-invalid");
  await user.type(screen.getByLabelText("Note (required)"), "x");
  await user.click(screen.getByRole("button", { name: "Send answer" }));
  await waitFor(() => expect(box).toHaveAttribute("aria-invalid", "true"));
  expect(box).toHaveAccessibleDescription("Tick to confirm. Fill this in.");
});

// ---- feedback states (approved 2026-12-20): validation B and the busy Send ---------------------------

test("two problems at Send: a summary lists them, takes the focus, and each link goes to its field", async () => {
  const fake = new FakeApi();
  // A note that must say something, so an empty one is a problem too.
  const id = fake.plantPendingAction({
    kind: "form",
    subject: "Fill this in",
    created_by_kind: "session",
    created_by_subject: "usr_2",
    form_schema: {
      type: "object",
      properties: { note: { type: "string", title: "Note", minLength: 1 }, agree: { type: "boolean", title: "I agree" } },
      required: ["note", "agree"],
    },
  });
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();
  await screen.findByLabelText("Note (required)");
  await user.click(screen.getByRole("button", { name: "Send answer" }));
  const summary = await screen.findByTestId("error-summary");
  expect(summary).toHaveAttribute("role", "alert");
  await waitFor(() => expect(summary).toHaveFocus());
  expect(summary).toHaveTextContent("2 fields need a fix");
  const links = within(summary).getAllByRole("link");
  expect(links).toHaveLength(2);
  expect(links[0]).toHaveTextContent(/^Note: /);
  expect(links[1]).toHaveTextContent("I agree: Fill this in.");
  // The summary is the one alert: the field messages are not said again.
  expect(screen.getAllByRole("alert").filter((el) => el.hasAttribute("data-field-error"))).toHaveLength(0);
  await user.click(links[1]);
  expect(screen.getByLabelText("I agree (required)")).toHaveFocus();
  expect(fake.formSubmissions).toHaveLength(0);
});

test("one problem at Send: no summary, the focus goes to its field and its message is said", async () => {
  const fake = new FakeApi();
  const id = plantForm(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Note (required)"), "Done");
  await user.click(screen.getByRole("button", { name: "Send answer" }));
  await waitFor(() => expect(screen.getByLabelText("I agree (required)")).toHaveFocus());
  expect(screen.queryByTestId("error-summary")).toBeNull();
  const message = document.querySelector("[data-field-error]");
  expect(message).toHaveAttribute("role", "alert");
  expect(message).toHaveTextContent("Fill this in.");
});

test("Send is busy while the answer is on its way: Sending, focus kept, one answer sent", async () => {
  const fake = new FakeApi();
  const id = plantForm(fake);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", `/v1/pending-actions/${id}/submit`, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Note (required)"), "Done");
  await user.click(screen.getByLabelText("I agree (required)"));
  const send = screen.getByRole("button", { name: "Send answer" });
  await user.click(send);
  await waitFor(() => expect(send).toHaveAttribute("aria-busy", "true"));
  expect(send).toHaveTextContent("Sending");
  expect(send).toHaveFocus();
  await user.click(send);
  release();
  expect(await screen.findByRole("status")).toHaveTextContent("Sent. The workflow it was holding goes on.");
  expect(fake.requestsTo(`/v1/pending-actions/${id}/submit`, "POST")).toHaveLength(1);
});
