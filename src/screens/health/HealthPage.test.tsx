// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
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
