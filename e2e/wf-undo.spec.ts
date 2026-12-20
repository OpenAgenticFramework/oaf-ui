// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Remove step with Undo (WF-10) in a real browser, over `FakeApi` through the development harness
 * (`?workflows`): on the canvas (the Delete key) and in the list of steps on a phone (390 wide), a step is
 * removed at once with no dialog, a notice offers Undo, and Undo brings the step back with its connection.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, showSteps } from "./helpers";

interface Graph {
  nodes: { id: string; kind: { slug: string }; settings: Record<string, unknown> }[];
  edges: { from_node: string; from_port: string; to_node: string; to_port: string }[];
}
interface Planted {
  locked: string;
  saves: Record<string, Graph[]>;
}

const FIRST_PAINT_MS = 15_000;
const planted = (page: Page) => page.evaluate(() => (window as unknown as { __oafWorkflows(): Planted }).__oafWorkflows());
const last = async (page: Page) => {
  const { locked, saves } = await planted(page);
  return saves[locked].at(-1)!;
};

/** "Invoice review" (start, notify), taken over by an admin so it can be edited. */
async function openEditable(page: Page) {
  await page.goto(`/ds-gallery.html?screens&workflows&role=admin&at=${encodeURIComponent("/workflows")}`);
  // The shell's navigation is a bar on a desktop and a sheet on a phone: wait for the list itself.
  const link = page.locator("#main").getByRole("link", { name: "Invoice review", exact: true });
  await expect(link).toBeVisible({ timeout: FIRST_PAINT_MS });
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: "Invoice review" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.getByRole("button", { name: "Take over" }).click();
  await expect(page.getByTestId("save-status")).toBeVisible();
}

const notice = (page: Page) => page.getByRole("listitem").filter({ hasText: "Removed step notify" });

test("the Delete key on the canvas removes a step at once and Undo brings it back with its connection", async ({ page }) => {
  await openEditable(page);
  await expect(page.locator('.react-flow__node[data-id="notify"]')).toBeVisible();
  await page.locator('.react-flow__node[data-id="notify"]').click();
  await page.keyboard.press("Delete");
  await expect(page.locator('.react-flow__node[data-id="notify"]')).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  expect((await last(page)).nodes.map((n) => n.id)).toEqual(["start"]);

  await expect(notice(page)).toBeVisible();
  await notice(page).getByRole("button", { name: "Undo" }).click();
  await expect(page.locator('.react-flow__node[data-id="notify"]')).toBeVisible();
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  const back = await last(page);
  expect(back.nodes.map((n) => n.id)).toEqual(["start", "notify"]);
  expect(back.nodes[1].settings).toEqual({ subject: "Order synced" });
  expect(back.edges).toEqual([{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }]);
});

test("on a phone, Remove step in the list is immediate, the notice and its Undo are in view, and Undo restores", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditable(page);
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Invoice review" });
  await outline.getByRole("button", { name: "Remove step notify" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(outline.getByRole("button", { name: "Remove step notify" })).toHaveCount(0);

  await expect(notice(page)).toBeVisible();
  const undo = notice(page).getByRole("button", { name: "Undo" });
  const box = (await undo.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  await undo.click();
  await expect(outline.getByRole("button", { name: "Remove step notify" })).toBeVisible();
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  const back = await last(page);
  expect(back.nodes.map((n) => n.id)).toEqual(["start", "notify"]);
  expect(back.edges).toHaveLength(1);
});

test("Ctrl+Z while the notice is on screen brings the step back, as Undo does", async ({ page }) => {
  await openEditable(page);
  const step = page.locator('.react-flow__node[data-id="notify"]');
  await step.click();
  await page.keyboard.press("Delete");
  await expect(step).toHaveCount(0);
  await expect(notice(page)).toContainText("Ctrl+Z or Cmd+Z to undo.");
  await notice(page).screenshot({ path: test.info().outputPath("undo-notice.png") });
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  // The notice with its key hint passes axe.
  expect(await axe(page)).toEqual([]);

  await page.keyboard.press("Control+z");
  await expect(step).toBeVisible();
  // Focus goes to the step that came back, as with the button.
  await expect(step).toBeFocused();
  await expect(page.locator(".react-flow__edge")).toHaveCount(1);
  // Said as the button says it: the notice, read out in the polite live region.
  await expect(page.getByText("Step notify is back, with its connections.", { exact: true })).toBeVisible();
  await expect(page.locator('[role="status"][aria-live="polite"]')).toContainText("Step notify is back, with its connections.");
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  expect((await last(page)).nodes.map((n) => n.id)).toEqual(["start", "notify"]);
});

test("Ctrl+Z inside a text field is the field's own: the step stays removed", async ({ page }) => {
  await openEditable(page);
  const step = page.locator('.react-flow__node[data-id="notify"]');
  await step.click();
  await page.keyboard.press("Delete");
  await expect(step).toHaveCount(0);
  await expect(notice(page)).toBeVisible();
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });

  // The other step's settings, as JSON: a text area on the page.
  await page.locator('.react-flow__node[data-id="start"]').click();
  await page.getByRole("button", { name: "Edit the settings as JSON" }).click();
  const field = page.getByRole("textbox", { name: "Settings as JSON" });
  await field.focus();
  await expect(field).toBeFocused();
  await page.keyboard.press("Control+z");

  await expect(notice(page)).toBeVisible();
  await expect(step).toHaveCount(0);
  expect((await last(page)).nodes.map((n) => n.id)).toEqual(["start"]);
});
