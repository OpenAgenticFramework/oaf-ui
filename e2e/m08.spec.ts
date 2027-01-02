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
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled, showSteps } from "./helpers";

interface Graph {
  nodes: { id: string; kind: { slug: string }; settings: Record<string, unknown> }[];
  edges: { from_node: string; from_port: string; to_node: string; to_port: string }[];
}
interface Planted {
  open: string;
  published: string;
  locked: string;
  /** With `?workflow_agents`: each planted agent's id, by name. */
  agents: Record<string, string>;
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
  // Exact: the workflow's own name, not another workflow's name that contains it.
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: FIRST_PAINT_MS });
}

const edges = (g: Graph) => g.edges.map((e) => `${e.from_node}.${e.from_port}->${e.to_node}.${e.to_port}`);

test("test_build_exit_check_workflow_by_hand", async ({ page }) => {
  test.setTimeout(120_000);
  await openWorkflow(page, "Support intake", "&workflow_agents");
  await expect(page.getByTestId("save-status")).toBeVisible();
  const panel = page.getByTestId("node-panel");
  // The list of steps is the keyboard way to build (oaf-ui#114: "View as list" on the canvas's toolbar).
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Support intake" });
  const addStep = async (kind: string, id: string) => {
    await outline.getByLabel("Kind").selectOption({ label: kind });
    await outline.getByRole("button", { name: "Add step" }).click();
    await outline.getByRole("button", { name: `Open step ${id}` }).click();
  };

  // webhook → agent → if → approval → respond, each added and then opened in Edit.
  await addStep("Webhook", "webhook");
  await expect(panel.getByRole("heading", { name: "webhook (Webhook)" })).toBeVisible();
  await panel.getByLabel("When to answer").selectOption({ label: "With the workflow's result" });

  await addStep("Agent", "published");
  await expect(panel.getByRole("heading", { name: "published (Agent)" })).toBeVisible();
  // The agent is chosen by name from the published agents (workflow-2), not typed as an id.
  await panel.getByRole("button", { name: "Agent Choose an agent" }).click();
  await panel.getByRole("option", { name: /Support replies/ }).click();
  await expect(panel.getByRole("button", { name: "Agent Support replies Published v1" })).toBeVisible();

  await addStep("If", "if");
  await panel.getByLabel("Condition").fill("item.data.urgent");

  await addStep("Approval", "approval");
  await panel.getByLabel("Subject").fill("Send the reply");
  // The deadline outcome offers only reject or fail the run (Task 6), never approve.
  await expect(panel.getByLabel("When the deadline passes").locator("option")).toHaveText(["Default", "Reject", "Fail the run"]);
  await panel.getByLabel("When the deadline passes").selectOption({ label: "Fail the run" });
  await panel.getByLabel("Retries", { exact: true }).fill("2");

  await outline.getByLabel("Kind").selectOption({ label: "Respond to webhook" });
  await outline.getByRole("button", { name: "Add step" }).click();

  // Connect them in the outline (the keyboard way; the canvas draws the same graph).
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
  await page.getByRole("radio", { name: "Diagram" }).check({ force: true });
  await expect(page.locator(".react-flow__edge")).toHaveCount(4);

  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  // No problem is left for publish to refuse.
  await expect(page.locator("#main").getByText(/problem/i)).toHaveCount(0);
  const { open, agents, saves } = await planted(page);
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
  // The agent chosen by name, saved by its id: Support replies', not another planted agent's.
  expect(agents["Support replies"]).toMatch(/^agt_/);
  expect(last.nodes[1].settings).toEqual({ agent_id: agents["Support replies"] });
  expect(last.nodes[3].settings).toEqual({ subject: "Send the reply", deadline_outcome: "fail_run" });
  expect((last.nodes[3] as unknown as { retry: { count: number } }).retry.count).toBe(2);
});

