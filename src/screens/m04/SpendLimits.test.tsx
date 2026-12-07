// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi, type FakeMe } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import { SpendLimits } from "./SpendLimits";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

function fakeAs(role: FakeMe["role"]): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  return fake;
}

const amount = () => screen.getByLabelText("Amount in US dollars");

test("an admin sets the monthly soft limit, sent as an exact decimal string in US dollars", async () => {
  const fake = fakeAs("admin");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <SpendLimits mayManage />);

  expect(await screen.findByText("No soft limit is set.")).toBeVisible();
  // Monthly is the period offered first.
  expect(screen.getByRole("combobox", { name: "Period" })).toHaveTextContent("Per month (UTC)");
  await user.type(amount(), "50");
  await user.click(screen.getByRole("button", { name: "Save limit" }));

  expect(await screen.findByRole("status")).toHaveTextContent("Saved: $50.00 per month.");
  expect(fake.requestsTo("/v1/spend-limits", "PUT")[0].body).toEqual({ limits: [{ period: "month", amount: "50", currency: "USD" }] });
  expect(within(screen.getByRole("list", { name: "Current soft limits" })).getByRole("listitem")).toHaveTextContent("$50.00 per month");
  // It warns and stops nothing, and says so.
  expect(screen.getByText(/It never stops a run\./)).toBeVisible();
});

test("saving the daily limit sends the monthly one back unchanged", async () => {
  const fake = fakeAs("owner");
  fake.spendLimits = [{ period: "month", amount: "50.000000", currency: "USD" }];
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <SpendLimits mayManage />);

  // The stored amount is offered back as a person would type it.
  await waitFor(() => expect(amount()).toHaveValue("50"));
  await user.click(screen.getByRole("combobox", { name: "Period" }));
  await user.click(await screen.findByRole("option", { name: "Per day (UTC)" }));
  expect(amount()).toHaveValue("");
  // A comma is a decimal separator too.
  await user.type(amount(), "2,5");
  await user.click(screen.getByRole("button", { name: "Save limit" }));

  await screen.findByText("Saved: $2.50 per day.");
  expect(fake.requestsTo("/v1/spend-limits", "PUT")[0].body).toEqual({
    limits: [
      { period: "month", amount: "50.000000", currency: "USD" },
      { period: "day", amount: "2.5", currency: "USD" },
    ],
  });
  const items = within(screen.getByRole("list", { name: "Current soft limits" })).getAllByRole("listitem");
  expect(items.map((i) => i.textContent)).toEqual(["$50.00 per month", "$2.50 per day"]);
});

test("removing one limit keeps the other", async () => {
  const fake = fakeAs("admin");
  fake.spendLimits = [
    { period: "month", amount: "50.000000", currency: "USD" },
    { period: "day", amount: "5.000000", currency: "USD" },
  ];
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <SpendLimits mayManage />);

  await user.click(await screen.findByRole("button", { name: "Remove the monthly limit" }));
  expect(await screen.findByText("The monthly limit was removed.")).toBeVisible();
  expect(fake.requestsTo("/v1/spend-limits", "PUT")[0].body).toEqual({ limits: [{ period: "day", amount: "5.000000", currency: "USD" }] });
  expect(screen.queryByRole("button", { name: "Remove the monthly limit" })).toBeNull();
  expect(amount()).toHaveValue("");
});

test("a refused removal keeps the amount in the field and the limit in the list", async () => {
  const fake = fakeAs("admin");
  fake.spendLimits = [{ period: "month", amount: "50.000000", currency: "USD" }];
  fake.failNext("PUT", "/v1/spend-limits", 503, "platform.unavailable");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <SpendLimits mayManage />);

  await waitFor(() => expect(amount()).toHaveValue("50"));
  await user.click(screen.getByRole("button", { name: "Remove the monthly limit" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("The service is not available right now.");
  expect(amount()).toHaveValue("50");
  expect(screen.getByText("$50.00 per month")).toBeVisible();
  expect(screen.queryByText("The monthly limit was removed.")).toBeNull();
  expect(fake.spendLimits).toHaveLength(1);
});

test("what is not a positive amount is not sent", async () => {
  const fake = fakeAs("admin");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <SpendLimits mayManage />);

  for (const bad of ["0", "-3", "1,000.50", "ten"]) {
    await user.clear(await screen.findByLabelText("Amount in US dollars"));
    await user.type(amount(), bad);
    expect(screen.getByText("Enter an amount above zero, like 50 or 12.50.")).toBeVisible();
    expect(amount()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Save limit" })).toBeDisabled();
  }
  expect(fake.requestsTo("/v1/spend-limits", "PUT")).toEqual([]);
});

test("a refusal is shown by its key and nothing is said to be saved", async () => {
  const fake = fakeAs("admin");
  fake.failNext("PUT", "/v1/spend-limits", 400, "request.validation");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <SpendLimits mayManage />);

  await user.type(await screen.findByLabelText("Amount in US dollars"), "50");
  await user.click(screen.getByRole("button", { name: "Save limit" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("The request is not valid.");
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(fake.spendLimits).toEqual([]);
});

test("without provider.manage the limits are shown and no control is", async () => {
  const fake = fakeAs("builder");
  fake.spendLimits = [{ period: "month", amount: "50.000000", currency: "USD" }];
  await renderSignedIn(fake, () => <SpendLimits mayManage={false} />);

  expect(await screen.findByText("$50.00 per month")).toBeVisible();
  expect(screen.queryByLabelText("Amount in US dollars")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

test("amounts are formatted for a Spanish reader", async () => {
  const fake = fakeAs("admin");
  fake.spendLimits = [{ period: "month", amount: "1234.500000", currency: "USD" }];
  await i18n.changeLanguage("es");
  await renderSignedIn(fake, () => <SpendLimits mayManage />);

  const item = await screen.findByRole("listitem");
  expect(item.textContent).toMatch(/^1234,50\sUS\$ al mes$/);
  expect(screen.getByRole("heading", { name: "Límites de gasto suaves" })).toBeVisible();
});
