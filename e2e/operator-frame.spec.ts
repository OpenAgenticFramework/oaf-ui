// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The operator's server pages in one frame (oaf-ui#127): one Server entry in the menu, and the
 * console's sections as links on the page, from a wide screen down to a 390-px phone.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";
const SECTIONS = [
  ["Health", "/operator/health"],
  ["Maintenance", "/operator/maintenance"],
  ["Run limits", "/operator/run-limits"],
  ["Telemetry", "/operator/telemetry"],
  ["Trust", "/operator/trust"],
  ["Sign-in", "/operator/sign-up"],
  ["Addresses", "/operator/addresses"],
  ["Email", "/operator/email"],
  ["Egress", "/operator/egress"],
  ["Workspaces", "/operator/workspaces"],
  ["Users", "/operator/users"],
] as const;

/** Opens `path` as the operator and answers the step-up the first operator read asks for. */
async function visitOperator(page: Page, path: string, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent(path)}${query}`);
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Code").fill(CODE);
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toBeHidden();
}

const sections = (page: Page) => page.getByRole("navigation", { name: "Server sections" });

test("the menu holds one Server entry, on screen at 1440 by 900, and it opens Health", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitOperator(page, "/operator/maintenance");
  const main = page.getByRole("navigation", { name: "Main" });
  await expect(main.getByRole("link", { name: "Server" })).toHaveAttribute("aria-current", "page");
  for (const [name] of SECTIONS) await expect(main.getByRole("link", { name, exact: true })).toHaveCount(0);
  // Nothing in the drawer is cut on a 900-px tall screen any more: the entry is inside the viewport.
  const box = await main.getByRole("link", { name: "Server" }).boundingBox();
  if (!box) throw new Error("no Server entry");
  expect(box.y + box.height).toBeLessThanOrEqual(900);

  await main.getByRole("link", { name: "Server" }).click();
  await expect(page).toHaveURL(/\/operator\/health$/);
  await expect(sections(page).getByRole("link", { name: "Health" })).toHaveAttribute("aria-current", "page");
});

test("each section link opens its section at its own address, under the one Server title", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitOperator(page, "/operator/health");
  const tops = new Set<number>();
  for (const [name, path] of SECTIONS) {
    await sections(page).getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(sections(page).getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Server");
    tops.add(Math.round((await sections(page).boundingBox())?.y ?? -1));
  }
  // The links stay put from one section to the next, Health's Refresh button or not.
  expect([...tops]).toHaveLength(1);
});

test("at 390 every section shows all eleven links and nothing wider than the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visitOperator(page, "/operator/health");
  for (const [name, path] of SECTIONS) {
    await sections(page).getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await settled(page);
    for (const [other] of SECTIONS) {
      const link = sections(page).getByRole("link", { name: other });
      await expect(link, `${path}: ${other}`).toBeVisible();
      const box = await link.boundingBox();
      if (!box) throw new Error(`${path}: no ${other} link`);
      expect(box.x, `${path}: ${other}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${path}: ${other}`).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
  }
});

test("test_every_screen_passes_axe (server frame)", async ({ page }) => {
  test.setTimeout(120_000);
  for (const theme of ["light", "dark"] as const) {
    await visitOperator(page, "/operator/health", `&theme=${theme}`);
    for (const [name] of SECTIONS) {
      await sections(page).getByRole("link", { name, exact: true }).click();
      await expect(sections(page).getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
      await inTheme(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} ${name}`).toEqual([]);
    }
  }
});
