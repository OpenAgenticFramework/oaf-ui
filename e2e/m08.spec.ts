// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow editor (oaf-ui#24, slice 1) in a real browser, over `FakeApi`'s M08 operations
 * through the development harness (`?workflows`): build the exit-check workflow by hand, a published
 * workflow opens read-only, a viewer of a locked draft sees the holder's save within three seconds,
 * and every screen passes axe in both themes.
 *
 * Publish is oaf-api#58's and is not offered yet, so the build test ends at a draft whose last save
 * reported no problems: the graph the API holds is the one publish would freeze.
 */
import { expect, test, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled, showSteps } from "./helpers";

interface Graph {
  nodes: { id: string; kind: { slug: string }; settings: Record<string, unknown> }[];
  edges: { from_node: string; from_port: string; to_node: string; to_port: string }[];
}
interface Planted {
  open: string;
  published: string;
  locked: string;
  saves: Record<string, Graph[]>;
}

/**
 * The workflow screens are a lazy chunk (they carry the canvas), which the development server compiles
 * on first request: the first open in a fresh worker takes longer than the 5 s default on a loaded host.
 */
const FIRST_PAINT_MS = 15_000;

const planted = (page: Page) => page.evaluate(() => (window as unknown as { __oafWorkflows(): Planted }).__oafWorkflows());

