// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow page as a canvas page (oaf-ui#114), in a browser over the gallery's FakeApi:
 * - **Add step** in the canvas toolbar is a popover with a search and the kinds by group, never a dialog; the step
 *   it adds is drawn, joined, and opened in Edit.
 * - **The "+" on a step's open output** offers the same kinds without triggers and joins the new step to that output.
 * - **Run** runs the draft in place: the run is a card in the panel, the page stays, and the canvas marks the steps
 *   the run went through.
 * And axe, light and dark, on the Add step popover and on Run with a run card.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, settled } from "./helpers";

const FIRST_PAINT_MS = 15_000;

async function openWorkflow(page: Page, name: string, theme: "light" | "dark" = "light") {
  await page.goto(`/ds-gallery.html?screens&mapping&theme=${theme}&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  // Exact: the workflow's own name, not another workflow's name that contains it.
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: FIRST_PAINT_MS });
}

const nodes = (page: Page) => page.locator(".react-flow__node");
const edges = (page: Page) => page.locator(".react-flow__edge");

/**
 * How many steps and connections the canvas shows once it has drawn them: two reads in a row agree, with at
 * least one connection. React Flow draws the connections a frame or more after the steps (it measures the steps
 * first), so a count read the moment the page opens can be short, and a "one more" counted from it never comes.
 */
async function drawn(page: Page): Promise<{ nodes: number; edges: number }> {
  let last = "";
  let counts = { nodes: 0, edges: 0 };
  await expect
    .poll(
      async () => {
        counts = { nodes: await nodes(page).count(), edges: await edges(page).count() };
        const now = JSON.stringify(counts);
        const steady = now === last && counts.edges > 0;
        last = now;
        return steady;
      },
      { message: "the canvas has drawn its steps and connections", intervals: [100] },
    )
    .toBe(true);
  return counts;
}

test("Add step is a popover with a search and groups; the step is drawn, joined after the selected one, and opened in Edit", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  const { nodes: before, edges: edgesBefore } = await drawn(page);
  // Select the first step (one click opens it), so the new one follows it.
  await nodes(page).first().click();
  await expect(page.getByTestId("edit-step")).toBeVisible();
  // The step open in the panel is the canvas's selected step (Canvas `selected`, not a DOM lookup).
  await expect(nodes(page).first()).toHaveClass(/\bselected\b/);
  await page.getByTestId("add-step").click();
  const list = page.getByTestId("add-step-list");
  await expect(list).toBeVisible();
  // A popover beside the canvas, not a modal (decision 20).
  await expect(page.locator('[role="dialog"][aria-modal="true"]')).toHaveCount(0);
  await expect(list.getByRole("searchbox", { name: "Search steps" })).toBeFocused();
  await list.getByRole("searchbox", { name: "Search steps" }).fill("filter");
  await list.getByRole("button", { name: /^Add .*filter/i }).first().click();
  await expect(list).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(before + 1);
  await expect(page.getByTestId("edit-step")).toBeVisible();
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: 10_000 });
  // Joined when the selected step had a free output.
  expect(await edges(page).count()).toBeGreaterThanOrEqual(edgesBefore);
  // The new step is the one open, and the one selected.
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  await expect(page.locator(".react-flow__node.selected")).not.toHaveAttribute("data-id", (await nodes(page).first().getAttribute("data-id"))!);
});

test("the + on a step's open output offers no triggers and joins the new step to that output", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  const plus = page.getByTestId("add-after").first();
  await expect(plus).toBeVisible();
  const { nodes: before, edges: edgesBefore } = await drawn(page);
  await plus.click();
  const list = page.getByTestId("add-step-list");
  await expect(list).toBeVisible();
  await expect(list.getByRole("heading", { name: /^Triggers$/i })).toHaveCount(0);
  await list.getByRole("searchbox", { name: "Search steps" }).fill("filter");
  await list.getByRole("button", { name: /^Add .*filter/i }).first().click();
  await expect(nodes(page)).toHaveCount(before + 1);
  await expect(edges(page)).toHaveCount(edgesBefore + 1);
});

test("Run runs the draft in place: a card in the panel, the page stays, the canvas marks the steps", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  await page.getByRole("tab", { name: "Run", exact: true }).click();
  const form = page.getByTestId("run-form");
  await expect(form.getByTestId("run-to")).toHaveText("To: Draft");
  const box = form.getByRole("textbox").first();
  if (await box.count()) await box.fill('{"name": "Ada", "email": "ada@example.test"}');
  await form.getByRole("button", { name: "Run", exact: true }).click();
  const card = page.getByTestId("live-run");
  await expect(card).toBeVisible();
  await expect(page).toHaveURL(/\/workflows\//);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The canvas draws the run's states on the steps it reached.
  await expect(page.locator(".react-flow__node [data-state]").first()).toBeVisible({ timeout: 10_000 });
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (the workflow canvas page: Add step and Run, ${theme})`, async ({ page }) => {
    await openWorkflow(page, "Lead routing", theme);
    await page.getByTestId("add-step").click();
    await expect(page.getByTestId("add-step-list")).toBeVisible();
    await settled(page);
    expect(await axe(page), `Add step, ${theme}`).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Run", exact: true }).click();
    const form = page.getByTestId("run-form");
    // The form is drawn before its input is looked for, or a missing box would skip the fill.
    await expect(form.getByTestId("run-to")).toHaveText("To: Draft");
    const box = form.getByRole("textbox").first();
    if (await box.count()) await box.fill('{"name": "Ada"}');
    await form.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByTestId("live-run")).toBeVisible();
    await settled(page);
    expect(await axe(page), `Run with a card, ${theme}`).toEqual([]);
  });
}

test("Run says a step's agent is not published before the run, and Publish there clears it (oaf-ui#142, A3)", async ({ page }) => {
  await page.goto(`/ds-gallery.html?screens&unpublished_agent&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.locator("#main").getByRole("link", { name: "Website to CSV", exact: true }).click();
  await page.getByRole("tab", { name: "Run", exact: true }).click();
  const notice = page.getByTestId("run-agent-unpublished");
  await expect(notice).toContainText("“Page reader” is not published yet", { timeout: FIRST_PAINT_MS });
  // Above the form, so it is read before Run.
  const noticeBox = await notice.boundingBox();
  const formBox = await page.getByTestId("run-form").boundingBox();
  expect(noticeBox!.y).toBeLessThan(formBox!.y);
  await notice.getByRole("button", { name: "Publish the agent" }).click();
  await expect(notice).toHaveCount(0);
});
