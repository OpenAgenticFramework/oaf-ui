// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { createApiClient } from "../../api/client";
import { errorResponse, FakeApi } from "../../api/fake";
import { ApiProvider } from "../../api/react";
import { SessionHolder } from "../../api/session";
import HealthPage from "./HealthPage";

function renderWith(fake: FakeApi) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  render(
    <ApiProvider client={createApiClient(fake.baseUrl, session)} session={session}>
      <HealthPage apiBaseUrl={fake.baseUrl} />
    </ApiProvider>,
  );
}

test("shows API version and commit", async () => {
  renderWith(new FakeApi());
  expect(await screen.findByText(/0\.0\.1/)).toBeVisible();
  expect(screen.getByText(/abc123/)).toBeVisible();
});

test("an empty commit is said to be not recorded, rather than left blank", async () => {
  const fake = new FakeApi();
  fake.on("GET", "/v1/health", () => new Response(JSON.stringify({ status: "ok", version: "0.2.2", commit: "" }), { status: 200, headers: { "content-type": "application/json" } }));
  renderWith(fake);
  expect(await screen.findByText("Commit: not recorded")).toBeVisible();
  expect(screen.queryByText(/^Commit:\s*$/)).toBeNull();
});

test("is headed like every other page", async () => {
  renderWith(new FakeApi());
  const heading = await screen.findByRole("heading", { level: 1, name: "Server status" });
  expect(heading).toHaveClass("text-2xl", "font-semibold", "text-fg");
  expect(heading).not.toHaveClass("mb-4");
});

test("says plainly when the API cannot be reached", async () => {
  const fake = new FakeApi();
  fake.setNetworkDown(true);
  renderWith(fake);
  expect(await screen.findByText("Can't reach the server at http://api.test")).toBeVisible();
});

test("a non-ok response is also reported as unreachable", async () => {
  const fake = new FakeApi();
  fake.on("GET", "/v1/health", () => errorResponse(503, "platform.internal"));
  renderWith(fake);
  expect(await screen.findByText("Can't reach the server at http://api.test")).toBeVisible();
});

test("an unreachable server is the offline banner, with Try again that reads it again", async () => {
  const fake = new FakeApi();
  fake.setNetworkDown(true);
  renderWith(fake);
  const banner = (await screen.findByText("Can't reach the server at http://api.test")).closest("[data-tone]");
  expect(banner).toHaveAttribute("data-tone", "offline");
  expect(banner).toHaveAttribute("role", "alert");
  fake.setNetworkDown(false);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/0\.0\.1/)).toBeVisible();
});

test("the status the server reports is a badge: green when ok, amber otherwise", async () => {
  renderWith(new FakeApi());
  expect(await screen.findByTestId("health-status")).toHaveAttribute("data-tone", "ok");
});

test("a status other than ok is a warning badge", async () => {
  const fake = new FakeApi();
  fake.on("GET", "/v1/health", () => new Response(JSON.stringify({ status: "degraded", version: "0.2.2", commit: "x" }), { status: 200, headers: { "content-type": "application/json" } }));
  renderWith(fake);
  expect(await screen.findByTestId("health-status")).toHaveAttribute("data-tone", "warning");
});

test("the check in flight is the activity spinner as a polite status", () => {
  renderWith(new FakeApi());
  const checking = screen.getByTestId("health-checking");
  expect(checking).toHaveAttribute("role", "status");
  expect(checking).toHaveClass("text-activity");
  expect(checking.closest("main")).toHaveAttribute("aria-busy", "true");
});
