// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The workflows list (oaf-ui#24) over `FakeApi`. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { ROLES_KEY, createQueryClient } from "../../api/react";
import { provideQueryClient, renderSignedIn } from "../harness";
import WorkflowList from "./WorkflowList";

afterEach(() => window.history.pushState(null, "", "/"));

test("no workflows at all is the teaching empty state, offering the builder and New workflow", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByRole("heading", { name: "No workflows yet" }, { timeout: 5_000 })).toBeVisible();
  // Both choices above it: the assistant's builder and by hand.
  expect(screen.getByRole("link", { name: "Build with the assistant" })).toHaveAttribute("href", "/workflows/build");
  expect(screen.getByRole("button", { name: "New workflow" })).toBeVisible();
  // And the general offer every empty area makes (amendment A5a).
  expect(screen.getByRole("button", { name: "Ask the assistant" })).toBeVisible();
});

test("Build with the assistant goes to the workflow builder (OpenAgenticFramework#606)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("table", { name: "Workflows" }, { timeout: 5_000 });
  await user.click(screen.getByRole("link", { name: "Build with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toBe("/workflows/build"));
});

test("a role with workflow.edit and no assistant.converse gets New workflow only, and the general offer", async () => {
  const fake = new FakeApi();
  const client = createQueryClient();
  client.setQueryData(ROLES_KEY, [{ role: fake.me.role, actions: ["workflow.read", "workflow.edit"] }]);
  provideQueryClient(fake, client);
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByRole("heading", { name: "No workflows yet" }, { timeout: 5_000 })).toBeVisible();
  expect(screen.getByRole("button", { name: "New workflow" })).toBeVisible();
  expect(screen.queryByRole("link", { name: "Build with the assistant" })).toBeNull();
  expect(screen.getByRole("button", { name: "Ask the assistant" })).toBeVisible();
});

test("lists workflows with their state, and the search is the service's", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  const published = fake.workflows.draft("Order sync");
  fake.workflows.publishAsSomebody(published.id);
  await renderSignedIn(fake, () => <WorkflowList />);
  const table = await screen.findByRole("table", { name: "Workflows" }, { timeout: 5_000 });
  expect(within(table).getByRole("link", { name: "Order sync" })).toHaveAttribute("href", `/workflows/${published.id}`);
  expect(within(table).getByText("Published")).toBeVisible();
  expect(within(table).getByText("Draft")).toBeVisible();
  await user.type(screen.getByRole("searchbox", { name: "Search workflows" }), "order");
  await waitFor(() => expect(fake.requestsTo("/v1/workflows", "GET").at(-1)!.query.get("q")).toBe("order"));
  await waitFor(() => expect(within(screen.getByRole("table", { name: "Workflows" })).queryByRole("link", { name: "Support intake" })).toBeNull());
});

test("New workflow creates a draft, holds its lock, and opens it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <WorkflowList />);
  await user.click(await screen.findByRole("button", { name: "New workflow" }, { timeout: 5_000 }));
  await user.type(screen.getByLabelText("Name"), "Lead router");
  await user.click(screen.getByRole("button", { name: "Create" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/wf_/));
  const id = decodeURIComponent(window.location.pathname.split("/")[2]);
  expect(fake.workflows.row(id)?.name).toBe("Lead router");
  expect(fake.workflows.locks.get(id)?.holder).toBe(fake.me.user_id);
});

test("a role without workflow.edit is not offered New workflow", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  fake.workflows.draft("Support intake");
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("table", { name: "Workflows" }, { timeout: 5_000 });
  expect(screen.queryByRole("button", { name: "New workflow" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Build with the assistant" })).toBeNull();
});