async function visit(page: Page, at: string, query = "", theme: "light" | "dark" = "light") {
  await page.goto(`/ds-gallery.html?screens&workflows&theme=${theme}&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: FIRST_PAINT_MS });
}

async function openWorkflow(page: Page, name: string, query = "", theme: "light" | "dark" = "light") {
  await visit(page, "/workflows", query, theme);
  await page.locator("#main").getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: FIRST_PAINT_MS });
}

const edges = (g: Graph) => g.edges.map((e) => `${e.from_node}.${e.from_port}->${e.to_node}.${e.to_port}`);

test("test_build_exit_check_workflow_by_hand", async ({ page }) => {
  test.setTimeout(120_000);
  await openWorkflow(page, "Support intake");
  await expect(page.getByRole("status").filter({ hasText: "You are editing" }).or(page.getByTestId("save-status"))).toBeVisible();
  const palette = page.getByRole("navigation", { name: "Add a step" });
  const panel = page.getByTestId("node-panel");

  // webhook → agent → if → approval → respond, each added from the palette, which opens its panel.
  await palette.getByRole("button", { name: "Add Webhook" }).click();
  await expect(panel.getByRole("heading", { name: "webhook (Webhook)" })).toBeVisible();
  await panel.getByLabel("When to answer").selectOption({ label: "With the workflow's result" });

  await palette.getByRole("button", { name: "Add Agent", exact: true }).click();
  await expect(panel.getByRole("heading", { name: "published (Agent)" })).toBeVisible();
  await panel.getByLabel("Agent", { exact: true }).fill("agt_support");

  await palette.getByRole("button", { name: "Add If" }).click();
  await panel.getByLabel("Condition").fill("item.data.urgent");

  await palette.getByRole("button", { name: "Add Approval" }).click();
  await panel.getByLabel("Subject").fill("Send the reply");
  // The deadline outcome offers only reject or fail the run (Task 6), never approve.
  await expect(panel.getByLabel("When the deadline passes").locator("option")).toHaveText(["Default", "Reject", "Fail the run"]);
  await panel.getByLabel("When the deadline passes").selectOption({ label: "Fail the run" });
  await panel.getByLabel("Retries", { exact: true }).fill("2");

  await palette.getByRole("button", { name: "Add Respond to webhook" }).click();

  // Connect them in the outline (the keyboard way; the canvas draws the same graph).
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Support intake" });
  const connect = async (from: string, fromPort: string | null, to: string) => {
    const form = outline.getByRole("form", { name: `Connect ${from} to another step` });
    if (fromPort) await form.getByLabel("From output").selectOption({ label: fromPort });
    await form.getByLabel("To input").selectOption({ label: `${to}: main` });
    await form.getByRole("button", { name: `Connect ${from}` }).click();
  };
  await connect("webhook", null, "published");
  await connect("published", null, "if");
  await connect("if", "true", "approval");
  await connect("approval", "approved", "respond_webhook");
  await expect(page.locator(".react-flow__edge")).toHaveCount(4);

  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  // No problem is left for publish to refuse.
  await expect(page.locator("#main").getByText(/problem/i)).toHaveCount(0);
  const { open, saves } = await planted(page);
  const last = saves[open][saves[open].length - 1];
  expect(last.nodes.map((n) => `${n.id}:${n.kind.slug}`)).toEqual([
    "webhook:trigger.webhook",
    "published:agent.published",
    "if:logic.if",
    "approval:human.approval",
    "respond_webhook:output.respond_webhook",
  ]);
  expect(edges(last)).toEqual(["webhook.main->published.main", "published.main->if.main", "if.true->approval.main", "approval.approved->respond_webhook.main"]);
  expect(last.nodes[0].settings).toEqual({ response_mode: "with_result" });
  expect(last.nodes[1].settings).toEqual({ agent_id: "agt_support" });
  expect(last.nodes[3].settings).toEqual({ subject: "Send the reply", deadline_outcome: "fail_run" });
  expect((last.nodes[3] as unknown as { retry: { count: number } }).retry.count).toBe(2);
});

test("test_published_workflow_opens_read_only", async ({ page }) => {
  await openWorkflow(page, "Order sync");
  // Viewed, not edited: its next version is changed only after Edit next version (#597).
  await expect(page.getByText("This workflow is published and its live version keeps serving.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit next version" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Add a step" })).toHaveCount(0);
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  // A step's panel opens with its settings unchangeable.
  await showSteps(page);
  await page.getByRole("region", { name: "Outline of Order sync" }).getByRole("button", { name: "Open step notify" }).click();
  await expect(page.getByTestId("node-panel").getByLabel("Subject")).toHaveValue("Order synced");
  await expect(page.getByTestId("node-panel").getByLabel("Subject")).toHaveAttribute("readonly", "");
  await expect(page.getByTestId("node-panel").getByLabel("If it fails")).toBeDisabled();
  // No lock is asked for a published workflow.
  const requests = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(requests.filter((r) => r.endsWith("/lock"))).toEqual([]);
});

test("test_locked_draft_updates_within_3_seconds_for_viewer", async ({ page }) => {
  await openWorkflow(page, "Invoice review");
  await expect(page.getByText("Bruno Díaz is editing")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Add a step" })).toHaveCount(0);
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  await showSteps(page);
  await page.evaluate(() => (window as unknown as { __oafWorkflowSaveAsHolder(): void }).__oafWorkflowSaveAsHolder());
  // ADR 0008 point 3: the viewer re-reads every 2–3 s.
  await expect(page.locator(".react-flow__node")).toHaveCount(3, { timeout: 3_000 });
  await expect(page.getByRole("region", { name: "Outline of Invoice review" }).getByRole("heading", { name: /archive/ })).toBeVisible();
});

test("an admin takes over a locked draft and edits it", async ({ page }) => {
  await openWorkflow(page, "Invoice review", "&role=admin");
  await page.getByRole("button", { name: "Take over" }).click();
  await expect(page.getByRole("navigation", { name: "Add a step" })).toBeVisible();
  await page.getByRole("navigation", { name: "Add a step" }).getByRole("button", { name: "Add Filter" }).click();
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  const { locked, saves } = await planted(page);
  expect(saves[locked].at(-1)!.nodes.map((n) => n.id)).toEqual(["start", "notify", "filter"]);
});

test("a builder is not offered Take over, and a viewer is offered no edit at all", async ({ page }) => {
  await openWorkflow(page, "Invoice review", "&role=builder");
  await expect(page.getByText("Bruno Díaz is editing")).toBeVisible();
  await expect(page.getByRole("button", { name: "Take over" })).toHaveCount(0);

  await openWorkflow(page, "Support intake", "&role=viewer");
  await expect(page.getByRole("navigation", { name: "Add a step" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  const requests = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(requests.filter((r) => r.startsWith("POST") && r.endsWith("/lock"))).toEqual([]);
  await visit(page, "/workflows", "&role=viewer");
  await expect(page.getByRole("button", { name: "New workflow" })).toHaveCount(0);
});

test("test_every_screen_passes_axe[m08]", async ({ page }) => {
  test.setTimeout(AXE_SWEEP_BUDGET_MS);
  for (const theme of ["light", "dark"] as const) {
    await visit(page, "/workflows", "", theme);
    await expect(page.getByRole("table", { name: "Workflows" })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `list ${theme}`).toEqual([]);

    await page.locator("#main").getByRole("link", { name: "Support intake" }).click();
    await expect(page.getByRole("navigation", { name: "Add a step" })).toBeVisible();
    await page.getByRole("navigation", { name: "Add a step" }).getByRole("button", { name: "Add Approval" }).click();
    await expect(page.getByTestId("node-panel")).toBeVisible();
    await settled(page);
    const list = page.getByRole("button", { name: "Show steps as a list" });
    await expect(list).toHaveAttribute("aria-expanded", "false");
    expect(await axe(page), `editor ${theme}`).toEqual([]);
    await list.click();
    await expect(page.getByRole("region", { name: "Outline of Support intake" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `editor with the steps list ${theme}`).toEqual([]);
    // The choice is remembered, so it is put back: the next screens are swept closed.
    await page.getByRole("button", { name: "Hide the list of steps" }).click();

    await visit(page, "/workflows", "", theme);
    await inTheme(page, theme);
    await page.locator("#main").getByRole("link", { name: "Invoice review" }).click();
    await expect(page.getByText("Bruno Díaz is editing")).toBeVisible();
    await settled(page);
    expect(await axe(page), `locked ${theme}`).toEqual([]);
  }
  // The teaching empty state, with no workflows planted.
  await page.goto(`/ds-gallery.html?screens&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { name: "No workflows yet" })).toBeVisible();
  await settled(page);
  expect(await axe(page), "empty").toEqual([]);
});

