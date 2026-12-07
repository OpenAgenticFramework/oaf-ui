// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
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
