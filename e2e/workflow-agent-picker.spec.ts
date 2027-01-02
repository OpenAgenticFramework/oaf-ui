// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent step's agent picker (workflow-2, wave 2 mockup `picker.html`): chosen from a list by name,
 * drafts shown greyed and never chosen, keys as the runs list's What ran picker, the canvas naming the
 * step, and no axe violation in light or dark. On a desktop the list floats under the button; on a
 * phone it opens in the panel's flow.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, showSteps } from "./helpers";

async function addAgentStep(page: Page, theme: "light" | "dark") {
  await page.goto(`/ds-gallery.html?screens&workflows&workflow_agents&theme=${theme}&at=${encodeURIComponent("/workflows")}`);
  await page.locator("#main").getByRole("link", { name: "Support intake", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Support intake" })).toBeVisible({ timeout: 15_000 });
  await inTheme(page, theme);
  await showSteps(page);
  const outline = page.getByRole("region", { name: "Outline of Support intake" });
  await outline.getByLabel("Kind").selectOption({ label: "Agent" });
  await outline.getByRole("button", { name: "Add step" }).click();
  await outline.getByRole("button", { name: "Open step published" }).click();
  const panel = page.getByTestId("node-panel");
  await expect(panel.getByRole("heading", { name: "published (Agent)" })).toBeVisible();
  return panel;
}

for (const theme of ["light", "dark"] as const) {
  test(`choose the step's agent from the list, by keys (${theme})`, async ({ page }) => {
    test.setTimeout(90_000);
    const panel = await addAgentStep(page, theme);
    const button = panel.getByRole("button", { name: "Agent Choose an agent" });
    await expect(button).toHaveAttribute("aria-invalid", "true");
    await expect(panel.getByText("Required. Choose an agent so the step can run.")).toBeVisible();
    expect(await axe(page, "[data-testid=node-panel]")).toEqual([]);

    await button.click();
    const search = panel.getByRole("combobox", { name: "Find an agent" });
    await expect(search).toBeFocused();
    await expect(panel.getByRole("group", { name: "Published" }).getByRole("option")).toHaveCount(2);
    await expect(panel.getByRole("group", { name: "Drafts: publish them to use them here" }).getByRole("option")).toHaveAttribute("aria-disabled", "true");
    await expect(panel.getByText("3 of 3 agents")).toBeVisible();
    // A desktop floats the list over what follows.
    await expect(panel.getByTestId("agent-picker-list")).toHaveCSS("position", "absolute");
    expect(await axe(page, "[data-testid=node-panel]")).toEqual([]);

    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const chosen = panel.getByRole("button", { name: "Agent Support replies Published v1" });
    await expect(chosen).toBeFocused();
    await expect(chosen).toContainText("Published v1");

    await page.getByRole("radio", { name: "Diagram" }).check({ force: true });
    await expect(page.locator(".react-flow__node").filter({ hasText: "published" })).toContainText("Agent · Support replies");
  });
}

test("the canvas asks for the agent while the step has none", async ({ page }) => {
  await addAgentStep(page, "light");
  await page.getByRole("radio", { name: "Diagram" }).check({ force: true });
  await expect(page.locator(".react-flow__node").filter({ hasText: "published" })).toContainText("Agent · choose one");
});

test("on a phone the list opens in the panel's flow, under the button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const panel = await addAgentStep(page, "light");
  await panel.getByRole("button", { name: "Agent Choose an agent" }).click();
  const list = panel.getByTestId("agent-picker-list");
  await expect(list).toHaveCSS("position", "static");
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
  await panel.getByRole("option", { name: /Lead triage/ }).click();
  await expect(panel.getByRole("button", { name: "Agent Lead triage Published v1" })).toBeVisible();
});
