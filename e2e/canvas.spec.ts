// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The canvas in edit mode and its outline (P4-6a; ADR 0008 point 5): the outline builds a workflow by
 * keyboard alone, both pass axe in both themes, and the pointer edits on the canvas reach the draft.
 * They run over the gallery's in-memory draft (`?canvas`); `window.__oafDraft.saves` is what reached it.
 */
import { expect, test, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, settled, showSteps } from "./helpers";

interface Graph {
  nodes: { id: string; kind: { slug: string } }[];
  edges: { from_node: string; from_port: string; to_node: string; to_port: string }[];
}

async function open(page: Page, query: string) {
  await page.goto(`/ds-gallery.html?${query}`);
  await expect(page.getByRole("heading", { level: 1, name: /^Canvas/ })).toBeVisible();
  if (!query.includes("canvas=empty")) await expect(page.locator(".react-flow__node").first()).toBeVisible();
}

type Placed = { nodes: { id: string; position: { x: number; y: number } }[] };

/** The last graph a save delivered to the source, once it has caught up with what is drawn. */
async function saved(page: Page): Promise<Graph> {
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
  return page.evaluate(() => {
    const saves = (window as unknown as { __oafDraft: { saves: Graph[] } }).__oafDraft.saves;
    return saves[saves.length - 1];
  });
}

const edge = (g: Graph) => g.edges.map((e) => `${e.from_node}.${e.from_port}->${e.to_node}.${e.to_port}`);

/**
 * Tabs until `target` has focus: the keyboard user's only way to get anywhere. Forward when the target
 * is after the focused element, Shift+Tab when it is before, as a person would, rather than wrapping
 * round the whole page (Firefox has more stops on the way round than Chromium).
 */