// ---- OpenAgenticFramework#606: the workflows list offers the assistant's builder ----------------

test("from the workflows list, Build with the assistant opens the builder with an empty request box", async ({ page }) => {
  await visit(page, "/workflows", "&assistant=ready&onboarded&workflow_builder");
  const main = page.locator("#main");
  await main.getByRole("link", { name: "Build with the assistant" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/workflows/build");
  await expect(main.getByLabel("Describe the workflow in one sentence")).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(main.getByLabel("Describe the workflow in one sentence")).toHaveValue("");
});

test("the empty workflows list offers both choices, and a role offers only what it may use", async ({ page }) => {
  // No `?workflows`: nothing is planted, so the list is empty.
  await page.goto(`/ds-gallery.html?screens&assistant=ready&onboarded&theme=light&at=${encodeURIComponent("/workflows")}`);
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "No workflows yet" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(main.getByRole("link", { name: "Build with the assistant" })).toHaveCount(1);
  await expect(main.getByRole("button", { name: "New workflow" })).toBeVisible();
  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);

  // A viewer has no workflow.edit: neither way to build, only the general offer.
  await page.goto(`/ds-gallery.html?screens&assistant=ready&onboarded&role=viewer&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(main.getByRole("heading", { name: "No workflows yet" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(main.getByRole("link", { name: "Build with the assistant" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "New workflow" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Ask the assistant" })).toBeVisible();
});

// ---- OpenAgenticFramework#671: a step's connection by name ---------------------------------------

test("a step's connection is chosen by name, and one the person cannot see is kept until they choose", async ({ page }) => {
  await openWorkflow(page, "Fetch items", "&step_connection");
  await showSteps(page);
  await page.getByRole("button", { name: "Open step fetch" }).click();
  const connection = page.getByTestId("node-panel").getByLabel("Connection");
  await expect(connection.locator("option")).toHaveText(["None", "A connection you cannot see", "Billing API — Web API (API key)", "New API — Web API (bearer token)"]);
  await expect(connection).toHaveValue("conn_hidden");
  // The tool is chosen by name too, and what no longer fits is said and kept.
  const tool = page.getByTestId("node-panel").getByLabel("Tool", { exact: true });
  await tool.selectOption({ label: "web.fetch" });
  await expect(page.getByTestId("node-panel")).toContainText("This step's connection does not fit its tool.");
  await expect(connection).toHaveValue("conn_hidden");
  await tool.selectOption({ label: "http.get" });
  await connection.selectOption({ label: "New API — Web API (bearer token)" });
  await expect(page.getByTestId("node-panel")).toContainText("This connection allows no requests yet");
  await connection.selectOption({ label: "Billing API — Web API (API key)" });
  await expect(page.getByTestId("node-panel")).toContainText("The address comes from the connection.");
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  const last = await page.evaluate(() => {
    const saves = (window as unknown as { __oafWorkflowSaves(): Record<string, Graph[]> }).__oafWorkflowSaves();
    return Object.values(saves).at(-1)!.at(-1)!.nodes.find((n) => n.id === "fetch")!.settings;
  });
  expect(last).toEqual({ tool: { tool_id: "http.get", schema_version: 1 }, connection_id: expect.stringMatching(/^conn_\d+$/), args: { fields: { path: "'/v1/items'" } } });
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe[m08 step connection, ${theme}]`, async ({ page }) => {
    await openWorkflow(page, "Fetch items", "&step_connection", theme);
    await inTheme(page, theme);
    await showSteps(page);
    await page.getByRole("button", { name: "Open step fetch" }).click();
    const panel = page.getByTestId("node-panel");
    await panel.getByLabel("Connection").selectOption({ label: "New API — Web API (bearer token)" });
    await expect(panel.getByRole("link", { name: "Open the connections" })).toBeVisible();
    await settled(page);
    expect(await axe(page, '[data-testid="node-panel"]')).toEqual([]);
  });
}
