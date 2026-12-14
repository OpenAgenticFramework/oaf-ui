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
  await user.click(screen.getByRole("button", { name: "Save" }));

  // The range is the service's: what was typed went, and its refusal is shown by its key.
  expect(await screen.findByRole("alert")).toHaveTextContent("Retention must be within the range this installation allows.");
  expect(fake.requestsTo("/v1/settings/runs", "PUT")[0].body).toEqual({ retention_days: 400 });
  expect(fake.retentionDays).toBe(30);
});

test("a longer retention saves at once; a shorter one asks first", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunSettings />);
  const user = userEvent.setup();
  const field = await screen.findByLabelText("Keep ended runs for (days)");

  await user.clear(field);
  await user.type(field, "90");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Saved. Ended runs are kept for 90 days.");
  expect(fake.retentionDays).toBe(90);

  await user.clear(field);
  await user.type(field, "7");
  await user.click(screen.getByRole("button", { name: "Save" }));
  const dialog = await screen.findByRole("dialog", { name: "Keep runs for less time?" });
  expect(fake.requestsTo("/v1/settings/runs", "PUT")).toHaveLength(1);
  await user.click(within(dialog).getByRole("button", { name: "Keep for 7 days" }));
  await waitFor(() => expect(fake.retentionDays).toBe(7));
  expect(await screen.findByRole("status")).toHaveTextContent("kept for 7 days");
});

test("what is not a number of days is not sent", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunSettings />);
  const user = userEvent.setup();
  const field = await screen.findByLabelText("Keep ended runs for (days)");
  await user.clear(field);
  await user.type(field, "two weeks");
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
});
