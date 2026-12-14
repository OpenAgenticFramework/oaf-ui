// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent page as a canvas** (slice C3a) in a real browser, over `FakeApi` through the development
 * harness: the diagram fills the view beside ONE right panel whose head is the page header; a node opens
 * its field; Esc, the ribbon and the shortcuts; a viewer's two tabs; the phone's bottom sheet; and axe in
 * both themes with the panel open and closed.
 *
 * `?profile` plants "Invoice reader" (a draft Bruno Díaz is editing), "Open draft" (nobody holds it) and
 * "Triage bot" (published, one tool).
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&profile&at=${encodeURIComponent("/agents")}${query}`);
  await page.locator("#main").getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

const panel = (page: Page) => page.getByRole("region", { name: "Agent panel" });

for (const theme of ["light", "dark"] as const) {
  test(`agent_canvas_has_no_axe_violations_open_and_closed_${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAgent(page, "Triage bot", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(page.getByRole("region", { name: "Agent diagram" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await panel(page).getByRole("button", { name: "Close panel" }).click();
    await expect(panel(page)).toHaveAttribute("data-state", "closed");
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test("agent_canvas_fills_the_view_without_a_horizontal_scroll", async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1100, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await openAgent(page, "Triage bot");
    const host = page.locator("[data-canvas-page]");
    await expect(host).toBeVisible();
    const box = (await host.boundingBox())!;
    // Full bleed: the host is the viewport, and nothing makes the document scroll sideways.
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.height)).toBe(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // The diagram is beside the open panel, not under it.
    const panelBox = (await panel(page).boundingBox())!;
    const agentNode = (await page.getByRole("button", { name: "Triage bot", exact: true }).boundingBox())!;
    expect(agentNode.x + agentNode.width).toBeLessThanOrEqual(panelBox.x);
  }
});

test("agent_canvas_node_opens_its_field_and_esc_goes_back_to_the_node", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Open draft");
  await page.getByRole("tab", { name: "Chat" }).click();
  const node = page.getByRole("button", { name: /^Instructions/ });
  await node.click();
  await expect(page.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Instructions")).toBeFocused();
  await expect(node).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveAttribute("data-state", "closed");
  await expect(node).toBeFocused();
  // The ribbon keeps the essentials and brings the panel back; Alt+Shift+R opens it on Runs.
  const ribbon = page.getByRole("button", { name: /^Edit \(Not published yet\)/ });
  await expect(ribbon).toBeVisible();
  await page.keyboard.press("Alt+Shift+KeyR");
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect(page.getByRole("tab", { name: "Runs" })).toBeFocused();
  await expect(page).toHaveURL(/[?&]tab=runs/);
});

test("agent_canvas_viewer_gets_chat_and_runs_and_read_only_details", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Triage bot", "&role=viewer");
  const tabs = panel(page).getByRole("tablist", { name: "Agent views" }).getByRole("tab");
  await expect(tabs).toHaveText(["Chat", "Runs"]);
  await page.getByRole("button", { name: "email.send" }).click();
  const details = page.getByTestId("node-details");
  await expect(details).toContainText("Tool · acts outside OAF");
  await expect(details.getByRole("heading", { name: "About this part" })).toBeFocused();
});

test("agent_canvas_on_a_phone_is_a_list_with_the_sheet_folded_to_its_peek", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAgent(page, "Triage bot");
  // The list first, its switch beside the Menu ribbon.
  await expect(page.getByRole("switch", { name: "View as list" })).toBeChecked();
  await expect(page.getByText(/The flow goes in this order/)).toBeVisible();
  // The sheet's peek holds the page header; expanding it shows the tabs.
  const expand = page.getByRole("button", { name: "Open Chat" });
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expand.click();
  await expect(page.getByRole("tab", { name: "Chat" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
