// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Telemetry, { carriesCredential } from "./Telemetry";

function operatorFake(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  return fake;
}

async function choose(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole("combobox", { name }));
  await user.click(await screen.findByRole("option", { name: option }));
}

test("operator_sets_telemetry_endpoint_without_any_secret_field", async () => {
  const fake = operatorFake();
  const user = userEvent.setup();
  const { container } = await renderSignedIn(fake, () => <Telemetry />);

  const endpoint = await screen.findByLabelText("Endpoint");
  // Exactly three controls and no fourth: no header, token, password or secret field of any kind.
  expect(screen.getByRole("checkbox", { name: "Export telemetry" })).not.toBeChecked();
  expect(screen.getByRole("combobox", { name: "Protocol" })).toBeVisible();
  // (Radix keeps an `aria-hidden` native select behind its combobox for forms; it is the same control.)
  expect(container.querySelectorAll('input, textarea, select:not([aria-hidden="true"]), [role=combobox]')).toHaveLength(3);
  expect(container.querySelector('input[type="password"]')).toBeNull();
  expect(screen.queryByLabelText(/header|token|secret|password|key/i)).toBeNull();
  // The field itself warns against putting a credential in the address.
  expect(screen.getByText(/Do not put a username, password, token or query string in it/)).toBeVisible();

  await user.click(screen.getByRole("checkbox", { name: "Export telemetry" }));
  await user.type(endpoint, "http://otel-collector:4318");
  await choose(user, "Protocol", "HTTP (protobuf)");
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("Saved. Each service picks this up when it next starts.")).toBeVisible();
  const puts = fake.requestsTo("/v1/operator/telemetry", "PUT");
  expect(puts).toHaveLength(1);
  // Exactly the three fields, nothing that could carry a header or a secret.
  expect(puts[0].body).toEqual({ enabled: true, endpoint: "http://otel-collector:4318", protocol: "http/protobuf" });
  expect(fake.telemetry).toEqual({ enabled: true, endpoint: "http://otel-collector:4318", protocol: "http/protobuf" });
});

test("an endpoint carrying a credential is stopped before it is sent", async () => {
  const fake = operatorFake();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Telemetry />);

  await user.type(await screen.findByLabelText("Endpoint"), "https://user:hunter2@collector:4318");
  expect(screen.getByText(/This address carries a username, password, query or fragment/)).toBeVisible();
  expect(screen.getByLabelText("Endpoint")).toHaveAttribute("aria-invalid", "true");
  // Not usable, and says why (feedback states, approved 7a): focusable, aria-disabled, with its reason.
  const save = screen.getByRole("button", { name: "Save" });
  expect(save).toHaveAttribute("aria-disabled", "true");
  expect(save).toHaveAccessibleDescription("Fix the fields with a problem first.");
  await user.click(save);
  expect(fake.requestsTo("/v1/operator/telemetry", "PUT")).toEqual([]);
  // Submitting with Enter is stopped the same way: nothing reaches the service.
  await user.type(screen.getByLabelText("Endpoint"), "{Enter}");
  expect(fake.requestsTo("/v1/operator/telemetry", "PUT")).toEqual([]);
});

test.each([
  ["https://u:p@collector:4318", true],
  ["https://u@collector:4318", true],
  ["https://collector:4318/v1?api_key=abc", true],
  ["https://collector:4318/#token", true],
  ["https://collector:4318/v1/traces", false],
  ["http://otel-collector:4317", false],
  ["", false],
])("carriesCredential(%s) is %s", (endpoint, expected) => {
  expect(carriesCredential(endpoint)).toBe(expected);
});

test("turning export on with no endpoint is refused by the service and the refusal is shown", async () => {
  const fake = operatorFake();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Telemetry />);

  await user.click(await screen.findByRole("checkbox", { name: "Export telemetry" }));
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("These telemetry settings are not valid.");
  expect(screen.queryByText(/^Saved\./)).toBeNull();
  // What was chosen stays, so the refusal costs a correction rather than starting over.
  expect(screen.getByRole("checkbox", { name: "Export telemetry" })).toBeChecked();
  expect(fake.telemetry.enabled).toBe(false);
});

test("the stored settings are what the form opens with", async () => {
  const fake = operatorFake();
  fake.telemetry = { enabled: true, endpoint: "http://otel-collector:4317", protocol: "grpc" };
  await renderSignedIn(fake, () => <Telemetry />);

  expect(await screen.findByLabelText("Endpoint")).toHaveValue("http://otel-collector:4317");
  expect(screen.getByRole("checkbox", { name: "Export telemetry" })).toBeChecked();
  expect(screen.getByRole("combobox", { name: "Protocol" })).toHaveTextContent("gRPC");
});

test("a refused read is shown, not an empty form", async () => {
  const fake = operatorFake();
  fake.failNext("GET", "/v1/operator/telemetry", 403, "auth.operator_required");
  await renderSignedIn(fake, () => <Telemetry />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Only the operator of this server can do this.");
  expect(screen.queryByLabelText("Endpoint")).toBeNull();
});
