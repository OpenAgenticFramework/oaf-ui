// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * An older version opened to be read on the workflow page (test pass, WF-6) over `FakeApi`: the Versions tab's
 * "View" draws that version's graph in place of the current one, read-only, under a banner with its number,
 * its date and the way back; its settings are read in the panel; the list keeps its own actions; `?version=`
 * opens the same view; and any other tab leaves it.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { E1_GRAPH, plantE1Run } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import { tabFromUrl } from "./WorkflowCanvasPage";
import WorkflowPage from "./WorkflowPage";
import { versionFromUrl } from "./versionView";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 30_000 });

const FAST = { lockRenewMs: 40, lockPollMs: 25, saveDelayMs: 5 };
const SLOW = { timeout: 8_000 };

/** "Support intake" published twice: v1 is E1 with no allowed host, v2 adds an `archive` step and a host. */
function twoVersions(fake: FakeApi) {
  fake.me.role = "owner";
  const { workflowId } = plantE1Run(fake, { advance: true });
  const row = fake.workflows.row(workflowId)!;
  row.graph = {
    nodes: [...E1_GRAPH.nodes, { id: "archive", kind: { slug: "output.message", version: 1 }, settings: {}, position: { x: 1500, y: 0 }, mode: "per_item" }],
    edges: [...E1_GRAPH.edges, { from_node: "notify", from_port: "main", to_node: "archive", to_port: "main" }],
  } as never;
  row.settings = { ...row.settings, allowed_hosts: ["hooks.example.com"] };
  fake.workflows.publishAsSomebody(workflowId);
  return workflowId;
}

function stepIds(): string[] {
  return [...screen.getByTestId("version-list").querySelectorAll<HTMLElement>("[data-node]")].map((el) => el.dataset.node!);
}

async function openTab(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("tab", { name }, SLOW));
}

test("View opens version 1 read-only in the page: its steps as they were, its number and date, no edit controls", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await openTab(user, "Versions");
  await user.click(await screen.findByRole("switch", { name: "View as list" }, SLOW));
  await user.click(await screen.findByRole("button", { name: "View version 1" }, SLOW));

  const banner = await screen.findByTestId("version-banner", {}, SLOW);
  expect(banner).toHaveAttribute("data-version", "1");
  expect(banner).toHaveAttribute("data-older", "true");
  expect(within(banner).getByTestId("version-badge")).toHaveTextContent("Older version");
  expect(within(banner).getByTestId("version-number")).toHaveTextContent("Version 1");
  await waitFor(() => expect(within(banner).getByTestId("version-published")).toHaveTextContent(/^Published .+ by .+/), SLOW);
  expect(within(banner).getByTestId("version-read-only")).toHaveTextContent("Read-only");
  expect(new URLSearchParams(window.location.search).get("version")).toBe("1");

  // The graph of version 1: no `archive`, which only version 2 has.
  await screen.findByTestId("version-list", {}, SLOW);
  await waitFor(() => expect(stepIds()).toEqual(["intake", "triage", "urgent", "sign_off", "notify", "reply"]), SLOW);
  // Nothing to edit: no Add step, no step "+", and nothing that adds or deletes on the list.
  expect(screen.queryByRole("button", { name: "Add step" })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Add step after/ })).toBeNull();

  // The panel stays on Versions, and the list keeps its actions: version 1 can still be made live or moved.
  expect(screen.getByRole("tab", { name: "Versions" })).toHaveAttribute("aria-selected", "true");
  const details = await screen.findByTestId("version-details", {}, SLOW);
  expect(within(details).getByRole("heading", { name: "Version 1, read-only" })).toBeVisible();
  expect(screen.getAllByRole("button", { name: "Make this version live" }).length).toBeGreaterThan(0);
  expect(screen.getAllByRole("button", { name: "Move to the current release" }).length).toBeGreaterThan(0);
  // The draft and the lock were not touched by reading.
  expect(fake.workflows.locks.get(workflowId)).toBeUndefined();
});

