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
import { i18n } from "../../i18n";
import { E1_GRAPH, plantE1Run } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import { tabFromUrl } from "./WorkflowCanvasPage";
import WorkflowPage from "./WorkflowPage";
import { versionFromUrl, versionToRead } from "./versionView";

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
  expect(within(banner).getByTestId("version-badge")).toHaveAttribute("data-tone", "neutral");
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
  // The live one in the success tone with its own icon; an older one stays neutral.
  expect(screen.getByTestId("version-badge")).toHaveAttribute("data-tone", "ok");
  await waitFor(() => expect(within(screen.getByTestId("workflow-settings")).getByRole("textbox", { name: "Hosts it may fetch from" })).toHaveValue("hooks.example.com"), SLOW);
});

test("Back to the current version, and the pressed View button, draw the current graph again and clear the address", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await openTab(user, "Versions");
  await user.click(await screen.findByRole("switch", { name: "View as list" }, SLOW));
  await user.click(await screen.findByRole("button", { name: "View version 1" }, SLOW));
  await screen.findByTestId("version-banner", {}, SLOW);

  await user.click(screen.getByTestId("version-back"));
  await waitFor(() => expect(screen.queryByTestId("version-banner")).toBeNull());
  // The button pressed went away: focus is on that version's View, in the panel still open.
  await waitFor(() => expect(screen.getByTestId("version-view-1")).toHaveFocus());
  expect(screen.queryByTestId("version-details")).toBeNull();
  expect(new URLSearchParams(window.location.search).has("version")).toBe(false);
  // The current graph has `archive`.
  await waitFor(() => expect(document.querySelector('[data-node="archive"]')).not.toBeNull(), SLOW);

  // The row's own button toggles it as well.
  await user.click(screen.getByRole("button", { name: "View version 1" }));
  await screen.findByTestId("version-banner", {}, SLOW);
  await user.click(screen.getByRole("button", { name: "View version 1", pressed: true }));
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
  // The marks say nothing the service denied: no "Older version", no "Version 9", in the banner or the head.
  expect(within(banner).queryByTestId("version-badge")).toBeNull();
  expect(within(banner).queryByTestId("version-number")).toBeNull();
  expect(screen.queryByTestId("version-header-line")).toBeNull();
  expect(screen.getByTestId("version-header-back")).toBeVisible();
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
  // A run named wins for the page too: no version is read, so the tab and the stage agree.
  expect(versionToRead("?version=2")).toBe(2);
  expect(versionToRead("?run=run_1&version=2")).toBeNull();
  expect(tabFromUrl("?tab=runs")).toBe("runs");
});

test("a run named with a version opens the run's tab with no older version drawn", async () => {
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  window.history.pushState(null, "", `/workflows/${workflowId}?run=run_1&version=1`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  expect(await screen.findByRole("tab", { name: "Runs" }, SLOW)).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByTestId("version-banner")).toBeNull();
  expect(screen.queryByTestId("version-header-line")).toBeNull();
});

test("the row's button says it is pressed while its version is open, with the same words and name (WCAG 2.5.3)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await openTab(user, "Versions");
  const view = await screen.findByRole("button", { name: "View version 1" }, SLOW);
  expect(view).toHaveAttribute("aria-pressed", "false");
  expect(view).toHaveTextContent(/^View$/);
  expect(view).not.toHaveClass("bg-accent-subtle");
  await user.click(view);
  await waitFor(() => expect(screen.getByTestId("version-view-1")).toHaveAttribute("aria-pressed", "true"), SLOW);
  const pressed = screen.getByTestId("version-view-1");
  // Only the state and the style change: the words and the name stay, and the name holds the words.
  expect(pressed).toHaveAccessibleName("View version 1");
  expect(pressed).toHaveTextContent(/^View$/);
  // Pressed is never the tint alone: a 2 px edge in the ink (1 px border and a 1 px inset line).
  expect(pressed).toHaveClass("bg-accent-subtle", "border-fg", "shadow-[inset_0_0_0_1px_var(--oaf-color-fg)]");
  expect(pressed.className).not.toMatch(/\bborder-accent\b/);
  expect(screen.queryByRole("button", { name: /Viewing/ })).toBeNull();
  // Another version's button is not pressed.
  expect(screen.getByTestId("version-view-2")).toHaveAttribute("aria-pressed", "false");
});

