// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Connections from "./Connections";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const DIGEST = `sha256:${"a".repeat(64)}`;

const ENTRY = {
  slug: "github",
  title: "GitHub",
  description: "Repositories and their stars.",
  server_host: "api.github.com",
  keywords: [],
  enabled: true,
  settings_revision: 1,
  document_digest: DIGEST,
  imports: [],
  addable_public: ["repos/list-for-org"],
  addable_with_connection: ["repos/list-for-org", "repos/list-private"],
  connection_kinds: ["github_token"],
  operations: [
    { key: "repos/list-for-org", method: "GET", path: "/orgs/{org}/repos", summary: "List organization repositories", effect: "read", needs_connection: false },
    { key: "repos/list-private", method: "GET", path: "/user/repos", summary: "List your repositories", effect: "read", needs_connection: true },
  ],
};

function seed(fake: FakeApi) {
  fake.on("GET", "/v1/openapi-imports", () => json({ items: [], next_cursor: null }), 5);
  fake.on("GET", "/v1/api-catalogue", () => json({ items: [ENTRY], next_cursor: null }), 5);
  fake.on("GET", "/v1/api-catalogue/github", () => json(ENTRY), 5);
}

test("add_an_api_from_the_catalogue_sends_only_the_picked_public_operations", async () => {
  const fake = new FakeApi();
  seed(fake);
  fake.on("POST", "/v1/api-catalogue/github/import", () => json({ id: "opi_1" }));
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Add an API" }));
  const dialog = await screen.findByRole("dialog");
  const pub = await within(dialog).findByRole("checkbox", { name: /orgs\/\{org\}\/repos/ });
  // Needs a connection, and none is chosen: offered, not pickable.
  expect(within(dialog).getByRole("checkbox", { name: /\/user\/repos/ })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "Add as tools" })).toBeDisabled();
  await user.click(pub);
  await user.click(within(dialog).getByRole("button", { name: "Add as tools" }));

  await screen.findByText("Added 1 operation(s) of GitHub as tools.");
  const sent = fake.requests.filter((r) => r.method === "POST" && r.path === "/v1/api-catalogue/github/import");
  expect(sent.map((r) => r.body)).toEqual([{ operations: ["repos/list-for-org"], connection_id: null }]);
});

test("add_an_api_from_a_description_imports_what_was_previewed_with_its_digest", async () => {
  const fake = new FakeApi();
  seed(fake);
  const preview = {
    title: "Weather",
    server_host: "api.weather.example",
    document_digest: DIGEST,
    operations: [
      { key: "forecast", method: "GET", path: "/forecast", summary: "Forecast", effect: "read", importable: true },
      { key: "upload", method: "POST", path: "/upload", summary: null, effect: "write_act", importable: false },
    ],
  };
  fake.on("POST", "/v1/openapi-imports/preview", () => json(preview), 2);
  fake.on("POST", "/v1/openapi-imports", () => json({ id: "opi_2", name: "Weather" }, 201));
  await renderSignedIn(fake, () => <Connections path="/connections/apis" />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Add an API" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("tab", { name: "From a description" }));
  const url = await within(dialog).findByLabelText("Address of the description");
  await user.clear(url);
  await user.type(url, "https://api.weather.example/openapi.json");
  await user.click(within(dialog).getByRole("button", { name: "Show the operations" }));
  const forecast = await within(dialog).findByRole("checkbox", { name: /\/forecast/ });
  expect(within(dialog).getByRole("checkbox", { name: /\/upload/ })).toBeDisabled();
  await user.click(forecast);

  // Editing the address drops the preview: nothing is imported that was not shown.
  await user.type(url, "x");
  expect(within(dialog).queryByRole("checkbox", { name: /\/forecast/ })).toBeNull();
  expect(within(dialog).getByRole("button", { name: "Show the operations" })).toBeEnabled();
  // Back to the address that was previewed: its preview, and the pick made on it, are back.
  await user.type(url, "{Backspace}");
  expect(await within(dialog).findByRole("checkbox", { name: /\/forecast/ })).toBeChecked();
  await user.click(within(dialog).getByRole("button", { name: "Add as tools" }));

  await screen.findByText("Added 1 operation(s) of Weather as tools.");
  await waitFor(() => expect(fake.requests.filter((r) => r.method === "POST" && r.path === "/v1/openapi-imports")).toHaveLength(1));
  const created = fake.requests.find((r) => r.method === "POST" && r.path === "/v1/openapi-imports")!;
  expect(created.body).toEqual({ document_url: "https://api.weather.example/openapi.json", operations: ["forecast"], expected_digest: DIGEST, name: "Weather" });
});