test("its settings are those it was published with, read-only; version 2 shows its own", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await openTab(user, "Versions");
  await user.click(await screen.findByRole("button", { name: "View version 1" }, SLOW));
  const settings = await screen.findByTestId("workflow-settings", {}, SLOW);
  expect(within(settings).getByText(/These are the settings version 1 was published with/)).toBeVisible();
  const hosts = within(settings).getByRole("textbox", { name: "Hosts it may fetch from" });
  expect(hosts).toHaveAttribute("readonly");
  expect(hosts).toHaveValue("");
  expect(within(settings).queryByRole("button", { name: "Save" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "View version 2" }));
  await waitFor(() => expect(screen.getByTestId("version-banner")).toHaveAttribute("data-version", "2"));
  // Version 2 is the live one: not "older".
  expect(screen.getByTestId("version-banner")).toHaveAttribute("data-older", "false");
  expect(screen.getByTestId("version-badge")).toHaveTextContent("Live version");
  await waitFor(() => expect(within(screen.getByTestId("workflow-settings")).getByRole("textbox", { name: "Hosts it may fetch from" })).toHaveValue("hooks.example.com"), SLOW);
});

test("Back to the current version, and the Viewing button, draw the current graph again and clear the address", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await openTab(user, "Versions");
  await user.click(await screen.findByRole("switch", { name: "View as list" }, SLOW));
  await user.click(await screen.findByRole("button", { name: "View version 1" }, SLOW));
  await screen.findByTestId("version-banner", {}, SLOW);

  await user.click(screen.getByRole("button", { name: "Back to the current version" }));
  await waitFor(() => expect(screen.queryByTestId("version-banner")).toBeNull());
  expect(screen.queryByTestId("version-details")).toBeNull();
  expect(new URLSearchParams(window.location.search).has("version")).toBe(false);
  // The current graph has `archive`.
  await waitFor(() => expect(document.querySelector('[data-node="archive"]')).not.toBeNull(), SLOW);

  // The row's own button toggles it as well.
  await user.click(screen.getByRole("button", { name: "View version 1" }));
  await screen.findByTestId("version-banner", {}, SLOW);
  await user.click(screen.getByRole("button", { name: /^Viewing version 1/ }));
  await waitFor(() => expect(screen.queryByTestId("version-banner")).toBeNull());
});

test("?version= opens Versions with that version drawn; another tab leaves it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  window.history.pushState(null, "", `/workflows/${workflowId}?version=1`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  const banner = await screen.findByTestId("version-banner", {}, SLOW);
  expect(banner).toHaveAttribute("data-version", "1");
  expect(screen.getByRole("tab", { name: "Versions" })).toHaveAttribute("aria-selected", "true");

  await openTab(user, "Runs");
  await waitFor(() => expect(screen.queryByTestId("version-banner")).toBeNull());
  expect(new URLSearchParams(window.location.search).has("version")).toBe(false);
});

test("a version the service does not have says so and keeps the way back", async () => {
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  window.history.pushState(null, "", `/workflows/${workflowId}?version=9`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  const banner = await screen.findByTestId("version-banner", {}, SLOW);
  expect(within(banner).getByRole("button", { name: "Back to the current version" })).toBeVisible();
  expect(await screen.findByRole("alert", {}, SLOW)).toBeVisible();
});

test("a step opened on the older version is read in the panel with no way to change it", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  window.history.pushState(null, "", `/workflows/${workflowId}?version=1`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await user.click(await screen.findByRole("switch", { name: "View as list" }, SLOW));
  await screen.findByTestId("version-list", {}, SLOW);
  const row = await waitFor(() => {
    const el = screen.getByTestId("version-list").querySelector<HTMLElement>('[data-node="notify"]');
    expect(el).not.toBeNull();
    return el!;
  }, SLOW);
  await user.click(within(row).getByRole("button"));
  const panel = await screen.findByTestId("node-panel", {}, SLOW);
  expect(panel).toBeVisible();
  for (const field of within(panel).queryAllByRole("textbox")) expect(field).toHaveAttribute("readonly");
  expect(fake.workflows.locks.get(workflowId)).toBeUndefined();
});

test("the address helpers: only a whole version number counts, and it opens Versions unless a run is named", () => {
  expect(versionFromUrl("?version=3")).toBe(3);
  for (const bad of ["", "?version=", "?version=0", "?version=-1", "?version=1.5", "?version=abc", "?version=99999999999"]) expect(versionFromUrl(bad)).toBeNull();
  expect(tabFromUrl("?version=2")).toBe("versions");
  expect(tabFromUrl("?tab=edit&version=2")).toBe("versions");
  expect(tabFromUrl("?run=run_1&version=2")).toBe("runs");
  expect(tabFromUrl("?tab=runs")).toBe("runs");
});