test("in Spanish the button reads Ver in both states and its name is Ver la versión N", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  await i18n.changeLanguage("es");
  try {
    await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
    await openTab(user, "Versiones");
    const view = await screen.findByRole("button", { name: "Ver la versión 1" }, SLOW);
    expect(view).toHaveTextContent(/^Ver$/);
    await user.click(view);
    await waitFor(() => expect(screen.getByTestId("version-view-1")).toHaveAttribute("aria-pressed", "true"), SLOW);
    expect(screen.getByTestId("version-view-1")).toHaveAccessibleName("Ver la versión 1");
    expect(screen.getByTestId("version-view-1")).toHaveTextContent(/^Ver$/);
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("while an older version is read the head says so, with a way back, and offers nothing for the draft", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableWorkflowAssistant();
  const workflowId = twoVersions(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  // The next version being edited, with a change to publish: the head offers Save state and Publish.
  await user.click(await screen.findByRole("tab", { name: "Edit" }, SLOW));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), SLOW);
  await user.click(screen.getByTestId("add-step"));
  await user.click(within(await screen.findByTestId("add-step-list")).getByRole("button", { name: "Add Approval" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), SLOW);
  expect(await screen.findByTestId("publish-with-tests")).toBeVisible();
  expect(screen.queryByTestId("version-header-line")).toBeNull();
  await user.click(await screen.findByRole("button", { name: "More actions" }));
  expect((await screen.findAllByRole("menuitem")).map((i) => i.textContent)).toEqual(expect.arrayContaining(["Export", "Change with the assistant"]));
  await user.keyboard("{Escape}");

  await openTab(user, "Versions");
  await user.click(await screen.findByRole("button", { name: "View version 1" }, SLOW));
  expect(await screen.findByTestId("version-header-line", {}, SLOW)).toHaveTextContent("Reading version 1");
  // Nothing of the draft: no Publish, no save state; the lock is still the person's, nothing was released.
  expect(screen.queryByTestId("publish-with-tests")).toBeNull();
  expect(screen.queryByTestId("save-status")).toBeNull();
  expect(fake.workflows.locks.get(workflowId)?.holder).toBe(fake.me.user_id);
  // The menu drops what acts on the draft, and Copy, which copies the current version or the draft, not the one read.
  await user.click(screen.getByRole("button", { name: "More actions" }));
  const items = (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
  expect(items).not.toContain("Export");
  expect(items).not.toContain("Change with the assistant");
  expect(items).not.toContain("Copy");
  await user.keyboard("{Escape}");

  await user.click(screen.getByTestId("version-header-back"));
  await waitFor(() => expect(screen.queryByTestId("version-header-line")).toBeNull());
  expect(screen.queryByTestId("version-banner")).toBeNull();
  expect(new URLSearchParams(window.location.search).has("version")).toBe(false);
  // Back on the current version everything is as before.
  expect(await screen.findByTestId("publish-with-tests")).toBeVisible();
  expect(screen.getByTestId("save-status")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "More actions" }));
  expect((await screen.findAllByRole("menuitem")).map((i) => i.textContent)).toEqual(expect.arrayContaining(["Export", "Change with the assistant"]));
});

test("with no draft being edited the head still names the version read and has the way back", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  window.history.pushState(null, "", `/workflows/${workflowId}?version=1`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  const line = await screen.findByTestId("version-header-line", {}, SLOW);
  expect(line).toHaveTextContent("Reading version 1");
  const back = screen.getByTestId("version-header-back");
  // The same name as the banner's button, which does the same.
  expect(back).toHaveAccessibleName("Back to the current version");
  expect(screen.getByTestId("version-back")).toHaveAccessibleName("Back to the current version");
  expect(screen.queryByTestId("publish-with-tests")).toBeNull();
  await user.click(back);
  await waitFor(() => expect(screen.queryByTestId("version-banner")).toBeNull());
  expect(screen.queryByTestId("version-header-back")).toBeNull();
});

test("a save of the draft that failed still says so while a version is read", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await user.click(await screen.findByRole("tab", { name: "Edit" }, SLOW));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), SLOW);
  fake.failNext("PATCH", `/v1/workflows/${workflowId}`, 500, "platform.unavailable");
  await user.click(screen.getByTestId("add-step"));
  await user.click(within(await screen.findByTestId("add-step-list")).getByRole("button", { name: "Add Approval" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "error"), SLOW);

  await openTab(user, "Versions");
  await user.click(await screen.findByRole("button", { name: "View version 1" }, SLOW));
  await screen.findByTestId("version-header-line", {}, SLOW);
  expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "error");
  expect(screen.queryByTestId("publish-with-tests")).toBeNull();
});

test("Back with the panel closed puts focus on the page heading, the View that opened it being out of sight", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  window.history.pushState(null, "", `/workflows/${workflowId}?version=1`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await screen.findByTestId("version-header-line", {}, SLOW);
  await user.click(screen.getByRole("button", { name: "Close panel" }));
  await waitFor(() => expect(document.querySelector(".oaf-rpanel")).toHaveAttribute("data-state", "closed"));

  await user.click(screen.getByTestId("version-header-back"));
  await waitFor(() => expect(screen.queryByTestId("version-banner")).toBeNull());
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
});

// ---- feedback states (approved 2026-12-20): loading A -------------------------------------------------

test("while the workflow is read the page says Loading the workflow with its shape, after a moment", async () => {
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    `/v1/workflows/${workflowId}`,
    async (req) => {
      await held;
      return fake.answerUnheld(req);
    },
    100,
  );
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  const loading = await screen.findByTestId("workflow-loading", {}, SLOW);
  await waitFor(() => expect(within(loading).getByRole("status")).toHaveTextContent("Loading the workflow"));
  // Its status is spoken: not inside the busy placeholder.
  expect(within(loading).getByRole("status").closest("[aria-busy]")).toBeNull();
  expect(loading.querySelector("[aria-busy=true]")).not.toBeNull();
  expect(loading.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(0);
  release();
  await waitFor(() => expect(screen.queryByTestId("workflow-loading")).toBeNull(), SLOW);
});

test("the versions say Loading versions with placeholder rows while they are read", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const workflowId = twoVersions(fake);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    `/v1/workflows/${workflowId}/versions`,
    async (req) => {
      await held;
      return fake.answerUnheld(req);
    },
    100,
  );
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await openTab(user, "Versions");
  const loading = await screen.findByTestId("workflow-versions-loading", {}, SLOW);
  await waitFor(() => expect(within(loading).getByRole("status")).toHaveTextContent("Loading versions"));
  release();
  await waitFor(() => expect(screen.queryByTestId("workflow-versions-loading")).toBeNull(), SLOW);
  expect(await screen.findByRole("button", { name: "View version 1" }, SLOW)).toBeVisible();
});
