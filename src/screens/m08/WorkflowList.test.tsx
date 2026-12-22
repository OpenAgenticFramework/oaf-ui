// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The workflows list (oaf-ui#24, oaf-ui#121) over `FakeApi`. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { ROLES_KEY, createQueryClient } from "../../api/react";
import { provideQueryClient, renderSignedIn } from "../harness";
import WorkflowList from "./WorkflowList";

afterEach(() => window.history.pushState(null, "", "/"));

test("no workflows at all is the teaching empty state; its Ask the assistant opens New workflow on the assistant", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.makeAssistantReady();
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByRole("heading", { name: "No workflows yet" }, { timeout: 5_000 })).toBeVisible();
  // One way in (decision 27): New workflow, and no separate builder link.
  expect(screen.getByRole("button", { name: "New workflow" })).toBeVisible();
  expect(screen.queryByRole("link", { name: "Build with the assistant" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Ask the assistant" }));
  const dialog = await screen.findByRole("dialog", { name: "New workflow" });
  await waitFor(() => expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked());
});

test("the header keeps New workflow as its one button; Export and Import are in the ⋯ menu", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  expect(screen.queryByRole("link", { name: "Export" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Import" })).toBeNull();
  await user.click(await screen.findByRole("button", { name: "More actions" }));
  const menu = await screen.findByRole("menu");
  expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Export", "Import"]);
  await user.click(within(menu).getByRole("menuitem", { name: "Import" }));
  expect(window.location.pathname).toBe("/workflows/import");
});

test("New workflow opens the modal over the list, and ?new=1 opens it once and leaves the address", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  window.history.pushState(null, "", "/workflows?new=1");
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByRole("dialog", { name: "New workflow" }, { timeout: 5_000 })).toBeVisible();
  expect(window.location.search).toBe("");
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await user.click(screen.getByRole("button", { name: "New workflow" }));
  expect(await screen.findByRole("dialog", { name: "New workflow" })).toBeVisible();
});

test("a role with workflow.edit and no assistant.converse is offered New workflow, with the assistant disabled in it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const client = createQueryClient();
  client.setQueryData(ROLES_KEY, [{ role: fake.me.role, actions: ["workflow.read", "workflow.edit"] }]);
  provideQueryClient(fake, client);
  await renderSignedIn(fake, () => <WorkflowList />);
  expect(await screen.findByRole("heading", { name: "No workflows yet" }, { timeout: 5_000 })).toBeVisible();
  expect(screen.getByRole("button", { name: "Ask the assistant" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "New workflow" }));
  const dialog = await screen.findByRole("dialog", { name: "New workflow" });
  expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeDisabled();
  expect(within(dialog).getByRole("radio", { name: "Blank" })).toBeChecked();
});

test("lists workflows with their state, and the search is the service's", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  const published = fake.workflows.draft("Order sync");
  fake.workflows.publishAsSomebody(published.id);
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  expect(within(list).getByRole("link", { name: "Order sync" })).toHaveAttribute("href", `/workflows/${published.id}`);
  expect(within(list).getByText("Published")).toBeVisible();
  expect(within(list).getByText("Draft")).toBeVisible();
  await user.type(screen.getByRole("searchbox", { name: "Search workflows" }), "order");
  await waitFor(() => expect(fake.requestsTo("/v1/workflows", "GET").at(-1)!.query.get("q")).toBe("order"));
  await waitFor(() => expect(within(screen.getByRole("list", { name: "Workflows" })).queryByRole("link", { name: "Support intake" })).toBeNull());
});

test("each card is one link to its workflow and shows its last run, read once with a page of one", async () => {
  const fake = new FakeApi();
  const ran = fake.workflows.draft("Order sync");
  const intake = fake.workflows.draft("Support intake");
  fake.plantWorkflowRun({ workflowId: ran.id, version: null, script: [{ status: "failed", events: [{ type: "run.run.failed", payload: {} }] }], advance: true });
  await renderSignedIn(fake, () => <WorkflowList />);
  const list = await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const card = (name: string) => within(list).getAllByRole("listitem").find((item) => within(item).queryByRole("link", { name }))!;
  const sync = card("Order sync");
  expect(within(sync).getByText("Last run")).toBeVisible();
  expect(await within(sync).findByText("Failed")).toBeVisible();
  // The workflow's link is the card's only target: the last run is text, not a second link.
  expect(within(sync).getAllByRole("link")).toHaveLength(1);
  expect(within(sync).getByRole("link")).toHaveAttribute("href", `/workflows/${ran.id}`);
  expect(within(sync).getByRole("heading", { level: 2, name: "Order sync" })).toBeVisible();
  expect(await within(card("Support intake")).findByText("No runs yet")).toBeVisible();
  // One read a card, a page of one, filtered by the workflow: never the whole run list.
  const reads = fake.requestsTo("/v1/runs", "GET");
  expect(reads).toHaveLength(2);
  expect(reads.map((r) => r.query.get("limit"))).toEqual(["1", "1"]);
  expect(reads.map((r) => r.query.get("workflow_id")).sort()).toEqual([ran.id, intake.id].sort());
});

test("a role without workflow.edit is not offered New workflow", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  fake.workflows.draft("Support intake");
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  expect(screen.queryByRole("button", { name: "New workflow" })).toBeNull();
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
});

test("a search that matches nothing says so once, politely, and Clear search brings the list back", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  await renderSignedIn(fake, () => <WorkflowList />);
  await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 });
  const said = screen.getByTestId("no-match-status");
  expect(said).toHaveTextContent("");
  await user.type(screen.getByRole("searchbox", { name: "Search workflows" }), "zzqx");
  expect(await screen.findByRole("heading", { name: "No workflows match" }, { timeout: 5_000 })).toBeVisible();
  await waitFor(() => expect(said).toHaveTextContent('Nothing matches "zzqx".'), { timeout: 3_000 });
  await user.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getByRole("searchbox", { name: "Search workflows" })).toHaveValue("");
  expect(await within(await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 })).findByRole("link", { name: "Support intake" })).toBeVisible();
});

test("while the first page is read the list shows the loading bar, label and card skeletons, busy", async () => {
  const fake = new FakeApi();
  fake.workflows.draft("Support intake");
  let answer: () => void = () => {};
  const gate = new Promise<void>((resolve) => (answer = resolve));
  fake.on("GET", "/v1/workflows", async (req) => {
    await gate;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <WorkflowList />);
  const loading = await screen.findByTestId("workflows-loading", {}, { timeout: 5_000 });
  await waitFor(() => expect(within(loading).getByRole("status")).toHaveTextContent("Loading workflows"));
  // Its status is spoken: not inside the busy placeholder.
  expect(within(loading).getByRole("status").closest("[aria-busy]")).toBeNull();
  expect(loading.querySelector("[aria-busy=true]")).not.toBeNull();
  expect(loading.querySelectorAll("[data-skeleton]")).toHaveLength(6);
  answer();
  expect(await screen.findByRole("list", { name: "Workflows" }, { timeout: 5_000 })).toBeVisible();
  expect(screen.queryByTestId("workflows-loading")).toBeNull();
});