test("test_published_workflow_opens_read_only", async ({ page }) => {
  await openWorkflow(page, "Order sync");
  // Viewed on Run, not edited (oaf-ui#114): no Edit next version button, no lock asked for.
  await expect(page.getByRole("tab", { name: "Run", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("workflow-status")).toHaveText("Published v1");
  await expect(page.getByRole("button", { name: "Edit next version" })).toHaveCount(0);
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  const locks = async () => (await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests())).filter((r) => r.endsWith("/lock"));
  expect(await locks()).toEqual([]);
  // Opening Edit takes the next version's lock silently (decision 23).
  await page.getByRole("tab", { name: "Edit" }).click();
  await expect(page.getByText("Editing the next version")).toBeVisible();
  expect((await locks()).some((r) => r.startsWith("POST"))).toBe(true);
});

test("test_locked_draft_updates_within_3_seconds_for_viewer", async ({ page }) => {
  await openWorkflow(page, "Invoice review");
  await expect(page.getByTestId("workflow-lock")).toHaveText("Bruno Díaz is editing");
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  await page.evaluate(() => (window as unknown as { __oafWorkflowSaveAsHolder(): void }).__oafWorkflowSaveAsHolder());
  // ADR 0008 point 3: the viewer re-reads every 2–3 s.
  await expect(page.locator(".react-flow__node")).toHaveCount(3, { timeout: 3_000 });
  await showSteps(page);
  await expect(page.getByRole("region", { name: "Outline of Invoice review" }).getByRole("heading", { name: /archive/ })).toBeVisible();
});

test("an admin takes over a locked draft and edits it", async ({ page }) => {
  await openWorkflow(page, "Invoice review", "&role=admin");
  await page.getByRole("button", { name: "Take over" }).click();
  await expect(page.getByTestId("save-status")).toBeVisible();
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Invoice review" });
  await outline.getByLabel("Kind").selectOption({ label: "Filter" });
  await outline.getByRole("button", { name: "Add step" }).click();
  // The save itself, not the status: the status already reads "saved" when the page opens, so waiting on it alone can
  // pass before the autosave has sent anything.
  await expect
    .poll(
      async () => {
        const { locked, saves } = await planted(page);
        return saves[locked]?.at(-1)?.nodes.map((n) => n.id) ?? [];
      },
      { timeout: 10_000 },
    )
    .toEqual(["start", "notify", "filter"]);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
});

test("a builder is not offered Take over, and a viewer is offered no edit at all", async ({ page }) => {
  await openWorkflow(page, "Invoice review", "&role=builder");
  await expect(page.getByTestId("workflow-lock")).toHaveText("Bruno Díaz is editing");
  await expect(page.getByRole("button", { name: "Take over" })).toHaveCount(0);

  await openWorkflow(page, "Support intake", "&role=viewer");
  await expect(page.getByRole("tab")).toHaveText(["Run", "Runs"]);
  await expect(page.getByRole("button", { name: "More actions" })).toHaveCount(0);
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
    await expect(page.getByRole("list", { name: "Workflows" })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `list ${theme}`).toEqual([]);

    await page.locator("#main").getByRole("link", { name: "Support intake", exact: true }).click();
    await page.getByTestId("empty-canvas").getByRole("button", { name: "Manual start" }).click();
    await expect(page.getByTestId("node-panel")).toBeVisible();
    await settled(page);
    expect(await axe(page), `editor ${theme}`).toEqual([]);
    const list = page.getByRole("radio", { name: "View as list" });
    await list.check({ force: true });
    await expect(page.getByRole("region", { name: "Outline of Support intake" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `editor with the steps list ${theme}`).toEqual([]);

    await visit(page, "/workflows", "", theme);
    await inTheme(page, theme);
    await page.locator("#main").getByRole("link", { name: "Invoice review", exact: true }).click();
    await expect(page.getByTestId("workflow-lock")).toBeVisible();
    await settled(page);
    expect(await axe(page), `locked ${theme}`).toEqual([]);
  }
  // The teaching empty state, with no workflows planted.
  await page.goto(`/ds-gallery.html?screens&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { name: "No workflows yet" })).toBeVisible();
  await settled(page);
  expect(await axe(page), "empty").toEqual([]);
});

// ---- Pages with no rows but a cursor (oaf-api may answer them when it filters after reading) ------

test("an empty first page with a cursor is read on from: the workflows show, not No workflows yet", async ({ page }) => {
  await visit(page, "/workflows", `&empty_first=${encodeURIComponent("/v1/workflows")}`);
  const list = page.locator("#main").getByRole("list", { name: "Workflows" });
  await expect(list.getByRole("link", { name: "Support intake" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No workflows yet" })).toHaveCount(0);
  await settled(page);
  expect(await axe(page), "read on").toEqual([]);
});

// ---- oaf-ui#121 (decision 27): one way in, Export and Import in ⋯, the last run ------------------

test("the workflows list keeps New workflow as its one button; Export and Import are in ⋯", async ({ page }) => {
  await visit(page, "/workflows", "&assistant=ready&onboarded&workflow_builder");
  const main = page.locator("#main");
  await expect(main.getByRole("list", { name: "Workflows" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(main.getByRole("link", { name: "Build with the assistant" })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Export" })).toHaveCount(0);
  await main.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Export", "Import"]);
  await page.getByRole("menuitem", { name: "Export" }).click();
  await expect(page).toHaveURL(/\/workflows\/export$/);
  await expect(page.getByRole("heading", { name: "Export agents and workflows" })).toBeVisible();
});

test("New workflow opens the modal over the list; /workflows/new and /workflows/build open it too", async ({ page }) => {
  await visit(page, "/workflows", "&assistant=ready&onboarded&workflow_builder");
  const main = page.locator("#main");
  await main.getByRole("button", { name: "New workflow" }).click();
  const dialog = page.getByRole("dialog", { name: "New workflow" });
  await expect(dialog).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(dialog.getByRole("radio", { name: "With the assistant" })).toBeChecked();
  await expect(dialog.getByLabel(/^Describe the workflow in one sentence/)).toHaveValue("");
  await settled(page);
  expect(await axe(page), "the modal").toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(main.getByRole("button", { name: "New workflow" })).toBeFocused();

  for (const at of ["/workflows/new", "/workflows/build"]) {
    // Not `visit`: with the modal open, the navigation is out of the accessibility tree.
    await page.goto(`/ds-gallery.html?screens&workflows&assistant=ready&onboarded&workflow_builder&theme=light&at=${encodeURIComponent(at)}`);
    await expect(page.getByRole("dialog", { name: "New workflow" })).toBeVisible({ timeout: FIRST_PAINT_MS });
    // Over the list, which the address now names.
    await expect.poll(() => new URL(page.url()).pathname, at).toBe("/workflows");
    // The list is behind the modal, out of the accessibility tree: found by its markup.
    await expect(page.locator("#main h1")).toHaveText("Workflows");
  }
});

test("Blank in New workflow creates the draft and opens it on Edit", async ({ page }) => {
  await visit(page, "/workflows");
  await page.locator("#main").getByRole("button", { name: "New workflow" }).click();
  const dialog = page.getByRole("dialog", { name: "New workflow" });
  await dialog.getByRole("radio", { name: "Blank" }).check();
  await dialog.getByLabel(/^Name/).fill("Lead router");
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lead router" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(page).toHaveURL(/\/workflows\/wf_[^?]+\?tab=edit$/);
});

test("each card shows its last run, and a click anywhere on the card opens the workflow", async ({ page }) => {
  await visit(page, "/workflows", "&mapping");
  const list = page.locator("#main").getByRole("list", { name: "Workflows" });
  await expect(list).toBeVisible({ timeout: FIRST_PAINT_MS });
  const card = list.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Lead routing", exact: true }) });
  await expect(card.getByText("Last run")).toBeVisible();
  await expect(card.getByText("Done")).toBeVisible();
  // One target: the workflow's link, stretched over the card. Its last run is text.
  await expect(card.getByRole("link")).toHaveCount(1);
  // A click on the card's bottom corner, on its facts and away from the name, follows the link.
  const box = (await card.boundingBox())!;
  await card.click({ position: { x: 8, y: box.height - 8 } });
  await expect(page).toHaveURL(/\/workflows\/wf_/);
  await expect(page.getByRole("heading", { level: 1, name: "Lead routing" })).toBeVisible({ timeout: FIRST_PAINT_MS });
});

test("the empty workflows list offers New workflow, and its Ask the assistant opens it on the assistant", async ({ page }) => {
  // No `?workflows`: nothing is planted, so the list is empty.
  await page.goto(`/ds-gallery.html?screens&assistant=ready&onboarded&theme=light&at=${encodeURIComponent("/workflows")}`);
  const main = page.locator("#main");
  await expect(main.getByRole("heading", { name: "No workflows yet" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(main.getByRole("link", { name: "Build with the assistant" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "New workflow" })).toBeVisible();
  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);
  await main.getByRole("button", { name: "Ask the assistant" }).click();
  await expect(page.getByRole("dialog", { name: "New workflow" }).getByRole("radio", { name: "With the assistant" })).toBeChecked();

  // A viewer has no workflow.edit: no way to build, only the general offer.
  await page.goto(`/ds-gallery.html?screens&assistant=ready&onboarded&role=viewer&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(main.getByRole("heading", { name: "No workflows yet" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(main.getByRole("button", { name: "New workflow" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "More actions" })).toHaveCount(0);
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
