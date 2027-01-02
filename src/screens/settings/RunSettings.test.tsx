// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import RunSettings, { wholeNumber } from "./RunSettings";

test("only a whole number of days is a value to send", () => {
  expect(wholeNumber(" 45 ")).toBe(45);
  expect(wholeNumber("400")).toBe(400);
  expect(wholeNumber("")).toBeNull();
  expect(wholeNumber("1.5")).toBeNull();
  expect(wholeNumber("-3")).toBeNull();
  expect(wholeNumber("ten")).toBeNull();
});

test("retention_out_of_range_shows_message", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunSettings />);
  const user = userEvent.setup();

  const field = await screen.findByLabelText("Keep ended runs for (days)");
  expect(field).toHaveValue("30");
  await user.clear(field);
  await user.type(field, "400");
  await user.tab();

  // Saved on leaving the field, with no Save button. The range is the service's: what was typed went, and its refusal is shown by its key.
  expect(await screen.findByRole("alert")).toHaveTextContent("Retention must be within the range this installation allows.");
  expect(fake.requestsTo("/v1/settings/runs", "PUT")[0].body).toEqual({ retention_days: 400 });
  expect(fake.retentionDays).toBe(30);
  expect(screen.getByRole("alert")).toHaveTextContent("Not saved: the last saved value (30 days) still applies.");
  expect(field).toHaveValue("400");
  expect(screen.getByRole("status")).toHaveTextContent("Couldn't save");
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

test("a longer retention saves at once; a shorter one asks first", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunSettings />);
  const user = userEvent.setup();
  const field = await screen.findByLabelText("Keep ended runs for (days)");

  await user.clear(field);
  await user.type(field, "90");
  await user.tab();
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Saved. Ended runs are kept for 90 days."));
  // Saved in the success look, its check drawn (feedback states, saving A), not grey.
  expect(screen.getByRole("status")).toHaveClass("text-success");
  expect(screen.getByRole("status").querySelector("[data-draw-icon]")).not.toBeNull();
  expect(fake.retentionDays).toBe(90);

  await user.clear(field);
  // Enter in the field is leaving it too.
  await user.type(field, "7{Enter}");
  const dialog = await screen.findByRole("dialog", { name: "Keep runs for less time?" });
  expect(fake.requestsTo("/v1/settings/runs", "PUT")).toHaveLength(1);
  // Red stays here: deleting older runs is a side effect of the shorter keep time, not what was picked (oaf-ui#437).
  expect(within(dialog).getByRole("button", { name: "Keep for 7 days" })).toHaveClass("bg-danger");
  await user.click(within(dialog).getByRole("button", { name: "Keep for 7 days" }));
  await waitFor(() => expect(fake.retentionDays).toBe(7));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("kept for 7 days"));
});

test("going back from the question saves nothing and shows the saved value again", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunSettings />);
  const user = userEvent.setup();
  const field = await screen.findByLabelText("Keep ended runs for (days)");
  await user.clear(field);
  await user.type(field, "7");
  await user.tab();
  const dialog = await screen.findByRole("dialog", { name: "Keep runs for less time?" });
  await user.click(within(dialog).getByRole("button", { name: "Go back" }));
  expect(field).toHaveValue("30");
  expect(fake.requestsTo("/v1/settings/runs", "PUT")).toHaveLength(0);
});

test("leaving the field unchanged sends nothing", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunSettings />);
  const user = userEvent.setup();
  await user.click(await screen.findByLabelText("Keep ended runs for (days)"));
  await user.tab();
  expect(fake.requestsTo("/v1/settings/runs", "PUT")).toHaveLength(0);
});

test("what is not a number of days is not sent", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunSettings />);
  const user = userEvent.setup();
  const field = await screen.findByLabelText("Keep ended runs for (days)");
  await user.clear(field);
  await user.type(field, "two weeks");
  await user.tab();
  // Said under the field, on leaving it, and not sent.
  expect(field).toHaveAttribute("aria-invalid", "true");
  expect(field).toHaveAccessibleDescription(/Type a whole number of days\. Not saved: the last saved value \(30 days\) still applies\./);
  expect(fake.requestsTo("/v1/settings/runs", "PUT")).toHaveLength(0);
});