async function tabTo(page: Page, target: ReturnType<Page["getByRole"]>, limit = 60) {
  const before = await target.evaluate((el) => {
    const active = document.activeElement;
    return !!active && active !== document.body && !!(el.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  const key = before ? "Shift+Tab" : "Tab";
  for (let i = 0; i < limit; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`never reached by ${key}`);
}

test("test_build_workflow_by_keyboard_in_outline_view", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/ds-gallery.html?canvas=empty");
  const outline = page.getByRole("region", { name: "Outline of Support triage" });
  // The outline starts closed; the keyboard opens it and stays on its button.
  const show = page.getByRole("button", { name: "Show steps as a list" });
  await expect(show).toHaveAttribute("aria-expanded", "false");
  await expect(outline).toHaveCount(0);
  await tabTo(page, show);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Hide the list of steps" })).toBeFocused();
  await expect(outline.getByText("No steps yet.")).toBeVisible();
  const status = page.getByRole("status").filter({ hasText: /./ });

  // Add a webhook trigger, named: choose the kind with the arrow keys, type the name, press Enter.
  const kind = outline.getByLabel("Kind");
  await tabTo(page, kind);
  await kind.selectOption({ label: "Webhook" }); // a select's own keyboard: the value it lands on
  await page.keyboard.press("Tab");
  await page.keyboard.type("hook");
  await page.keyboard.press("Enter");
  await expect(outline.getByRole("heading", { name: "1. hook (Webhook)" })).toBeFocused();
  await expect(status).toHaveText("Added step hook.");

  // Add an If step, unnamed (the kind's own name).
  await tabTo(page, kind);
  await kind.selectOption({ label: "If" });
  await tabTo(page, outline.getByRole("button", { name: "Add step" }));
  await page.keyboard.press("Enter");
  await expect(outline.getByRole("heading", { name: /^\d\. if \(If\)$/ })).toBeFocused();

  // And an Approval step.
  await tabTo(page, kind);
  await kind.selectOption({ label: "Approval" });
  await tabTo(page, outline.getByRole("button", { name: "Add step" }));
  await page.keyboard.press("Enter");
  await expect(outline.getByRole("heading", { name: /approval \(Approval\)/ })).toBeFocused();

  // Connect hook's output to if's input, then if's "true" to approval.
  const hookTo = outline.getByRole("form", { name: "Connect hook to another step" }).getByLabel("To input");
  await tabTo(page, hookTo);
  await hookTo.selectOption({ label: "if: main" });
  await page.keyboard.press("Tab");
  await expect(outline.getByRole("button", { name: "Connect hook" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Connected hook (main) to if (main).");

  const ifForm = outline.getByRole("form", { name: "Connect if to another step" });
  await tabTo(page, ifForm.getByLabel("From output"));
  await ifForm.getByLabel("From output").selectOption({ label: "true" });
  await page.keyboard.press("Tab");
  await ifForm.getByLabel("To input").selectOption({ label: "approval: main" });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Connected if (true) to approval (main).");
  // No input is left for "true", so Connect disables itself; focus moved to the step, not lost.
  await expect(outline.getByRole("heading", { name: /\d\. if \(If\)/ })).toBeFocused();

  let g = await saved(page);
  expect(g.nodes.map((n) => `${n.id}:${n.kind.slug}`)).toEqual(["hook:trigger.webhook", "if:logic.if", "approval:human.approval"]);
  expect(edge(g)).toEqual(["hook.main->if.main", "if.true->approval.main"]);
  // The canvas draws what the outline built.
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await expect(page.locator(".react-flow__edge")).toHaveCount(2);

  // Disconnect if → approval.
  const disconnect = outline.getByRole("button", { name: "Disconnect if (true) to approval (main)" });
  await tabTo(page, disconnect);
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Disconnected if (true) from approval (main).");
  g = await saved(page);
  expect(edge(g)).toEqual(["hook.main->if.main"]);

  // Remove the if step: its remaining connection goes with it, and focus lands on a step heading.
  const remove = outline.getByRole("button", { name: "Remove step if" });
  await tabTo(page, remove);
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Removed step if and its connections.");
  await expect(outline.getByRole("heading", { level: 3 }).first()).toBeVisible();
  // Focus moves in an effect after the step is removed: wait for it rather than read it once.
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("H3");
  g = await saved(page);
  expect(g.nodes.map((n) => n.id)).toEqual(["hook", "approval"]);
  expect(g.edges).toEqual([]);
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  await expect(page.locator(".react-flow__edge")).toHaveCount(0);

  // Open a step's panel from the keyboard.
  const openStep = outline.getByRole("button", { name: "Open step hook" });
  await tabTo(page, openStep);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("opened")).toHaveText("Opened step hook");
});

test("the outline names a refused name and keeps the draft", async ({ page }) => {
  await open(page, "canvas");
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Support triage" });
  await outline.getByLabel("Name (optional)").fill("triage");
  await outline.getByRole("button", { name: "Add step" }).click();
  await expect(outline.getByRole("alert")).toHaveText("Another step already has that name.");
  await outline.getByLabel("Name (optional)").fill("Bad Name");
  await outline.getByRole("button", { name: "Add step" }).click();
  await expect(outline.getByRole("alert")).toHaveText(/lowercase letters/);
  expect(await page.evaluate(() => (window as unknown as { __oafDraft: { saves: unknown[] } }).__oafDraft.saves.length)).toBe(0);
});

test("graph problems from the save show the M08 text on the step and on the canvas", async ({ page }) => {
  await open(page, "canvas");
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Support triage" });
  // Removing the only trigger leaves a workflow with no way to start.
  await outline.getByRole("button", { name: "Remove step webhook" }).click();
  await expect(outline.getByText("The workflow needs a trigger to start it.")).toBeVisible();
  // A second respond step after the first is on the same path.
  await outline.getByLabel("Kind").selectOption({ label: "Respond to webhook" });
  await outline.getByRole("button", { name: "Add step" }).click();
  const replyForm = outline.getByRole("form", { name: "Connect reply to another step" });
  await replyForm.getByLabel("To input").selectOption({ label: "respond_webhook: main" });
  await replyForm.getByRole("button", { name: "Connect reply" }).click();
  const step = outline.locator('[data-node="respond_webhook"]');
  await expect(step.getByText('Two "respond to webhook" steps are on the same path.')).toBeVisible();
  await expect(page.locator('.react-flow__node[data-id="respond_webhook"]').getByText("1 problem")).toBeVisible();
});

test("pointer edits on the canvas reach the draft: connect, move, delete", async ({ page }) => {
  await open(page, "canvas=empty");
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Support triage" });
  await outline.getByLabel("Kind").selectOption({ label: "Manual start" });
  await outline.getByRole("button", { name: "Add step" }).click();
  await outline.getByLabel("Kind").selectOption({ label: "Filter" });
  await outline.getByRole("button", { name: "Add step" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(2);
  await page.getByRole("button", { name: "Fit the workflow on screen" }).click();

  // Drag from manual's output port to filter's input port.
  const from = page.locator('.react-flow__node[data-id="manual"] .react-flow__handle.source');
  const to = page.locator('.react-flow__node[data-id="filter"] .react-flow__handle.target');
  await from.dragTo(to);
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  expect(edge(await saved(page))).toEqual(["manual.main->filter.main"]);

  // Drag the filter node down: the drag ends in one save with the new position.
  const node = page.locator('.react-flow__node[data-id="filter"]');
  const box = (await node.boundingBox())!;
  const startY = ((await saved(page)) as unknown as Placed).nodes.find((n) => n.id === "filter")!.position.y;
  const savesBefore = await page.evaluate(() => (window as unknown as { __oafDraft: { saves: unknown[] } }).__oafDraft.saves.length);
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 140, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => ((await saved(page)) as unknown as Placed).nodes.find((n) => n.id === "filter")!.position.y).toBeGreaterThan(startY + 40);
  const savesAfter = await page.evaluate(() => (window as unknown as { __oafDraft: { saves: unknown[] } }).__oafDraft.saves.length);
  expect(savesAfter - savesBefore).toBe(1);

  // Select the edge by keyboard focus and delete it with the Delete key.
  await page.locator(".react-flow__edge").first().focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Delete");
  await expect(page.locator(".react-flow__edge")).toHaveCount(0);
  expect((await saved(page)).edges).toEqual([]);

  // Select a node from the keyboard and delete it.
  await page.locator('.react-flow__node[data-id="filter"]').focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Delete");
  await expect(page.locator(".react-flow__node")).toHaveCount(1);
  expect((await saved(page)).nodes.map((n) => n.id)).toEqual(["manual"]);
});

test("read-only and run modes offer no edit and change nothing", async ({ page }) => {
  for (const variant of ["readonly", "run"]) {
    await open(page, `canvas=${variant}`);
    if (variant === "readonly") await showSteps(page);
    const outline = page.getByRole("region", { name: "Outline of Support triage" });
    await expect(outline.getByRole("button", { name: /Remove step|Disconnect|Connect|Add step/ })).toHaveCount(0);
    await expect(page.locator(".react-flow__node.draggable")).toHaveCount(0);
    await page.locator('.react-flow__node[data-id="triage"]').focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Delete");
    await expect(page.locator(".react-flow__node")).toHaveCount(5);
    expect(await page.evaluate(() => (window as unknown as { __oafDraft: { saves: unknown[] } }).__oafDraft.saves.length)).toBe(0);
    // Opening a panel still works.
    await outline.getByRole("button", { name: "Open step triage" }).click();
    await expect(page.getByTestId("opened")).toHaveText("Opened step triage");
  }
  // Run mode shows each state with its label, never colour alone.
  await expect(page.locator('.react-flow__node[data-id="approve"]').getByText("Waiting for a person")).toBeVisible();
});

test("React Flow's own labels are translated", async ({ page }) => {
  await page.goto("/ds-gallery.html?canvas&lang=es");
  await expect(page.getByRole("button", { name: "Acercar" })).toBeVisible();
  await page.getByRole("button", { name: "Mostrar los pasos como lista" }).click();
  await expect(page.getByRole("region", { name: "Esquema de Clasificación de soporte" })).toBeVisible();
  await expect(page.locator('.react-flow__node[data-id="urgent"]')).toHaveAttribute("aria-label", "Paso urgent, Si");
  // The demo's own strings come from the catalogues too.
  await expect(page.getByRole("heading", { level: 1, name: "Lienzo (edición)" })).toBeVisible();
});

test("the outline moves a step by keyboard and the canvas follows", async ({ page }) => {
  await open(page, "canvas");
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Support triage" });
  const right = outline.getByRole("button", { name: "Move right: reply" });
  await right.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /./ })).toHaveText("Moved step reply to x 1200, y 0.");
  const placed = (await saved(page)) as unknown as Placed;
  expect(placed.nodes.find((n) => n.id === "reply")!.position).toEqual({ x: 1200, y: 0 });
  await expect(page.locator('.react-flow__node[data-id="reply"]')).toHaveCSS("transform", /matrix\(1, 0, 0, 1, 1200, 0\)|translate\(1200px, 0px\)/);
});

test("deleting a connected node on the canvas removes it and its connections, and it stays removed", async ({ page }) => {
  await open(page, "canvas");
  // React Flow reports the node and its three connections separately; one change must hold both.
  await page.locator('.react-flow__node[data-id="urgent"]').focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Delete");
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await expect(page.locator(".react-flow__edge")).toHaveCount(2);
  const g = await saved(page);
  expect(g.nodes.map((n) => n.id)).toEqual(["webhook", "triage", "approve", "reply"]);
  expect(edge(g)).toEqual(["webhook.main->triage.main", "approve.approved->reply.main"]);
  await expect(page.locator('.react-flow__node[data-id="urgent"]')).toHaveCount(0);
});

test("a duplicate name shows in the outline with its problem and can be removed alone", async ({ page }) => {
  await open(page, "canvas=duplicates");
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Support triage" });
  await expect(outline.locator('[data-node="triage"]')).toHaveCount(2);
  await expect(outline.locator('[data-node="triage"][data-duplicate]').getByText("Two steps have the same name.")).toBeVisible();
  await outline.getByRole("button", { name: /^Remove step triage \(step \d\)$/ }).click();
  await expect(outline.locator('[data-node="triage"]')).toHaveCount(1);
  const g = await saved(page);
  expect(g.nodes.filter((n) => n.id === "triage")).toHaveLength(1);
  expect(edge(g)).toContain("webhook.main->triage.main");
  await expect(outline.getByText("Two steps have the same name.")).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_component_passes_axe[canvas-edit] (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await open(page, `canvas&theme=${theme}`);
    await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
    await settled(page);
    expect(await axe(page)).toEqual([]);
    // With the outline open and problems on show, and in the run view.
    await showSteps(page);
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Remove step webhook" }).click();
    // Once, open or closed: the outline's own list, then the one that stands in for it.
    const problem = page.getByText("The workflow needs a trigger to start it.");
    await expect(problem).toHaveCount(1);
    await page.getByRole("button", { name: "Hide the list of steps" }).click();
    await expect(problem).toHaveCount(1);
    await expect(problem).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await open(page, `canvas=run&theme=${theme}`);
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test("one click opens a step through onNodeClick, in edit mode too; a drag does not; the opened step stays selected", async ({ page }) => {
  await open(page, "canvas=click");
  const triage = page.locator('.react-flow__node[data-id="triage"]');
  await triage.click();
  await expect(page.getByTestId("opened")).toHaveText("Opened step triage");
  await expect(triage).toHaveClass(/\bselected\b/);

  // A drag that ends on another step moves it and opens nothing.
  const urgent = page.locator('.react-flow__node[data-id="urgent"]');
  const box = (await urgent.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 120, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("opened")).toHaveText("Opened step triage");
});
